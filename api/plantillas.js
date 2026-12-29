// Lectura de fuentes públicas. Los permisos los decide Firestore con la sesión del administrador.
const ACB='https://acb.com/es/liga/tabla-mercado/2026-27';
const euro='https://api-live.euroleague.net/v2/competitions';
const codes={
 OLY:'Olympiacos',MUN:'FC Bayern Munich',ZAL:'Žalgiris Kaunas',HTA:'Hapoel Tel Aviv',BES:'Beşiktaş',BAR:'FC Barcelona',PRS:'Paris Basketball',MIL:'Olimpia Milan',VIR:'Virtus Bologna',BAS:'Baskonia',MAD:'Real Madrid',DUB:'Dubai Basketball',PAR:'Partizan',TEL:'Maccabi Tel Aviv',ASV:'LDLC ASVEL',ULK:'Fenerbahçe',RED:'Crvena Zvezda',IST:'Anadolu Efes',PAN:'Panathinaikos',PAM:'Valencia Basket',
 BOS:'Bosna Sarajevo',WRO:'Śląsk Wrocław',MAN:'Manresa',TTK:'Türk Telekom',SIA:'Šiauliai',BGS:'San Pablo Burgos',BOU:'JL Bourg',TNF:'La Laguna Tenerife',LJU:'Cedevita Olimpija',CLU:'U-BT Cluj-Napoca',BLK:'Balkan Botevgrad',TRN:'Trento',KLA:'Neptunas',ARI:'Aris Thessaloniki',RIG:'Rīgas Zeļļi',PAO:'PAOK Thessaloniki',MRO:'Maxima Roma',BCR:'Club Roma SQPR',BUR:'Tofaş Bursa',BUD:'Budućnost Pogdorica',LLI:'London Lions',ULM:'ratiopharm Ulm',TRT:'Derthona',LKB:'Lietkabelis',LEM:'Le Mans Sarthe',JER:'Hapoel Jerusalem',NIN:'Niners Chemnitz',BAH:'Bahçesehir',VNC:'Reyer Venezia',NAP:'Napoli Basket',FRA:'Skyliners Frankfurt',RTK:'Rostock Seawolves'
};
const names={'Kosner Baskonia':'Baskonia','Unicaja':'Unicaja Málaga','Asisa Joventut':'Joventut Badalona','Recoletas Salud San Pablo Burgos':'San Pablo Burgos','FIATC Girona':'Bàsquet Girona','Barça':'FC Barcelona','Casademont Zaragoza':'Zaragoza','Kids&Us Manresa':'Manresa','iLERNA Lleida':'Lleida','Monbus Obradoiro':'Obradoiro','Leyma Coruña':'Básquet Coruña','MoraBanc Andorra':'Morabanc Andorra','Río Breogán':'Breogán','Surne Bilbao':'Bilbao Basket','Dreamland Gran Canaria':'Gran Canaria'};
const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
const spanish=t=>Object.hasOwn(names,t)?names[t]:clean(t);
const links=s=>/^https:\/\/(?:www\.)?acb\.com\//.test(s)?s:ACB;
const get=async url=>{
 const res=await fetch(url,{signal:AbortSignal.timeout(10500)});
 if(!res.ok)throw Error('HTTP '+res.status);
 return res.text();
};
function parseACB(html){
 // La misma tabla que se entrega al navegador, separada del bloque de rumores.
 const raw=[...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map(m=>JSON.parse(m[1])).join('');
 const start=raw.lastIndexOf('"allTransfers":[');
 if(start<0)throw Error('Tabla ACB ausente');
 let depth=1,quoted=false,end=start;
 for(;end<raw.length;end++){
   const c=raw[end];
   if(quoted && c==='\\'){end++;continue}
   if(c==='"')quoted=!quoted;
   if(!quoted&&c==='{')depth++;
   if(!quoted&&c==='}'&&!--depth)break;
 }
 const {clubs,allTransfers}=JSON.parse('{'+raw.slice(start,end+1));
 const people=[],events=[];
 function team(ref){
   const code=typeof ref==='string'?ref.match(/:allTransfers:(\d+):club$/)?.[1]:null;
   const name=spanish((code!=null?allTransfers[code]?.club:ref)?.fullName);
   if(!name)throw Error('Club ACB sin resolver');
   return name;
 }
 for(const r of allTransfers){
   const club=team(r.club),kind=({FICHAJE:'Alta',RENOVACION:'Renovación',CESION:'Cesión'})[r.transferType];
   if(kind&&r.playerName)events.push({name:clean(r.playerName),team:club,dt:r.position==='ENTRENADOR',kind,date:r.transferDate||'',other:kind==='Renovación'?club:spanish(r.clubOrigin),url:links(r.link)});
 }
 for(const c of clubs){
   const club=team(c.club);
   for(const p of [...c.players,c.trainer])if(p?.name)people.push({team:club,name:clean(p.name),dt:p===c.trainer});
   for(const p of c.departures||[])if(p.playerName)events.push({team:club,name:clean(p.playerName),kind:'Baja',date:'',other:spanish(p.newClub),url:ACB});
 }
 return {url:ACB,people,events};
}
function parseEuro(rows,url){
 const people=[],past=[];
 for(const p of rows){
   if(!['J','E'].includes(p.type)||!p.person?.name||!p.club?.code)continue;
   const team=codes[p.club.code]||clean(p.club.name);
   const name=clean(p.person.name).split(/,\s*/).reverse().join(' ').toLowerCase().replace(/(^|[\s'’.-])(\p{L})/gu,(_,a,b)=>a+b.toUpperCase());
   const info={team,name,dt:p.type==='E'};
   if(p.active===true)people.push(info);
   else if(p.active===false)past.push(info);
 }
 return {url,people,past};
}
async function collect(key){
 if(key==='ACB')return parseACB(await get(ACB));
 const code=key==='EuroLeague'?'E':'U';
 const url=euro+'/'+code+'/seasons/'+code+'2026/people';
 const page=async n=>JSON.parse(await get(url+'?limit=500&offset='+n));
 const first=await page(0),total=Number(first.total);
 if(!total||total>5000||!first.data?.length)throw Error('Paginación desconocida');
 const more=await Promise.all(Array.from({length:Math.ceil(total/first.data.length)-1},(_,i)=>page((i+1)*first.data.length)));
 const rows=first.data.concat(...more.map(x=>x.data));
 if(rows.length!==total)throw Error('Lista incompleta');
 return parseEuro(rows,url);
}
const clubIds={
  "GBL": {
    "00000010": "AEK",
    "00000005": "Aris Thessaloniki",
    "0041ADCB": "Vikos Ioanninon",
    "3CA10C07": "Doxa Lefkadas",
    "00000011": "Iraklis",
    "B742845D": "Karditsas",
    "0000000A": "Kolossos Rodas",
    "0000000F": "Maroussi",
    "BB4B460F": "Mykonos",
    "00000002": "Olympiacos",
    "00000001": "Panathinaikos",
    "0000000C": "PAOK Thessaloniki",
    "0000000D": "Peristeri",
    "2A25C696": "Promitheas Patras"
  },
  "LNB Pro A": {
    "1858": "Boulazac",
    "1859": "JL Bourg",
    "1860": "Élan Chalon",
    "1861": "Cholet",
    "1862": "JDA Dijon",
    "1863": "BCM Gravelines Dunkerque",
    "1864": "Le Mans Sarthe",
    "1865": "Limoges",
    "1866": "LDLC ASVEL",
    "1868": "SLUC Nancy",
    "1869": "Nanterre 92",
    "1870": "Paris Basketball",
    "1871": "Pau-Lacq-Orthez",
    "1872": "Chorale Roanne",
    "1892": "Saint-Quentin",
    "1873": "Strasbourg"
  },
  "Winner League": {
    "2111": "Maccabi Tel Aviv",
    "2112": "Hapoel Tel Aviv",
    "2113": "Ironi Ramat Gan",
    "2114": "Hapoel Jerusalem",
    "2115": "Hapoel Holon",
    "2116": "Ironi Kiryat Ata",
    "2117": "Hapoel HaEmek",
    "2118": "Ironi Ness Ziona",
    "2119": "Hapoel Be'er Sheva",
    "2120": "Bnei Herzeliya",
    "2121": "Hapoel Galil Elyon",
    "2122": "Maccabi Rishon LeZion",
    "2123": "Maccabi Ashdod",
    "2124": "Hapoel Ironi Eliat"
  }
};
function tidyName(text){
 return clean(text.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#0?39;|&apos;/g,"'"));
}
function parseClub(liga,team,h){
 const people=[];
 const add=(name,dt=false)=>{if(name&&!people.some(p=>p.name===name))people.push({team,name,dt})};
 if(liga==='LNB Pro A'){
   for(const p of JSON.parse(h).data||[])if(p.person?.first_name&&p.person.family_name)add(clean(p.person.first_name+' '+p.person.family_name));
 }else if(liga==='GBL'){
   for(const m of h.matchAll(/player-title-name[^>]+>\s*<span>([^<]+)<\/span><br\s*\/?>([^<]+)/gi)){
     add(tidyName(m[2]+' '+m[1]).toLowerCase().replace(/(^|[\s'’.-])(\p{L})/gu,(_,a,b)=>a+b.toUpperCase()));
   }
 }else{
   const block=h.split('Head Coach</div>')[1]||'';
   const head=block.split('Coaching Staff')[0].match(/<div class="box_role_data role_name">([\s\S]*?)<\/div>/);
   if(head)add(tidyName(head[1]),true);
   for(const a of block.matchAll(/<a href="player\.asp\?PlayerId=[^"]+">([\s\S]*?)<\/a>/gi)){
     const m=a[1].match(/<div class="box_role_data role_name en">([\s\S]*?)<\/div>/);
     if(m)add(tidyName(m[1]));
   }
 }
 if(people.length<5)throw Error('Plantilla incompleta');
 return people;
}
const recent=new Map();
async function refreshClubs(liga,query){
 const table=clubIds[liga],ids=[...new Set(String(query||'').split(',').filter(k=>Object.hasOwn(table,k)))];
 if(!ids.length)throw Error('Falta el club');
 let token;
 const deadline=Date.now()+17500,people=[],failed=[];
 if(liga==='LNB Pro A'){
   token=JSON.parse(await get('https://lnb.fr/api/token')).token;
   if(!token)throw Error('LNB no disponible');
 }
 let i=0;
 async function worker(){
   while(i<ids.length){
     const id=ids[i++],team=table[id],k=liga+'/'+id;
     try{
       const cached=recent.get(k);
       if(cached&&Date.now()-cached.t<900000){people.push(...cached.rows);continue}
       const url=liga==='GBL'?'https://www.esake.gr/en/action/EsaketeamView?idteam='+id+'&mode=1':
         liga==='Winner League'?'https://basket.co.il/team.asp?TeamId='+id+'&lang=en':
         'https://api-prod.lnb.fr/teams/getRoster?team_external_id='+id;
       const left=deadline-Date.now();if(left<250)throw Error('Timeout');
       const r=await fetch(url,{headers:token?{Authorization:'Bearer '+token}:{},signal:AbortSignal.timeout(Math.min(left,9000))});
       if(!r.ok)throw Error('Error');
       const rows=parseClub(liga,team,await r.text());
       recent.set(k,{t:Date.now(),rows});people.push(...rows);
     }catch{failed.push(team)}
   }
 }
 await Promise.all(Array.from({length:Math.min(4,ids.length)},worker));
 return {people,failed,partial:true};
}

const cache=new Map();
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET')return res.status(405).end();
 const league=req.query.liga;
 if(typeof league!=='string'||(!['ACB','EuroLeague','EuroCup'].includes(league)&&!Object.hasOwn(clubIds,league)))return res.status(400).json({error:'Liga desconocida'});
 const auth=req.headers.authorization;
 if(!/^Bearer [^\s]+$/.test(auth||''))return res.status(401).json({error:'Inicia sesión'});
 const project=encodeURIComponent(process.env.FIREBASE_PROJECT_ID||'mercado-euroliga');
 try{
   const check=await fetch('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/apremiumUsers/admin_probe',{headers:{authorization:auth},redirect:'error',signal:AbortSignal.timeout(6000)});
   if(check.status!==200&&check.status!==404)return res.status(403).json({error:'Se requiere acceso de administrador'});
   if(Object.hasOwn(clubIds,league))return res.status(200).json(await refreshClubs(league,req.query.ids));
   let item=cache.get(league);
   if(!item||Date.now()-item.time>900000){
     const result=await collect(league);
     if(!result.people.length)throw Error('Sin registros');
     item={time:Date.now(),result};
     cache.set(league,item);
   }
   return res.status(200).json(item.result);
 }catch{return res.status(502).json({error:'No se pudo actualizar '+league+'. Se mantiene la última lista disponible.'})}
}
