// Adaptador de calendario. No publica actas ni accede a Firebase.
const BASE='https://api-live.euroleague.net/v2/competitions/';
const validComp=c=>['E','U'].includes(c);
const seasonYear=(d=new Date())=>d.getUTCFullYear()-(d.getUTCMonth()<6?1:0);
function normalizeGame(g,comp,year,now=new Date()){
  if(g.played!==true||!['result','confirmed','finished','final'].includes(String(g.gameStatus||'').toLowerCase()))return null;
  const game=Number(g.gameCode),date=String(g.localDate||g.date||'').slice(0,10);
  const a=g.local?.club,b=g.road?.club;
  const home=String(a?.name||a?.editorialName||'').trim(),away=String(b?.name||b?.editorialName||'').trim();
  const homeScore=g.local?.score,awayScore=g.road?.score;
  if(!Number.isInteger(game)||game<1||game>9999||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
      date<year+'-07-01'||date>(year+1)+'-06-30'||date>now.toISOString().slice(0,10)||
      !home||!away||home===away||home.length>160||away.length>160||
      ![homeScore,awayScore].every(n=>Number.isInteger(n)&&n>=0&&n<=999)||homeScore===awayScore)
    throw Error('Resultado final con formato no reconocido: '+comp+year+'_'+game);
  const label=String(g.roundName||g.roundAlias||g.phaseType?.name||'').trim();
  const round=Number.isInteger(g.round)?(/^round\s+\d+$/i.test(label)||!label?'Jornada '+g.round:label).slice(0,80):
    label.slice(0,80)||'Partido '+game;
  const result={id:comp+year+'_'+game,comp,year,game,date,round,home,away,homeScore,awayScore,homeCode:String(a.code||'').trim(),awayCode:String(b.code||'').trim()};
  // Solo se añade la hora si la fuente proporciona un instante inequívoco.
  const timestamp=[g.date,g.localDate].find(v=>typeof v==='string'&&/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(v)&&Number.isFinite(Date.parse(v)));
  if(timestamp){const iso=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(timestamp));if(/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(iso)){[result.date,result.hora]=iso.split(' ')}}
  return result;
}
async function fetchSeason(comp,year,fetcher=fetch,now=new Date()){
  if(!validComp(comp)||!Number.isInteger(year)||year<2000||year>2099)throw Error('Competición o temporada inválidas.');
  const games=new Map();let total,offset=0;
  do{
    const r=await fetcher(BASE+comp+'/seasons/'+comp+year+'/games?limit=100&offset='+offset,{signal:AbortSignal.timeout(12000),redirect:'error',headers:{Accept:'application/json'}});
    if(!r.ok)throw Error('Calendario '+comp+year+' HTTP '+r.status);
    const page=await r.json();
    if(!Array.isArray(page.data)||!Number.isInteger(page.total)||page.total<0||page.total>1500||page.total<offset+page.data.length||(total!==undefined&&total!==page.total))throw Error('Calendario incompleto o formato distinto.');
    total=page.total;
    if(!page.data.length&&offset<total)throw Error('Página vacía antes del final.');
    for(const g of page.data){
      const game=Number(g.gameCode);
      if(!Number.isInteger(game)||game<1||games.has(game))throw Error('Paginación repetida o inválida.');
      games.set(game,normalizeGame(g,comp,year,now));
    }
    offset+=page.data.length;
  }while(offset<total);
  return [...games.values()].filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date)||b.game-a.game);
}
module.exports={fetchSeason,normalizeGame,seasonYear};
