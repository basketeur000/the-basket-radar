import {verifyAdmin,firestoreRateLimit,sendFirestoreFailure} from '../scripts/firestore-admin.mjs';
// Proyección pública para la portada y Datos. No recibe credenciales ni rutas de colección.
function decode(v){
 if(v?.mapValue)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,decode(x)]));
 if(v?.arrayValue)return (v.arrayValue.values||[]).map(decode);
 if(v?.integerValue!=null)return Number(v.integerValue);
 return v?.stringValue??v?.doubleValue??v?.booleanValue??null;
}
const fields=['homeTeam','awayTeam','date','hora','competition','season','matchType','homeScore','awayScore'];
const stats=['name','min','pts','reb','ast','rob','tap','val','dnp'];
export default async function handler(req,res){
 if(req.method==='POST'){
  res.setHeader('Cache-Control','private, no-store');
  const months=req.body?.months;
  if(!Array.isArray(months)||!months.length||months.length>12||!months.every(m=>typeof m==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)))return res.status(400).json({error:'Mes incorrecto'});
  const auth=await verifyAdmin(req);
  if(!auth.ok)return sendFirestoreFailure(res,auth);
  try{
   if(process.env.VERCEL!=='1')throw Error('CDN unavailable');
   const {dangerouslyDeleteByTag}=await import('@vercel/functions');
   await dangerouslyDeleteByTag([...new Set(months)].map(m=>'br-month-'+m));
   return res.status(200).json({ok:true});
  }catch{return res.status(503).json({error:'No se pudo renovar la caché mensual de Vercel.'})}
 }
 const month=String(req.query.m||'');
 if(req.method!=='GET'||!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)||month>new Date(Date.now()+86400000).toISOString().slice(0,7))return res.status(400).end();
 const project=process.env.FIREBASE_PROJECT_ID||'mercado-euroliga';
 const fieldFilter=(op,date)=>({fieldFilter:{field:{fieldPath:'date'},op,value:{stringValue:date}}});
 const structuredQuery={
  from:[{collectionId:'partidos_recientes'}],
  select:{fields:[...fields,'homePlayers','awayPlayers'].map(fieldPath=>({fieldPath}))},
  where:{compositeFilter:{op:'AND',filters:[fieldFilter('GREATER_THAN_OR_EQUAL',month+'-01'),fieldFilter('LESS_THAN_OR_EQUAL',month+'-31')]}}
 };
 try{
  const result=await fetch('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents:runQuery',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({structuredQuery}),signal:AbortSignal.timeout(8500)
  });
  if(result.status===429)return sendFirestoreFailure(res,firestoreRateLimit(result.headers));
  if(!result.ok)throw Error();
  const games=[];
  for(const item of await result.json()){
   if(item.error?.status==='RESOURCE_EXHAUSTED'||item.error?.code===429)return sendFirestoreFailure(res,firestoreRateLimit(result.headers));
   if(item.error)throw Error();
   if(!item.document)continue;
   const {name,fields:data}=item.document;
   const game={id:name.split('/').pop()};
   for(const key of fields)game[key]=decode(data[key]);
   for(const key of ['homePlayers','awayPlayers']){
    game[key]=(data[key]?.arrayValue?.values||[]).map(p=>Object.fromEntries(stats.map(k=>[k,decode(p.mapValue?.fields?.[k])])));
   }
   games.push(game);
  }
  const historical=month<new Date().toISOString().slice(0,7);
  res.setHeader('Vercel-Cache-Tag','br-month-'+month);
  res.setHeader('Cache-Control',historical?'public, max-age=0, s-maxage=21600, stale-while-revalidate=600':'public, max-age=0, s-maxage=1800, stale-while-revalidate=120');
  return res.status(200).json({games,updatedAt:Date.now()});
 }catch{res.setHeader('Cache-Control','no-store');return res.status(503).json({error:'Consulta no disponible'})}
}
