// ── Comprobación de administrador (sin correos ni claves en el código) ──────────────────────────────────────────
// Se le pregunta a Firestore, con el token de sesión del propio usuario, si puede leer un documento que las reglas de
// seguridad reservan SOLO a los administradores (apremiumUsers/admin_probe): así la única fuente de verdad de quién es
// admin son las reglas de Firestore.
//   · 200 / 404 → las reglas permiten leer (404 = el documento no existe, pero el acceso está permitido) → es admin
//   · 403 → las reglas lo deniegan → no es admin   ·   401 → token no válido o caducado
// Variable de entorno opcional: FIREBASE_PROJECT_ID (por defecto el de la app; el id de un proyecto no es un secreto).
import {verifyAdmin,sendFirestoreFailure} from '../scripts/firestore-admin.mjs';
import feed from "../scripts/actas-feed.cjs";
export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='GET'&&!(req.method==='POST'&&['ABA','FEB','LBA','GBL'].includes(req.query.comp)))return res.status(405).end();
  const {year,game,comp='E',mode}=req.query;
  if(typeof year!=='string'||!/^20\d\d$/.test(year)||!['E','U','ACB','ABA','FEB','LBA','GBL','LNB','IL','LKL','VTB','BCL','FEC','BSL'].includes(comp)||(comp==='U'&&+year<2002)||(mode!=='calendar'&&(typeof game!=='string'||! (['E','U'].includes(comp)?/^[1-9]\d{0,3}$/:/^[1-9]\d{0,9}$/).test(game))))
    return res.status(400).json({error:'Revisa el año y el código de partido.'});
  const auth=await verifyAdmin(req);
  if(!auth.ok)return sendFirestoreFailure(res,auth);
  try {
    let archived=[];
    if(+year<=2025||['LNB','IL'].includes(comp)){
      const {readFile}=await import('node:fs/promises');
      archived=await readFile(process.cwd()+'/datos/historico-'+(+year<=2025?year:'ligas')+'.json','utf8')
        .then(s=>JSON.parse(s).games.filter(g=>g.comp===comp&&g.year===+year)).catch(()=>[]);
      if(+year<=2025&&mode==='calendar')return res.status(200).json({games:archived});
      const past=archived.find(g=>g.game===+game);
      if(past?.scoreOnly)return res.status(409).json({error:'Solo consta el resultado. No hay acta enlazada.'});
      if(past?.validated&&!past.walkover&&req.query.fresh!=='1'&&req.method==='GET'){
        const {gunzipSync}=await import('node:zlib');
        const b=await readFile(process.cwd()+'/datos/historico-box-'+year+'.json.gz')
         .then(x=>JSON.parse(gunzipSync(x).toString())[past.id]).catch(()=>null);
        if(b?.Meta?.id===past.id&&['date','homeScore','awayScore'].every(k=>b.Meta[k]===past[k]))
          return res.status(200).json({...b,fromCalendar:true});
      }
    }
    if(mode!=='calendar'&&archived.some(g=>g.game===+game&&g.walkover))return res.status(409).json({error:'Marcador administrativo sin acta compatible.'});
    if(['LNB','IL'].includes(comp)){
      const lib=(await import('../scripts/archivo39.cjs')).default;
      if(mode==='calendar'){
        const fresh=await lib.refresh(comp,+year);
        return res.status(200).json({games:[...new Map([...archived,...fresh].map(g=>[g.id,g])).values()]});
      }
      const fixture=archived.find(g=>g.game===+game)||(+year>2025&&(await lib.refresh(comp,+year)).find(g=>g.game===+game));
      if(!fixture)return res.status(404).json({error:'Este partido no aparece en el índice de la temporada.'});
      try{return res.status(200).json(await lib.box(fixture))}
      catch(e){return res.status(502).json({error:'No se pudo validar el acta de '+comp+'. '+e.message})}
    }
    if(comp==='ACB'){
      const acb=(await import('../scripts/actas-acb.cjs')).default;
      try{
        const games=archived.length?archived:await acb.fetchCalendar(+year);
        if(mode==='calendar')return res.status(200).json({games});
        const meta=games.find(g=>g.game===+game);
        if(!meta)return res.status(404).json({error:'Este partido no figura como finalizado en ACB.'});
        return res.status(200).json({...await acb.fetchBox(+game,meta),Meta:meta});
      }catch(e){return res.status(502).json({error:e.message||'ACB no disponible.'});}
    }
    if(!['E','U'].includes(comp)){
      const domestic=(await import('../scripts/actas-domesticas.cjs')).default;
      try{
        const {readFile}=await import('node:fs/promises');
        const extra=domestic.europa?.comps.includes(comp);
        const index=await readFile(process.cwd()+'/datos/ligas-'+(extra?'europa':'oficiales')+'.json','utf8').then(JSON.parse).catch(()=>({games:[]}));
        const saved=+year<=2025?archived:index.games.filter(g=>g.year===+year&&g.comp===comp);
        if(req.method==='POST'){
          const html=req.body?.html;
          if(typeof html!=='string'||html.length>2000000)return res.status(400).json({error:'Selecciona un acta HTML oficial de menos de 2 MB.'});
          if(comp==='ABA'){
            const m=saved.find(g=>g.game===+game)||(await domestic.fetchSeason(comp,+year)).find(g=>g.game===+game);
            return res.status(200).json(domestic.abaBox(html,+year,+game,m));
          }
          return res.status(200).json(({FEB:domestic.febBox,LBA:domestic.italianBox,GBL:domestic.greekBox})[comp](html,+year,+game,saved.find(g=>g.game===+game)));
        }
        if(mode==='calendar'){
          const fresh=await domestic.fetchSeason(comp,+year,false,saved);
          return res.status(200).json({games:[...new Map([...saved,...fresh].map(g=>[g.id,g])).values()]});
        }
        let fixture=saved.find(g=>g.game===+game);
        if(+year<=2025&&!fixture)return res.status(404).json({error:'No figura en el archivo de la temporada.'});
        if(!fixture&&['BCL','FEC'].includes(comp)&&typeof req.query.report==='string'){
          const match=req.query.report.match(/^(\d{4}-\d\d-\d\d)\/([A-Z0-9_]{5,35})\/([01])$/);
          if(!match)return res.status(400).json({error:'Referencia FIBA incorrecta.'});
          const ref=domestic.europa.fixtureRef(comp,+year,match[1],match[2],match[3]==='1');
          if(ref.game!==+game)return res.status(400).json({error:'Código FIBA incorrecto.'});
          fixture={...ref,id:comp+year+'_'+game};
        }
        if(fixture?.home&&req.query.fresh!=='1'){
          const backup=(await import('../scripts/reserva-actas.cjs')).default;
          const box=(await backup.read(extra).catch(()=>({})))[fixture.id];
          if(backup.matches(fixture,box))return res.status(200).json({...box,fromCalendar:true});
        }
        return res.status(200).json(await domestic.fetchActa(comp,+year,+game,fixture,req.query.fresh==='1'));
      }catch(e){
        const message=/^(La web oficial|No se |El |Fecha |Falta |Temporada |Jornada |Formato )/.test(e.message)?e.message:'No se pudo leer la página oficial de '+comp+'.';
        if(domestic.europa?.comps.includes(comp))return res.status(502).json({error:message+' Actualiza los resultados o vuelve a intentarlo más tarde.'});
        return res.status(502).json({error:message+' Si persiste, abre el HTML oficial del acta desde el importador.'});
      }
    }
    if(mode==='calendar')return res.status(200).json({games:await feed.fetchSeason(comp,+year)});
    const fixture=archived.find(g=>g.game===+game);
    if(fixture){
      try{return res.status(200).json(await (await import('../scripts/archivo39.cjs')).default.box(fixture))}
      catch{/* Si el servicio de archivo falla se mantiene el lector de Boxscore original. */}
    }
    const r=await fetch('https://live.euroleague.net/api/Boxscore?gamecode='+game+'&seasoncode='+comp+year,
      {signal:AbortSignal.timeout(9000),redirect:'error',headers:{Accept:'application/json'}});
    if(!r.ok)throw Error();
    const data=await r.json();
    if(!Array.isArray(data?.Stats)||data.Stats.length!==2)throw Error();
    return res.status(200).json(fixture?{...data,Meta:fixture}:data);
  }catch{
    return res.status(502).json({error:'Acta no disponible. Revisa la temporada y el código o abre un JSON Boxscore.'});
  }
}
