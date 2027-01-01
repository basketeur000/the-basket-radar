// Adaptadores del importador. No hay lecturas ni escrituras de Firestore aquí.
const {createHash}=require('node:crypto');
const months='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
// Convertir únicamente cuando la zona de origen es conocida.
const madrid=(date,hhmm,tz)=>{
 if(!/^\d\d:\d\d$/.test(hhmm))return '';
 const ms=Date.parse(date+'T'+hhmm+'Z');
 const clock=(zone,at)=>new Intl.DateTimeFormat('es-ES',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at);
 const [h,m]=clock(tz,ms).split(':').map(Number);
 const offset=(60*h+m-60*Number(hhmm.slice(0,2))-Number(hhmm.slice(3))+1440)%1440;
 return clock('Europe/Madrid',ms-offset*60000);
};
// La clave depende del cruce y la ronda. Un aplazamiento conserva el identificador.
const gameId=s=>createHash('sha256').update(s).digest().readUInt32BE()||1;
const LT='https://en.lkl.lt/',VT='https://org.infobasket.su/',FIBA='https://reports.fiba.basketball/api/';
const fibaFolder=(c,y,q)=> (y+1)+'/'+(c==='BCL'?'BCL '+(q?'QR ':'')+(y+1):'FEC')+'/';
const comps=['LKL','VTB','BCL','FEC','BSL'];
const calendarMemo=new Map();
module.exports=({get,check,meta,finish,player,shot,pad,text})=>{
 const iso=(y,m,d)=>y+'-'+pad(months.indexOf(m.toUpperCase().slice(0,3))+1)+'-'+pad(d);
 const json=async url=>JSON.parse(await get(url));
 function lithuania(html,y,fragment=false){
  check(fragment||html.includes('selected>'+y+'-'+(y+1)),'Temporada de LKL distinta de la seleccionada.');
  const body=fragment?html:html.split(/data-championship="lkl" data-season="\d+">/)[1]?.split('js-games-paginator')[0]||'';
  const games=[];
  for(const block of body.split('font-semibold text-2xl mt-8 mb-2">').slice(1)){
   const d=block.match(/^\w+ (\w+) (\d+)/);
   if(!d)continue;
   const date=iso(y+(months.indexOf(d[1].slice(0,3).toUpperCase())<6),d[1],d[2]);
   for(const row of block.split('class="result-item"').slice(1)){
    const match=row.match(/rungtynes\/(\d+)">([\s\S]*?)<\/a>/);
    if(!match)continue;
    const score=text(match[2]).match(/^(\d+)\s*-\s*(\d+)$/);
    if(!score||score[1]===score[2])continue;
    const teams=[...row.matchAll(/\/komandos\/([\w-]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(t=>text(t[2].match(/alt="([^"]+)"/)?.[1]));
    check(teams.length===2);
    games.push(meta('LKL',y,+match[1],date,madrid(date,row.match(/\d\d:\d\d/)?.[0],'Europe/Vilnius'),'LKL · Partido '+match[1],...teams,+score[1],+score[2],...(fragment?[{slugs:[...row.matchAll(/\/komandos\/([\w-]+)"/g)].map(t=>t[1])}]:[])));
   }
  }
  check(games.length,'No se encontraron resultados LKL.');
  return games;
 }
 function lithuaniaBox(html,b,m){
  const prop=k=>JSON.parse(html.match(new RegExp(':'+k+'="([^"]+)"'))[1].replaceAll('&quot;','"').replaceAll('&amp;','&'));
  check(html.includes('game-status="Finished"')&&html.includes('game-id="'+m.game+'"'),'El partido LKL no está cerrado.');
  const teams=prop('teams-info'),names=prop('players'),date=prop('game-info').time.match(/(\d{4})\s+(\w+) (\d+)/);
  check(date&&iso(...date.slice(1))===m.date,'Fecha distinta del calendario LKL.');
  m={...m};
  return finish(m,['home','away'].map(side=>{
   const t=teams[side],tot=b.gameStatistics[t.id];
   check(tot?.game_id===m.game&&tot.points===m[side+'Score']&&(m.slugs?m.slugs[side==='home'?0:1]===t.slug:m[side]===t.name),'El resultado no coincide con el calendario LKL.');
   check(Number.isInteger(t.id)&&t.name&&teams.home.id!==teams.away.id,'Equipo LKL desconocido.');
   m[side+'Code']='LKL'+t.id;
   if(m.slugs)m[side]=t.name;
   return b.boxscore[side].players.map(p=>{
    const person=names[side].find(x=>x.slug===p.slug);
    check(person,'Falta un jugador de LKL.');
    const v=k=>p[k]?.value;
    return player(person.name,'PLKL'+person.id,v('time'),v('points'),shot(v('fg2')),shot(v('fg3')),shot(v('ft')),v('offensive_rebounds'),v('defensive_rebounds'),v('total_rebounds'),v('assists'),v('turnovers'),v('steals'),v('blocks'),v('fouls'),v('fouls_on'),v('efficiency'));
   });
  }));
 }
 function vtb(data,y){
  const games=data.filter(p=>p.GameStatus===1&&['VTB','VTB UL'].includes(p.LeagueShortNameEn)&&p.ScoreA!==p.ScoreB).map(p=>meta('VTB',y,p.GameID,p.GameDate.split('.').reverse().join('-'),madrid(p.GameDate.split('.').reverse().join('-'),p.GameTimeMsk,'Europe/Moscow'),p.GameNumber,p.ShortTeamNameAen,p.ShortTeamNameBen,p.ScoreA,p.ScoreB,{homeCode:'VTB'+p.TeamAid,awayCode:'VTB'+p.TeamBid}));
  check(games.length,'No se encontraron partidos finalizados de la VTB.');
  return games;
 }
 function vtbBox(d,m){
  check(d.GameStatus===1&&d.Online?.GameID===m.game&&d.GameDate.split('.').reverse().join('-')===m.date&&['VTB','VTB UL'].includes(d.LeagueShortNameEn),'El partido VTB no coincide con el calendario.');
  return finish(m,['home','away'].map((side,i)=>{
   const t=d.GameTeams.find(t=>t.TeamNumber===i+1);
   check('VTB'+t.TeamID===m[side+'Code']&&t.Score===m[side+'Score']);
   return t.Players.map(p=>{
    const n=k=>p[k]??0;
    return player([p.FirstNameEn,p.LastNameEn].join(' ').trim()||p.PersonNameRu,'PVTB'+p.PersonID,p.PlayedTime||'0:00',n('Points'),[n('Goal2'),n('Shot2')],[n('Goal3'),n('Shot3')],[n('Goal1'),n('Shot1')],n('OffRebound'),n('DefRebound'),n('Rebound'),n('Assist'),n('Turnover'),n('Steal'),n('Blocks'),n('Foul'),n('OpponentFoul'),null);
   });
  }));
 }
 // Las celdas vacías de los informes FIBA representan ceros. Se leen por
 // coordenada, conservando el espacio reservado a cada columna.
 async function pdfLines(bytes,limit=8){
  check(bytes.length<4000000&&bytes.toString('ascii',0,5)==='%PDF-','Formato de PDF incorrecto.');
  const doc=await require('unpdf').getDocumentProxy(new Uint8Array(bytes));
  try{
   const lines=[];
   check(doc.numPages<=limit);
   for(let i=1;i<=doc.numPages;i++){
    const items=(await (await doc.getPage(i)).getTextContent()).items, map=new Map();
    for(const {str,transform} of items){
     if(!str?.trim())continue;
     const x=transform[4],y=[...map.keys()].find(v=>Math.abs(v-transform[5])<1)??transform[5];
     if(!map.has(y))map.set(y,[]);
     map.get(y).push({x,s:str.trim()});
    }
    for(const [,r] of [...map].sort((a,b)=>b[0]-a[0]))lines.push(r.sort((a,b)=>a.x-b.x));
   }
   return lines;
  }finally{await doc.cleanup?.();await doc.loadingTask?.destroy?.()}
 }
 const words=(r,a=0,b=700)=>r.filter(c=>c.x>=a&&c.x<b).map(c=>c.s).join(' ');
 function fixtureRef(comp,year,date,folder,qr){
  check(['BCL','FEC'].includes(comp)&&/^\d{4}-\d\d-\d\d$/.test(date)&&/^[A-Z0-9]{1,14}_[A-Z0-9]{2,9}_[A-Z0-9]{2,9}$/.test(folder));
  const path=fibaFolder(comp,year,qr)+date+'/'+folder+'/boxscore_'+folder+'_'+date.replaceAll('-','')+'.pdf';
  const game=gameId((qr?'Q':'M')+folder);
  return {comp,year,game,date,folder,qr,report:path};
 }
 async function fibaBox(bytes,ref){
  const {comp,year,game,date,folder,qr,report}=ref;
  const lines=await pdfLines(bytes),body=lines.map(r=>words(r)).join('\n');
  const score=body.match(/^([A-Z0-9]+) (\d+) vs (\d+) ([A-Z0-9]+)$/m);
  const day=body.match(/Game Date: \w+ (\d+) (\w+) (\d{4})/);
  const [round,h,a]=folder.split('_');
  check(day&&iso(day[3],day[2],day[1])===date&&score&&score[1]===h&&score[4]===a,'El PDF no corresponde al partido.');
  const old=/AS TO ST BS PF FD \+\/- EF PTS/.test(body);
  check(old||/AS TO ST BS PF FD EF \+\/- PTS/.test(body),'Formato desconocido de columnas FIBA.');
  const clubs=[],sides=[];
  let list=null;
  for(const [index,row] of lines.entries()){
   const line=words(row);
   if(line.startsWith([h,a][clubs.length]+' - ')){
    clubs.push(line.slice(line.indexOf(' - ')+3));
    sides.push(list=[]);continue;
   }
   if(line.includes('Team/Coach')||line.startsWith('Totals'))list=null;
   if(!list||!/^\d{1,3}$/.test(words(row,0,31)))continue;
   const full=words(row,31,155)||[lines[index-1],lines[index+1]].filter(r=>r&&r.every(v=>v.x>=31&&v.x<155)).map(r=>words(r)).join(' ');
   const name=full.replace(/\(C\)|\*/g,'').trim().split(/\s+/);
   const split=name.findIndex(s=>/\p{Ll}/u.test(s));
   const label=(split>0?name.slice(split).concat(name.slice(0,split).map(s=>s.slice(0,1)+s.slice(1).toLowerCase())):name).join(' ');
   const min=words(row,155,181);
   const pair=x=>shot(words(row,x,x+24)||'0/0');
   const n=x=>words(row,x,x+15)||'0';
   const p=player(label,'',min,words(row,565),pair(223),pair(269),pair(313),n(370),n(389),n(406),n(423),n(440),n(456),n(472),n(489),n(505),(old?words(row,544,565):words(row,522,544))||'0');
   check(p.DNP||p.OffensiveRebounds+p.DefensiveRebounds===p.TotalRebounds,'Formato de rebotes FIBA incorrecto.');
   list.push(p);
  }
  check(clubs.length===2);
  const phase=qr||comp==='FEC'&&/^\d+[AB]$/.test(round)?'Previa':/^[A-Z]\d+$/.test(round)?'Grupo '+round[0]:'Partido';
  // El informe indica una hora local sin zona. Evitar presentarla como hora peninsular.
  const m=meta(comp,year,game,date,'',phase+' · '+round,...clubs,+score[2],+score[3],{homeCode:comp+h,awayCode:comp+a,folder,qr,report,...(comp==='FEC'&&+score[2]===+score[3]?{twoLeg:true}:{})});
  return finish(m,sides);
 }
 async function reportBox(ref){
  const url=FIBA+'download.php?file='+encodeURIComponent(ref.report);
  const r=await fetch(url,{signal:AbortSignal.timeout(14000)});
  check(r.ok,'La web oficial de FIBA respondió HTTP '+r.status+'.');
  const box=await fibaBox(Buffer.from(await r.arrayBuffer()),ref);
  calendarMemo.set(box.Meta.id,box);
  if(calendarMemo.size>80)calendarMemo.delete(calendarMemo.keys().next().value);
  return box;
 }
 // El calendario de FIBA, a diferencia del acta, incluye la hora UTC.
 async function fibaTimes(bytes){
  const times=new Map();let date='';
  for(const row of await pdfLines(bytes,40)){
   const line=words(row);
   const d=line.match(/^[A-Z]{3} (\d{1,2}) ([A-Z]{3}) (20\d\d) /);
   if(d)date=iso(d[3],d[2],d[1]);
   const g=line.match(/\b\d\d:\d\d (\d\d:\d\d) (?:\d\d:\d\d )?([A-Z0-9]+) vs ([A-Z0-9]+) /);
   if(g&&date)times.set([date,g[2],g[3]].join('_'),madrid(date,g[1],'UTC'));
  }
  return times;
 }
 function fillTime(m,times){
  m.hora=times.get([m.date,...m.folder.split('_').slice(1)].join('_'))||m.hora;
 }
 async function scheduleTime(c,y,qr,items){
  if(!items.length)return;
  try{
   const url=FIBA+'download.php?file='+encodeURIComponent(fibaFolder(c,y,qr)+'competition-schedule.pdf');
   const res=await fetch(url,{signal:AbortSignal.timeout(8000)});
   if(!res.ok)return;
   const times=await fibaTimes(Buffer.from(await res.arrayBuffer()));
   for(const g of items)fillTime(g,times);
  }catch{ /* La hora es opcional, nunca se sustituye por la local de la sede. */ }
 }
 async function fibaCalendar(c,y,full,saved){
  const list=async path=>(await json(FIBA+'list.php?path='+encodeURI(path))).folders.map(x=>x.name);
  const refs=[];
  for(const qr of c==='BCL'?[false,true]:[false]){
   const base=fibaFolder(c,y,qr);
   const days=(await list(base)).filter(d=>/^\d{4}-\d\d-\d\d$/.test(d)&&d<=new Date().toISOString().slice(0,10)).sort().reverse();
   for(const date of days.slice(0,full?days.length:3)){
    if(!full&&qr&&saved.some(g=>!g.qr))break;
    for(const folder of await list(base+date+'/')){
     if(!/^[A-Z0-9]+_[A-Z0-9]+_[A-Z0-9]+$/.test(folder))continue;
     const ref=fixtureRef(c,y,date,folder,qr);
     const known=saved.find(g=>g.id===c+y+'_'+ref.game)||refs.find(r=>r.game===ref.game);
     check(!known||known.folder===folder,'El identificador del partido FIBA ya existe con otros equipos.');
     if(!known)refs.push(ref);
    }
   }
  }
  const fresh=[];
  for(let i=0;i<Math.min(refs.length,process.env.GITHUB_ACTIONS?90:9);i+=3){
   const results=await Promise.allSettled(refs.slice(i,i+3).map(reportBox));
   for(const r of results)if(r.status==='fulfilled')fresh.push(r.value.Meta);
   else if(process.env.GITHUB_ACTIONS)console.warn(c,r.reason.message);
  }
  check(!refs.length||fresh.length,'No se han podido validar las actas nuevas de FIBA.');
  await Promise.all([true,false].map(q=>scheduleTime(c,y,q,fresh.filter(g=>g.qr===q))));
  return fresh;
 }
 // El portal TBF puede denegar las peticiones del servidor. Datos de BSL de
 // 365Scores, competición 79. Se excluyen técnicos y jugadores sin ficha.
 const TR='https://webws.365scores.com',params='appTypeId=5&langId=1&timezoneName=Europe%2FIstanbul';
 function turkishFixture(g,y){
  check(g.competitionId===79&&g.sportId===2&&g.statusGroup===4&&/^Final/i.test(g.statusText),'El partido no figura como finalizado en la BSL.');
  const h=g.homeCompetitor,a=g.awayCompetitor;
  return meta('BSL',y,g.id,g.startTime.slice(0,10),madrid(g.startTime.slice(0,10),g.startTime.slice(11,16),'Europe/Istanbul'),g.stageNum===1?'Jornada '+g.roundNum:[g.roundName,g.roundNum].filter(Boolean).join(' '),h.name,a.name,h.score,a.score,{homeCode:'BSL'+h.id,awayCode:'BSL'+a.id});
 }
 async function turkishCalendar(y,full){
  let path='/web/games/results/?'+params+'&competitions=79';
  const all=new Map();
  for(let i=0;path&&i<(full?22:1);i++){
   const url=new URL(path,TR);
   check(url.origin===TR&&url.pathname.startsWith('/web/games/')&&url.searchParams.get('competitions')==='79');
   const data=await json(url.href);
   for(const g of data.games){
    if(g.startTime.slice(0,10)<y+'-07-01'||g.startTime.slice(0,10)>(y+1)+'-06-30'||g.statusGroup!==4||!g.hasLineups)continue;
    all.set(g.id,turkishFixture(g,y));
   }
   if(!data.games.length||data.games.some(g=>g.startTime<y+'-07-01'))break;
   path=data.paging?.previousPage;
  }
  check(all.size,'No se encontraron partidos finalizados de la BSL.');
  return [...all.values()];
 }
 function bslBox(g,y,id,fixture){
  const m=turkishFixture(g,y);
  check(m.game===id&&(!fixture||['id','homeCode','awayCode','homeScore','awayScore','date'].every(k=>fixture[k]===m[k])),'El marcador o los equipos no coinciden con la BSL.');
  return finish(m,[g.homeCompetitor,g.awayCompetitor].map(t=>t.lineups.members.filter(p=>[1,2].includes(p.status)).map(p=>{
   const member=g.members.find(n=>n.id===p.id&&n.competitorId===t.id);
   check(member?.name,'Falta la identidad de un jugador de la BSL.');
   const v=k=>p.stats?.find(x=>x.type===k)?.value;
   const two=shot(v(5)),three=shot(v(9));
   if(p.hasStats)check([v(1),v(2),...two,...three].every(n=>n!=null),'Faltan datos de participación en la BSL.');
   return player(member.name,member.athleteId?'PBSL'+member.athleteId:'',(v(1)||'DNP').replace(/^(\d+):60$/,(_,min)=>(+min+1)+':00'),v(2),two.map((n,i)=>n==null?null:n-three[i]),three,shot(v(13)),v(15),v(16),v(17),v(18),v(20),v(19),v(21),v(22),null,null);
  })));
 }
 async function turkishBox(y,id,m){
  return bslBox((await json(TR+'/web/game/?'+params+'&gameId='+id)).game,y,id,m);
 }
 async function calendar(c,y,full,saved=[]){
  if(c==='LKL'){
   const base=LT+'rezultatai',html=await get(base);
   const a=lithuania(html,y);
   const count=Math.max(1,...[...html.split('data-championship="kmt" data-season')[0].matchAll(/rezultatai\?page=(\d+)/g)].map(m=>+m[1]));
   for(let p=2;p<=Math.min(count,full?35:2);p++)a.push(...lithuania(await get(base+'?page='+p),y));
   return a;
  }
  if(c==='VTB'){
   const page=await get('https://vtb-league.com/en/schedule/');
   const id=page.match(/rbwidget\/schedule\/\?compId=(\d+)/)?.[1];
   check(id,'No se encontró el calendario VTB.');
   return vtb(await json(VT+'Comp/GetCalendar/?comps='+id+'&format=json'),y);
  }
  if(c==='BSL')return turkishCalendar(y,full);
  return fibaCalendar(c,y,full,saved);
 }
 async function box(c,y,g,m,fresh=false){
  if(c==='BSL')return turkishBox(y,g,m);
  const key=c+y+'_'+g;
  if(!fresh&&calendarMemo.has(key))return calendarMemo.get(key);
  if(!m){
   if(['BCL','FEC'].includes(c))throw Error('Elige el partido desde el índice FIBA actualizado.');
   m=(await calendar(c,y,true)).find(t=>t.game===g);
  }
  check(m?.id===key,'No se encontró el partido en el calendario.');
  if(c==='VTB')return vtbBox(await json(VT+'Widget/GetOnline/'+g+'?format=json&lang=en'),m);
  if(c==='LKL'){
   const [html,b]=await Promise.all([get(LT+'rungtynes/'+g),json(LT+'api/livestream/boxscore/'+g)]);
   return lithuaniaBox(html,b,m);
  }
  const ref=fixtureRef(c,y,m.date,m.folder,m.qr);
  check(ref.game===g);
  const b=await reportBox(ref);
  if(m.hora)b.Meta.hora=m.hora;
  return b;
 }
 return {comps,fibaTimes,fillTime,bslBox,turkishFixture,calendar,box,lithuania,lithuaniaBox,vtb,vtbBox,fibaBox,fixtureRef};
};
