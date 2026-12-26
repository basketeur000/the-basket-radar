// ACB exclusivamente: API pública del calendario y datos publicados en ACB Live.
// No se solicitan credenciales, cookies ni endpoints privados.
const CAL='https://api2.acb.com/api/seasondata/Calendar/season-calendar?competitionId=1&editionId=';
const PAGE='https://live.acb.com/es/partidos/';
const cache=new Map();
const check=(condition,message)=>{if(!condition)throw Error(message)};
function edition(year){check(Number.isInteger(year)&&year>=2000&&year<=2099,'Temporada ACB inválida.');return year+1-1936}
function calendar(d,year,now=Date.now()){
 check(d.selectedFilters?.competition===1&&d.selectedFilters?.season===edition(year)&&Array.isArray(d.teams)&&Array.isArray(d.rounds),'Calendario ACB inválido o de otra temporada.');
 const teams=new Map(d.teams.map(t=>[t.id,t.fullName]));
 const out=[],seen=new Set();
 for(const r of d.rounds)for(const m of r.matches||[]){
  if(m.matchStatus!=='FINALIZED')continue;
  const stamp=new Date(m.delayedStartDateTime||m.startDateTime);
  check(Number.isSafeInteger(m.id)&&!seen.has(m.id)&&teams.has(m.homeTeamId)&&teams.has(m.awayTeamId)&&m.homeTeamId!==m.awayTeamId&&Number.isFinite(+stamp)&&[m.homeScore,m.awayScore].every(n=>Number.isInteger(n)&&n>=0&&n<=999)&&m.homeScore!==m.awayScore,'Resultado ACB finalizado incompleto.');
  seen.add(m.id);
  if(+stamp>now)continue;
  const p=Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(stamp).map(x=>[x.type,x.value]));
  const date=p.year+'-'+p.month+'-'+p.day;
  check(date>=year+'-07-01'&&date<=(year+1)+'-06-30','Fecha de partido ACB fuera del curso.');
  out.push({id:'ACB'+year+'_'+m.id,comp:'ACB',year,game:m.id,date,hora:p.hour+':'+p.minute,round:'Jornada '+r.roundNumber,home:teams.get(m.homeTeamId),away:teams.get(m.awayTeamId),homeCode:'ACB'+m.homeTeamId,awayCode:'ACB'+m.awayTeamId,homeScore:m.homeScore,awayScore:m.awayScore});
 }
 return out;
}
// La página pública Next.js entrega el JSON de las estadísticas en sus datos
// de renderizado. Solo se interpreta JSON; nunca se ejecuta JavaScript remoto.
function publicRecords(html,key){
 check(typeof html==='string'&&html.length<=12_000_000,'Página ACB demasiado grande o no reconocida.');
 const chunks=[];
 for(const m of html.matchAll(/<script\b[^>]*>\s*self\.__next_f\.push\((\[1,[\s\S]*?\])\);?\s*<\/script>/g)){
  let item;try{item=JSON.parse(m[1])}catch{continue}
  if(item[0]===1&&typeof item[1]==='string')chunks.push(item[1]);
 }
 const records=[];
 for(const line of chunks.join('').split('\n')){
  if(!line.includes('"'+key+'"'))continue;
  const colon=line.indexOf(':');if(colon<1)continue;
  let v;try{v=JSON.parse(line.slice(colon+1))}catch{continue}
  if(Array.isArray(v)&&v[3]&&typeof v[3]==='object')records.push({ref:line.slice(0,colon),props:v[3]});
 }
 return records;
}
function parsePublicBox(html,game){
 const matches=publicRecords(html,'initialStatistics').filter(({props:p})=>String(p.matchId)===String(game)&&p.initialStatistics);
 check(matches.length===1,'ACB Live no publica un acta reconocible para este partido.');
 const d=matches[0].props.initialStatistics;
 check(d.matchFinished===true&&Array.isArray(d.teamBoxscores)&&d.teamBoxscores.length===2,'El acta ACB todavía no está finalizada.');
 return d;
}
function parsePublicCalendar(html,year){
 const records=publicRecords(html,'selectedFilters').filter(({props:p})=>p.data?.selectedFilters?.competition===1&&p.data.selectedFilters.season===edition(year));
 check(records.length===1,'La página del calendario ACB no muestra la temporada solicitada.');
 const {ref,props:{data:d}}=records[0];
 function id(team){
  if(team&&typeof team==='object')return team.id;
  const prefix='$'+ref+':props:data:teams:';
  if(typeof team==='string'&&team.startsWith(prefix)&&/^\d+$/.test(team.slice(prefix.length)))return d.teams[+team.slice(prefix.length)]?.id;
 }
 return calendar({...d,rounds:d.rounds.map(r=>({...r,matches:r.matches.map(m=>({...m,homeTeamId:id(m.homeTeam),awayTeamId:id(m.awayTeam),homeScore:m.homeTeamScore,awayScore:m.awayTeamScore,delayedStartDateTime:m.delayedStartDateTime==='\$undefined'?null:m.delayedStartDateTime}))}))},year);
}
async function request(url,accept,fetcher,timeout){
 const r=await fetcher(url,{signal:AbortSignal.timeout(timeout),redirect:'error',headers:{Accept:accept}});
 if(!r.ok)throw Error('ACB respondió HTTP '+r.status+'.');
 return r;
}
async function fetchCalendar(year,fetcher=fetch){
 const e=edition(year),hit=cache.get(year);
 if(fetcher===fetch&&hit&&Date.now()-hit.at<300000)return hit.promise;
 const promise=(async()=>{
  try{return calendar(await (await request(CAL+e,'application/json',fetcher,5500)).json(),year)}
  catch(first){
   try{return parsePublicCalendar(await (await request('https://acb.com/es/liga/calendario','text/html',fetcher,6000)).text(),year)}
   catch{throw Error('No se pudo actualizar el calendario oficial ACB. Se conserva el índice anterior.')}
  }
 })();
 if(fetcher===fetch){if(cache.size>=8)cache.delete(cache.keys().next().value);cache.set(year,{at:Date.now(),promise})}
 try{return await promise}catch(e){if(cache.get(year)?.promise===promise)cache.delete(year);throw e}
}
async function fetchBox(game,meta,fetcher=fetch){
 check(Number.isSafeInteger(game)&&game>0&&game<=9999999999,'Código ACB inválido.');
 const r=await request(PAGE+game+'/estadisticas','text/html',fetcher,8500);
 const d=parsePublicBox(await r.text(),game);
 if(meta){
  check(meta.game===game&&meta.comp==='ACB','Partido ACB incorrecto.');
  const teams=new Map(d.teamBoxscores.map(b=>['ACB'+b.team?.id,b]));
  for(const side of ['home','away']){
   const b=teams.get(meta[side+'Code']);
   check(b&&b.team.competitionId===1&&b.team.editionId===edition(meta.year),'Equipos o temporada del acta ACB no coinciden.');
   const stats=b.statsByPeriods?.find(p=>p.quarter===0)?.stats;
   check(Array.isArray(stats?.players)&&stats.players.length>=5&&stats.total?.points===meta[side+'Score'],'Estadísticas ACB incompletas o marcador distinto al calendario.');
  }
 }
 return d;
}
module.exports={calendar,parsePublicBox,parsePublicCalendar,fetchCalendar,fetchBox};
