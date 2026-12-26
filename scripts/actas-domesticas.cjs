// API-Basketball: integración de servidor. Sin claves ni llamadas desde el navegador.
// La cobertura depende del curso y del contrato del proveedor.
const BASE='https://v1.basketball.api-sports.io/';
const LEAGUES=Object.freeze({
  FEB:{country:'ES',names:['LEB - Oro','LEB Oro','Primera FEB']},
  LBA:{country:'IT',names:['Lega A','Serie A','LBA']},
  GBL:{country:'GR',names:['A1','Greek Basket League','GBL','Basket League']}
});
const comps=Object.keys(LEAGUES), validComp=c=>Object.hasOwn(LEAGUES,c);
const clean=x=>String(x??'').trim();
const norm=x=>clean(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const idOK=n=>Number.isSafeInteger(n)&&n>0&&n<=9999999999;
const season=y=>`${y}-${y+1}`;
const check=(v,m)=>{if(!v)throw Error(m)};
function num(n){if(n==null||n==='')return null;check(typeof n==='number'&&Number.isInteger(n)&&Math.abs(n)<=999,'Dato estadístico no reconocido.');return n}
const cache=new Map();
async function request(path,params,fetcher=fetch){
  const key=process.env.BASKETBALL_API_KEY;
  check(key,'Configura BASKETBALL_API_KEY en el servidor para activar las ligas nacionales.');
  const r=await fetcher(BASE+path+'?'+new URLSearchParams(params),{signal:AbortSignal.timeout(7000),redirect:'error',headers:{'x-apisports-key':key}});
  check(r.ok,'El proveedor de estadísticas no está disponible (HTTP '+r.status+').');
  const d=await r.json();
  check(!d.errors||Object.keys(d.errors).length===0,'El proveedor ha rechazado la consulta. Comprueba cuota, temporada y plan.');
  check(Array.isArray(d.response)&&d.results===d.response.length,'Respuesta incompleta del proveedor.');
  return d.response;
}
async function league(comp,year,fetcher=fetch){
  check(validComp(comp)&&Number.isInteger(year)&&year>=2000&&year<=2099,'Competición o temporada inválidas.');
  const k=comp+year,hit=cache.get(k);if(hit&&Date.now()-hit.time<3600000)return hit.promise;
  const cfg=LEAGUES[comp];
  const promise=(async()=>{
    const rows=await request('leagues',{code:cfg.country,season:season(year),type:'league'},fetcher);
    const candidates=rows.filter(l=>l.country?.code===cfg.country&&cfg.names.some(n=>norm(n)===norm(l.name))&&String(l.type).toLowerCase()==='league'&&idOK(l.id));
    check(candidates.length===1,'No se ha podido identificar de forma inequívoca '+comp+' en '+season(year)+'.');
    const l=candidates[0],s=l.seasons?.find(s=>s.season===season(year));
    check(s?.coverage?.games?.statistics?.players===true,'El proveedor no confirma actas individuales de '+comp+' para '+season(year)+'.');
    return l;
  })();
  if(cache.size>=24)cache.delete(cache.keys().next().value);
  cache.set(k,{time:Date.now(),promise});
  try{return await promise}catch(e){if(cache.get(k)?.promise===promise)cache.delete(k);throw e}
}
function normalizeGame(g,comp,year,leagueId,now=new Date()){
  check(g.league?.id===leagueId&&g.league?.season===season(year),'Partido de otra competición o temporada.');
  if(!['FT','AOT'].includes(g.status?.short))return null;
  const game=g.id,a=g.teams?.home,b=g.teams?.away,home=clean(a?.name),away=clean(b?.name),homeScore=g.scores?.home?.total,awayScore=g.scores?.away?.total;
  const stamp=typeof g.date==='string'?new Date(g.date):new Date(NaN);
  check(Number.isFinite(stamp.getTime())&&stamp<=now,'Fecha de partido incorrecta.');
  // Comparación cronológica homogénea en hora de Madrid, incluidos los encuentros griegos.
  const pieces=Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(stamp).map(x=>[x.type,x.value]));
  const date=`${pieces.year}-${pieces.month}-${pieces.day}`,hora=`${pieces.hour}:${pieces.minute}`;
  check(idOK(game)&&idOK(a?.id)&&idOK(b?.id)&&a.id!==b.id&&home&&away&&home.length<=120&&away.length<=120&&date>=year+'-07-01'&&date<=(year+1)+'-06-30'&&[homeScore,awayScore].every(n=>Number.isInteger(n)&&n>=0&&n<=999)&&homeScore!==awayScore,'Resultado final no válido.');
  const r=clean(g.league?.round||g.round),stage=clean(g.league?.stage||g.stage);
  const round=[stage,/^\d+$/.test(r)?'Jornada '+r:r].filter(Boolean).join(' · ').slice(0,60)||'Liga';
  return {id:comp+year+'_'+game,comp,year,game,date,hora,round,home,away,homeScore,awayScore,homeCode:'AS'+a.id,awayCode:'AS'+b.id};
}
async function fetchSeason(comp,year,fetcher=fetch,now=new Date()){
  const l=await league(comp,year,fetcher),rows=await request('games',{league:l.id,season:season(year),timezone:'Europe/Madrid'},fetcher);
  check(rows.length>0&&rows.length<=1500,'Calendario vacío o incompleto.');
  const seen=new Set(),games=[];
  for(const g of rows){check(idOK(g.id)&&!seen.has(g.id),'Calendario duplicado.');seen.add(g.id);const m=normalizeGame(g,comp,year,l.id,now);if(m)games.push(m)}
  return games.sort((a,b)=>b.date.localeCompare(a.date)||b.hora.localeCompare(a.hora)||b.game-a.game);
}
function playerLine(p,teamId,game){
  check(p.game?.id===game&&p.team?.id===teamId&&idOK(p.player?.id)&&clean(p.player.name)&&clean(p.player.name).length<=120,'Jugador o equipo no reconocido.');
  const row={Player:clean(p.player.name),Player_ID:'PAS'+p.player.id,Team:'AS'+teamId};
  if(p.type==='dnp'||p.type==='did_not_play'||/^DNP$/i.test(clean(p.minutes))){row.Minutes='DNP';}
  else{row.Minutes=clean(p.minutes);check(/^\d{1,2}:[0-5]\d$/.test(row.Minutes),'El proveedor no ha entregado los minutos de '+row.Player+'.');}
  // El ejemplo oficial de players statistics emplea field_goals como tiros de dos.
  for(const [target,val] of Object.entries({Points:p.points,FieldGoalsMade2:p.field_goals?.total,FieldGoalsAttempted2:p.field_goals?.attempts,FieldGoalsMade3:p.threepoint_goals?.total,FieldGoalsAttempted3:p.threepoint_goals?.attempts,FreeThrowsMade:p.freethrows_goals?.total,FreeThrowsAttempted:p.freethrows_goals?.attempts,TotalRebounds:p.rebounds?.total,OffensiveRebounds:p.rebounds?.offence,DefensiveRebounds:p.rebounds?.defense,Assistances:p.assists,Steals:p.steals,Turnovers:p.turnovers,BlocksFavour:p.blocks,FoulsCommited:p.personal_fouls,FoulsReceived:p.fouls_received,Valuation:p.valuation}))row[target]=num(val);
  if(row.Minutes==='DNP')check(!Object.values(row).some(v=>typeof v==='number'&&v!==0),'Jugador sin minutos con estadísticas: '+row.Player);
  else check(row.Points!==null&&row.Points>=0,'Faltan puntos del jugador '+row.Player+'.');
  return row;
}
function boxscore(games,players,comp,year,game,leagueId,now=new Date()){
  check(games.length===1&&games[0].id===game,'No se reconoce el partido.');
  const info=normalizeGame(games[0],comp,year,leagueId,now);check(info,'El partido no ha finalizado.');
  const ids=[games[0].teams.home.id,games[0].teams.away.id],seen=new Set();
  check(players.length>=10&&players.length<=48,'Acta individual todavía incompleta.');
  for(const p of players){check(ids.includes(p.team?.id)&&!seen.has(p.player?.id),'Acta equivocada o con jugadores duplicados.');seen.add(p.player.id)}
  const Stats=ids.map((id,i)=>{
    const lines=players.filter(p=>p.team?.id===id).map(p=>playerLine(p,id,game));
    const score=i?info.awayScore:info.homeScore,played=lines.filter(x=>x.Minutes!=='DNP');
    const mins=played.reduce((s,p)=>{const [m,sec]=p.Minutes.split(':').map(Number);return s+m+sec/60},0);
    check(played.length>=5&&Math.abs(mins-25*Math.round(mins/25))<0.5&&mins>=199.5&&played.reduce((s,p)=>s+p.Points,0)===score,'Acta incompleta: minutos o marcador no coinciden.');
    return {Team:i?info.away:info.home,PlayersStats:lines,totr:{Points:score}};
  });
  return {SeasonCode:comp+year,GameCode:game,Ended:true,Status:'Final',Meta:info,Stats};
}
async function fetchActa(comp,year,game,fetcher=fetch,now=new Date()){
  check(idOK(game),'Código de partido no válido.');
  const l=await league(comp,year,fetcher);
  const games=await request('games',{id:game,timezone:'Europe/Madrid'},fetcher);
  check(games.length===1&&games[0].id===game&&normalizeGame(games[0],comp,year,l.id,now),'Partido no finalizado o no pertenece a esta liga.');
  const players=await request('games/statistics/players',{id:game},fetcher);
  return boxscore(games,players,comp,year,game,l.id,now);
}
module.exports={comps,validComp,fetchSeason,fetchActa,normalizeGame,boxscore};
