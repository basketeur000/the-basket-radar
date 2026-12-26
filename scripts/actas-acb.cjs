const fs=require('node:fs/promises');
const path=require('node:path');
function calendar(d,year){
 if(d.selectedFilters?.competition!==1||!Array.isArray(d.teams)||!Array.isArray(d.rounds))throw Error('Calendario ACB inválido');
 const teams=new Map(d.teams.map(t=>[t.id,t.fullName]));
 const out=[];
 for(const r of d.rounds)for(const m of r.matches||[]){
  if(m.matchStatus!=='FINALIZED'||!m.startDateTime||!teams.has(m.homeTeamId)||!teams.has(m.awayTeamId))continue;
  const stamp=new Date(m.delayedStartDateTime||m.startDateTime);
  if(!Number.isFinite(+stamp)||+stamp>Date.now()||!Number.isInteger(m.homeScore)||!Number.isInteger(m.awayScore))continue;
  const p=Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(stamp).map(x=>[x.type,x.value]));
  out.push({id:'ACB'+year+'_'+m.id,comp:'ACB',year,game:m.id,date:p.year+'-'+p.month+'-'+p.day,hora:p.hour+':'+p.minute,round:'Jornada '+r.roundNumber,home:teams.get(m.homeTeamId),away:teams.get(m.awayTeamId),homeCode:'ACB'+m.homeTeamId,awayCode:'ACB'+m.awayTeamId,homeScore:m.homeScore,awayScore:m.awayScore});
 }
 return out;
}
async function fetchCalendar(year){
 try{
  const r=await fetch('https://api2.acb.com/api/seasondata/Calendar/season-calendar?competitionId=1&editionId='+(year+1-1936),{signal:AbortSignal.timeout(7000),redirect:'error'});
  if(!r.ok)throw Error('HTTP '+r.status);
  const d=await r.json();
  if(d.selectedFilters?.season!==year+1-1936)throw Error('Temporada incorrecta');
  return calendar(d,year);
 }catch(e){
  if(year===2026){
   const d=JSON.parse(await fs.readFile(path.join(__dirname,'../datos/acb-calendario-2026.json'),'utf8'));
   return calendar(d,year);
  }
  throw Error('ACB no permite consultar el calendario de esta temporada desde el servidor.');
 }
}
async function fetchBox(game){
 let r;
 try{r=await fetch('https://api2.acb.com/api/matchdata/Result/boxscores?matchId='+game,{signal:AbortSignal.timeout(9000),redirect:'error'});}
 catch{throw Error('No hay conexión con ACB. Puedes abrir el JSON del acta desde el importador.');}
 if(!r.ok)throw Error('ACB respondió HTTP '+r.status+'. Abre el JSON del acta desde el importador.');
 let d;try{d=await r.json()}catch{throw Error('ACB no devolvió JSON. Abre el JSON del acta desde el importador.')}
 if(!Array.isArray(d.teamBoxscores)||d.matchFinished!==true)throw Error('El acta ACB todavía no está finalizada o cambió de formato.');
 return d;
}
module.exports={calendar,fetchCalendar,fetchBox};
