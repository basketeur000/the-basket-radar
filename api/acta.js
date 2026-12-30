// ── Comprobación de administrador (sin correos ni claves en el código) ──────────────────────────────────────────
// Se le pregunta a Firestore, con el token de sesión del propio usuario, si puede leer un documento que las reglas de
// seguridad reservan SOLO a los administradores (apremiumUsers/admin_probe): así la única fuente de verdad de quién es
// admin son las reglas de Firestore.
//   · 200 / 404 → las reglas permiten leer (404 = el documento no existe, pero el acceso está permitido) → es admin
//   · 403 → las reglas lo deniegan → no es admin   ·   401 → token no válido o caducado
// Variable de entorno opcional: FIREBASE_PROJECT_ID (por defecto el de la app; el id de un proyecto no es un secreto).
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'mercado-euroliga';
async function verifyAdmin(req) {
  const h = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  const idToken = String(h).replace(/^Bearer\s+/i, '').trim();
  if (!idToken) return { ok: false, status: 401, error: 'Falta iniciar sesión como admin' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/(default)/documents/apremiumUsers/admin_probe`, {
      headers: { Authorization: `Bearer ${idToken}` }, signal: ctrl.signal
    });
    if (r.status === 200 || r.status === 404) return { ok: true };
    if (r.status === 401) return { ok: false, status: 401, error: 'Sesión no válida o caducada: vuelve a iniciar sesión' };
    if (r.status === 403) return { ok: false, status: 403, error: 'Esta cuenta no es de administrador' };
    return { ok: false, status: 502, error: `No se pudo comprobar la sesión (Firestore respondió ${r.status})` };
  } catch (e) {
    return { ok: false, status: 502, error: 'No se pudo comprobar la sesión: ' + (e.name === 'AbortError' ? 'tiempo agotado' : e.message) };
  } finally { clearTimeout(timer); }
}
import feed from "../scripts/actas-feed.cjs";
export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='GET'&&!(req.method==='POST'&&['ABA','FEB','LBA','GBL'].includes(req.query.comp)))return res.status(405).end();
  const {year,game,comp='E',mode}=req.query;
  if(typeof year!=='string'||!/^20\d\d$/.test(year)||!['E','U','ACB','ABA','FEB','LBA','GBL'].includes(comp)||(mode!=='calendar'&&(typeof game!=='string'||! (['E','U'].includes(comp)?/^[1-9]\d{0,3}$/:/^[1-9]\d{0,9}$/).test(game))))
    return res.status(400).json({error:'Revisa el año y el código de partido.'});
  const auth=await verifyAdmin(req);
  if(!auth.ok)return res.status(auth.status).json({error:auth.error});
  try {
    if(comp==='ACB'){
      const acb=(await import('../scripts/actas-acb.cjs')).default;
      try{
        const games=await acb.fetchCalendar(+year);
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
        const index=await readFile(process.cwd()+'/datos/ligas-oficiales.json','utf8').then(JSON.parse).catch(()=>({games:[]}));
        const saved=index.games.filter(g=>g.year===+year&&g.comp===comp);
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
          const fresh=await domestic.fetchSeason(comp,+year);
          return res.status(200).json({games:[...new Map([...saved,...fresh].map(g=>[g.id,g])).values()]});
        }
        const fixture=saved.find(g=>g.game===+game);
        if(fixture&&req.query.fresh!=='1'){
          const backup=(await import('../scripts/reserva-actas.cjs')).default;
          const box=(await backup.read().catch(()=>({})))[fixture.id];
          if(backup.matches(fixture,box))return res.status(200).json({...box,fromCalendar:true});
        }
        return res.status(200).json(await domestic.fetchActa(comp,+year,+game,fixture));
      }catch(e){
        const message=/^(La web oficial|No se |El |Fecha |Falta |Temporada |Jornada |Formato )/.test(e.message)?e.message:'No se pudo leer la página oficial de '+comp+'.';
        return res.status(502).json({error:message+' Si persiste, abre el HTML oficial del acta desde el importador.'});
      }
    }
    if(mode==='calendar')return res.status(200).json({games:await feed.fetchSeason(comp,+year)});
    const r=await fetch('https://live.euroleague.net/api/Boxscore?gamecode='+game+'&seasoncode='+comp+year,
      {signal:AbortSignal.timeout(9000),redirect:'error',headers:{Accept:'application/json'}});
    if(!r.ok)throw Error();
    const data=await r.json();
    if(!Array.isArray(data?.Stats)||data.Stats.length!==2)throw Error();
    return res.status(200).json(data);
  }catch{
    return res.status(502).json({error:'Acta no disponible. Revisa la temporada y el código o abre un JSON Boxscore.'});
  }
}
