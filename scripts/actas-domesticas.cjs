// Adaptadores de las competiciones. Solo URLs de origen fijo.
const FEB='https://www.feb.es/competiciones/',ITA='https://www.legabasket.it/',GRE='https://www.esake.gr/el/action/';
const check=(v,m='Formato de acta no reconocido.')=>{if(!v)throw Error(m)};
const pad=n=>String(n).padStart(2,'0');
const text=s=>String(s??'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<br\s*\/?>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/g,'&').replace(/&(?:apos|#39);/g,"'").replace(/&quot;/g,'"').replace(/&#(\d{1,6});/g,(_,n)=>String.fromCodePoint(+n)).replace(/&([AEIOUaeiou])acute;/g,(_,v)=>(v+'\u0301').normalize()).replace(/&ntilde;/gi,s=>s[1]==='N'?'Ñ':'ñ').replace(/\s+/g,' ').trim();
const rows=s=>Array.from(s.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi),m=>m[1]);
const cells=s=>Array.from(s.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi),m=>text(m[1]));
const europa=require('./actas-europa.cjs')({get,check,meta,finish,player,shot,pad,text});
const comps=[...europa.comps,'ABA','FEB','LBA','GBL'],validComp=c=>comps.includes(c);
async function get(url){
 const r=await fetch(url,{headers:{Accept:'text/html,application/json'},signal:AbortSignal.timeout(url.startsWith(GRE)?(process.env.GITHUB_ACTIONS?36000:24000):15000),redirect:'follow'});
 check(r.ok,'La web oficial respondió HTTP '+r.status+'.');
 const raw=await r.text();check(raw.length<7500000,'Respuesta demasiado grande.');return raw;
}
function meta(comp,year,game,date,hora,round,home,away,homeScore,awayScore,extra={}){
 check(validComp(comp)&&Number.isInteger(year)&&year>=2000&&year<=2099&&Number.isSafeInteger(game)&&game>0&&game<=9999999999);
 check(/^\d{4}-\d\d-\d\d$/.test(date)&&date>=year+'-07-01'&&date<=(year+1)+'-06-30'&&new Date(date).toISOString().slice(0,10)===date,'Fecha fuera de la temporada elegida.');
 check(home&&away&&home!==away&&[homeScore,awayScore].every(n=>Number.isInteger(n)&&n>=0&&n<=999)&&(homeScore!==awayScore||(comp==='FEC'&&extra.twoLeg&&homeScore>0)),'El partido todavía no tiene un resultado final válido.');
 return {id:comp+year+'_'+game,comp,year,game,date,hora,round,home,away,homeScore,awayScore,...extra};
}
function number(v){if(v==null||/^(?:-|—|)$/.test(v))return null;check(/^[+-]?\d{1,3}$/.test(String(v)));return +v}
function shot(v){const p=String(v).match(/^(\d+)\s*[-/]\s*(\d+)/);return p?[+p[1],+p[2]]:[null,null]}
function player(name,id,mins,pts,two,three,ft,ro,rd,reb,ast,lost,steal,blocks,fouls,drawn,rating){
 const [a,b]=two,[c,d]=three,[e,f]=ft;
 const values=[pts,a,b,c,d,e,f,ro,rd,reb,ast,lost,steal,blocks,fouls,drawn,rating].map(number);
 const names=['Points','FieldGoalsMade2','FieldGoalsAttempted2','FieldGoalsMade3','FieldGoalsAttempted3','FreeThrowsMade','FreeThrowsAttempted','OffensiveRebounds','DefensiveRebounds','TotalRebounds','Assistances','Turnovers','Steals','BlocksFavour','FoulsCommited','FoulsReceived','Valuation'];
 const DNP=/^(?:0{1,2}:00|NP|DNP|-|—|)$/i.test(mins)&&!values.some(Boolean);
 return {Player:name,Player_ID:id||'',Minutes:DNP?'DNP':mins,DNP,...Object.fromEntries(names.map((n,i)=>[n,values[i]]))};
}
function finish(m,players){
 check(players.length===2);
 const Stats=players.map((list,i)=>{
  const side=i?'away':'home',pts=m[side+'Score'];
  check(list.filter(p=>!p.DNP).length>=5&&list.length<=24&&list.reduce((s,p)=>s+(p.Points||0),0)===pts,'El acta está incompleta o los puntos no cuadran.');
  return {Team:m[side],PlayersStats:list.map(p=>({...p,Team:m[side+'Code']||''})),Total:{Points:pts}};
 });
 const times=players.map(list=>list.reduce((sum,p)=>{
   check(p.Player&&p.Player.length<=120&&Object.entries(p).every(([k,v])=>typeof v!=='number'||k==='Valuation'||v>=0),'Formato incorrecto de jugador.');
   for(const pair of [['FieldGoalsMade2','FieldGoalsAttempted2'],['FieldGoalsMade3','FieldGoalsAttempted3'],['FreeThrowsMade','FreeThrowsAttempted']]){
     const [a,b]=pair.map(k=>p[k]);check(a==null||b==null||a<=b,'Los aciertos superan los intentos.');
   }
   if(p.DNP)return sum;
   const result=p.Minutes?.match(/^(\d{1,2}):([0-5]\d)$/);
   check(result&&Number.isInteger(p.Points),'Falta un dato de participación en el acta.');
   const {FieldGoalsMade2:a,FieldGoalsMade3:b,FreeThrowsMade:c}=p;
   if([a,b,c].every(Number.isInteger))check(p.Points===a*2+b*3+c,'Los tiros no cuadran con los puntos.');
   return sum+60*Number(result[1])+Number(result[2]);
 },0));
 if(m.source==='TBLStat'&&m.roundedMinutes){
  const target=Math.round(times[0]/1500)*1500;
  check(target>=12000&&times.every((n,i)=>Math.abs(n-target)<=30*players[i].filter(p=>!p.DNP).length),'Los minutos redondeados no cuadran.');
 }else check(times.every(t=>t>=11970&&Math.abs(t-Math.round(t/1500)*1500)<30)&&Math.abs(times[0]-times[1])<36,'El acta no suma los minutos de un partido completo.');
 return {Meta:m,...(m.roundedMinutes?{roundedMinutes:true}:{}),Ended:true,SeasonCode:m.comp+m.year,GameCode:m.game,Stats};
}
function italianGame(g,year){
 check(g.year===year&&String(g.game_status)==='2','El encuentro de la LBA no está finalizado o corresponde a otra temporada.');
 const d=new Date(g.match_datetime);
 const stamp=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}).format(d).split(' ');
 return meta('LBA',year,g.id,stamp[0],stamp[1],'Jornada '+g.day_serial,g.h_team_name,g.v_team_name,g.home_final_score,g.visitor_final_score,{homeCode:'LBA'+g.h_team_id,awayCode:'LBA'+g.v_team_id});
}
function italianCalendar(d,year){
 check(d.competition?.championship_series_id===1&&d.competition.year===year&&d.competition.championship_type_id===4);
 return d.matches.filter(g=>String(g.game_status)==='2'&&g.championship_id===d.competition.id).map(g=>italianGame(g,year));
}
function italianBox(html,year,game){
 const s=html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
 check(s,'No se encontró el acta de la LBA.');
 const {match:m,scores}=JSON.parse(s[1]).props.pageProps.game;
 check(m.id===game&&m.competition_serie_id===1,'La página no corresponde a este partido de Serie A.');
 const info=italianGame(m,year);
 return finish(info,[scores.ht,scores.vt].map(t=>t.rows.filter(p=>p.player_id).map(p=>{
  const min=Number.isInteger(p.sec)?Math.floor(p.sec/60)+':'+pad(p.sec%60):p.min+':00';
  return player([p.player_name,p.player_surname].filter(Boolean).join(' '),'PLBA'+p.player_id,min,p.pun,[p.t2_r,p.t2_t],[p.t3_r,p.t3_t],[p.tl_r,p.tl_t],p.rimbalzi_o,p.rimbalzi_d,p.rimbalzi_t,p.ass,p.palle_p,p.palle_r,p.stoppate_dat,p.falli_c,p.falli_sf,p.val_lega);
 })));
}
const greekTeams={'0041ADCB':'Vikos Ioanninon','00000010':'AEK','00000005':'Aris Thessaloniki','3CA10C07':'Doxa Lefkadas','00000011':'Iraklis','B742845D':'Karditsas','0000000A':'Kolossos Rodas','0000000F':'Maroussi','BB4B460F':'Mykonos','00000002':'Olympiacos','00000001':'Panathinaikos','0000000C':'PAOK Thessaloniki','0000000D':'Peristeri','2A25C696':'Promitheas Patras'};
const toHex=n=>n.toString(16).padStart(8,'0').toUpperCase();
function greekGame(s,year,hex,confirmed=false){
 const score=s.match(/(?:game|view)-final-score row equal">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/i)?.[1];
 if(!score)return null;
 const teams=[...score.matchAll(/\/dat\/(?:resize\/)?esaketeam\/([0-9A-F]{8})\//gi)].map(x=>x[1]);
 const result=text(score.match(/text-center">([\s\S]*?)<\/div>/)?.[1]).match(/^(\d+)\s*(?:-|vs)\s*(\d+)$/i);
 if(!result||teams.length!==2||result[1]===result[2])return null;
 const period=rows(s.match(/<table class="esake-program-game-half-scores[^"]*">([\s\S]*?)<\/table>/)?.[1]||'').map(cells);
 if(!confirmed&&(period.length<4||[0,2].some((col,i)=>period.reduce((a,v)=>a+Number(v[col]),0)!==+result[i+1])))return null;
 const clock=text(s.match(/clock2?\.svg[^>]*>([\s\S]*?)<\/div>/)?.[1]);
 const time=clock.match(/(\d{1,2})\s+(\S+)\s*-?\s*(\d\d?):(\d\d)/);
 check(time,'Fecha de la GBL no reconocida.');
 const month='Ιαν Φεβ Μαρ Απρ Μαι Ιουν Ιουλ Αυγ Σεπ Οκτ Νοε Δεκ'.split(' ').findIndex(v=>time[2].normalize('NFD').replace(/\p{M}/gu,'').startsWith(v))+1;
 if(month<=0)return null;
 const stamp=new Date(Date.UTC(year+(month<7?1:0),month-1,+time[1],+time[3]-1,+time[4])).toISOString();
 const name=(id,i)=>greekTeams[id]||text(score.split('</div>')[i?2:0]);
 return meta('GBL',year,parseInt(hex,16),stamp.slice(0,10),stamp.slice(11,16),'Jornada '+(s.match(/<h5>(\d+)/)?.[1]||'—'),name(teams[0],0),name(teams[1],1),+result[1],+result[2],{homeCode:'GBL'+teams[0],awayCode:'GBL'+teams[1],officialId:hex});
}
function greekCalendar(html,year){
 const selected=html.match(/id="idchampionship"[^>]*>([\s\S]*?)<\/select>/)?.[1].match(/<option[^>]*selected[^>]*>(.*?)<\/option>/)?.[1];
 check(selected?.includes(String(year)+'-'),'Temporada griega incorrecta.');
 return html.split('class="esake-program-game">').slice(1).map(s=>{
  const hex=s.match(/EsakegameView\?idgame=([0-9A-F]{8})&(?:amp;)?mode=3/i)?.[1];
  return hex&&greekGame(s,year,hex);
 }).filter(Boolean);
}
function greekBox(html,year,game,fixture){
 const hex=toHex(game);
 check(html.includes('idgame='+hex)&&fixture?.game===game&&fixture.year===year, 'El código de partido o la temporada griega no coinciden.');
 const m=greekGame(html.split('class="esake-program-game">').at(-1),year,hex,year<=2025&&!!fixture);
 check(m&&['homeCode','awayCode','date','homeScore','awayScore'].every(k=>m[k]===fixture[k]),'El acta griega no coincide con su calendario.');
 const tables=[...html.matchAll(/class="table-stats-title"[^>]*>[\s\S]*?idteam=([A-F0-9]{8})[\s\S]*?<tbody[^>]*>([\s\S]*?)<\/tbody>/gi)];
 return finish({...m,round:fixture.round||m.round},['home','away'].map(side=>{
  const t=tables.find(x=>'GBL'+x[1]===m[side+'Code']);check(t,'Falta un equipo en el acta griega.');
  return rows(t[2]).filter(r=>r.includes('idplayer=')).map(r=>{
   const a=cells(r),pid=r.match(/idplayer=([A-F0-9]{8})/i)?.[1];
   const name=a[0].replace(/^#\s*\d+\s*/,'').trim();
   check(pid&&a.length===17);
   return player(name,'PGBL'+pid,a[15].replace(/^00:/,''),a[1],shot(a[2]),shot(a[3]),shot(a[4]),a[7],a[6],a[5],a[8],a[14],a[13],a[9],a[12],a[11],a[16]);
  });
 }));
}
function febCalendar(html,year){
 const parts=html.split(/(?=Jornada\s*(?:<[^>]*>\s*)*\d+)/i),out=[];
 check(text(html).toLowerCase().includes('primera feb')&&text(html).includes(year+'/'+(year+1)),'El calendario FEB no corresponde a la temporada.');
 for(const section of parts){
  const header=text(section).match(/Jornada\s*(\d+).*?(\d\d)\/(\d\d)\/(20\d\d)/i);
  if(!header)continue;
  for(const row of rows(section)){
   const link=row.match(/(?:partido\.aspx\?p=|partido\/)(\d+)/i);
   if(!link)continue;
   const cols=cells(row).filter(Boolean),i=cols.findIndex(c=>/^\d+\s*[-–]\s*\d+$/.test(c));
   if(i<1||!cols[i+1])continue;
   const [h,a]=cols[i].split(/[-–]/).map(Number);
   if(h===a)continue;
   out.push(meta('FEB',year,+link[1],header[4]+'-'+header[3]+'-'+header[2],'','Jornada '+header[1],cols[i-1],cols[i+1],h,a,{roundDate:true}));
  }
 }
 check(out.length,'No hay resultados FEB reconocibles. Prueba con el código del partido.');
 return out;
}
function febBox(html,year,game,fixture){
 const source=html.match(/(?:idPartido:\s*["']|action="[^"]*?partido(?:\/|\.aspx\?p=))(\d+)/i)?.[1];
 check(+source===game,'El código oficial de partido FEB no coincide con el seleccionado.');
 const body=text(html),date=body.match(/Fecha\s*:?\s*(\d\d)\/(\d\d)\/(20\d\d)\s*[-–]\s*(\d{1,2}:\d\d)/i);
 check(date&&/PRIMERA FEB/i.test(body)&&body.includes(year+'/'+(year+1)),'El acta FEB no identifica el curso o la fecha.');
 const groups=[],headings=[...html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)];
 for(const block of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
  const all=rows(block[1]);
  if(!all.some(r=>/Jugador.*MIN.*PT.*T2.*T3/i.test(text(r))))continue;
  const list=[];let total;
  for(const row of all){
   const c=cells(row);
   if(c.length<19)continue;
   const t=c.findIndex((v,i)=>i<=3&&/^\d{1,3}:[0-5]\d$/.test(v));
   if(t!==-1&&parseInt(c[t])>=200){total=number(c[t+1]);continue}
   const n=t>=1?t-1:2;
   if(!c[n]||/^(Jugador|Equipo|Totales?)$/i.test(c[n])||!(/jugador|estadisticasjug/i.test(row)||/^\d+$/.test(c[n-1])))continue;
   const a=c.slice(n);
   const id=row.match(/(?:jugador\/|[?&](?:jugador|j|jugadorId)=|Jugador\.aspx\?i=\d+&(?:amp;)?c=)(\d+)/i)?.[1];
   list.push(player(a[0],id?'PFEB'+id:'',a[1],a[2],shot(a[3]),shot(a[4]),shot(a[6]),a[7],a[8],a[9],a[10],a[12],a[11],a[13],a[16],a[17],a[18]));
  }
  if(list.length&&total!=null)groups.push({list,total,name:text(headings.filter(h=>h.index<block.index).at(-1)?.[1])});
 }
 check(groups.length===2,'El acta FEB aún no está completa o ha cambiado el formato.');
 const [h,a]=groups;
 const m=meta('FEB',year,game,date[3]+'-'+date[2]+'-'+date[1],date[4].padStart(5,'0'),fixture?.round||'',fixture?.home||h.name,fixture?.away||a.name,h.total,a.total);
 if(fixture)check(fixture.homeScore===m.homeScore&&fixture.awayScore===m.awayScore,'El resultado FEB no coincide con el calendario.');
 return finish(m,groups.map(t=>t.list));
}
async function rounds(ids,handler){
 const out=[],pending=ids.slice();let failures=0;
 async function worker(){
  while(pending.length){
   const id=pending.shift();
   try{out.push(...await handler(id))}catch(e){failures++;console.warn('Jornada no disponible',id,e.message)}
  }
 }
 await Promise.all([worker(),worker()]);
 check(!failures||failures<ids.length,'No se han podido consultar las jornadas oficiales.');
 return out;
}
async function fetchSeason(comp,year,full=false,saved=[]){
 check(validComp(comp)&&Number.isInteger(year)&&year>=2000&&year<=2099);
 if(europa.comps.includes(comp))return europa.calendar(comp,year,full,saved);
 if(comp==='ABA')return abaCalendar(await get(abaBase+'calendar/'+(year-2000)+'/1/'),year);
 if(comp==='FEB')return febCalendar(await get(FEB+'calendario/primerafeb/1/'+year),year);
 if(comp==='LBA'){
  const url=ITA+'api/championships/get-championships';
  const d=JSON.parse(await get(url+'?s='+year+'&cs_id=1&items=1000'));
  const season=d.competitions.find(c=>c.year===year&&c.championship_series_id===1&&c.championship_type_id===4);
  check(season&&Number.isInteger(season.id),'No se encontró la temporada de Serie A.');
  const calendar=url+'-calendar-by-id?id='+season.id;
  const current=JSON.parse(await get(calendar)),latest=italianCalendar(current,year);
  const day=+current.matches[0]?.day_serial;
  const ids=current.filters.days.map(t=>t.event_serial).filter(i=>Number.isInteger(i)&&i>0&&i!==day&&(full||i===day-1));
  return latest.concat(await rounds(ids,async n=>italianCalendar(JSON.parse(await get(calendar+'&d='+n)),year)));
 }
 const html=await get(GRE+'EsakeResults');
 const opts=html.match(/id="idchampionship"[^>]*>([\s\S]*?)<\/select>/)?.[1]||'';
 const champ=[...opts.matchAll(/<option value="([A-F0-9]{8})"[^>]*>([^<]*)<\/option>/gi)].find(o=>o[2].includes(year+'-'))?.[1];
 check(champ,'No se encontró la temporada de la GBL.');
 const url=GRE+'EsakeResults?idchampionship='+champ+'&idteam=&idseason=00000001&series=';
 const page=opts.includes('value="'+champ+'"  selected')&&html.includes('value="00000001"  selected')?html:await get(url+'01');
 const days=[...page.matchAll(/#series'\)\.val\('(\d\d)'\);ShowProgram/g)].map(t=>t[1]);
 const cur=page.match(/#series'\)\.val\('(\d\d)'\); \$j/)?.[1];
 const recent=greekCalendar(page,year);
 const ids=[...new Set(days)].filter(i=>i!==cur&&(full||+i===+cur-1));
 return recent.concat(await rounds(ids,async n=>greekCalendar(await get(url+n),year)));
}
async function fetchActa(comp,year,game,fixture,fresh=false){
 check(validComp(comp)&&Number.isInteger(year)&&year>=2000&&year<=2099&&Number.isSafeInteger(game)&&game>0&&game<=9999999999);
 if(comp==='BSL'&&fixture?.source==='TBLStat')return tblBox(await get('https://bsl.tblstat.net/game/'+game),fixture);
 if(europa.comps.includes(comp))return europa.box(comp,year,game,fixture,fresh);
 if(comp==='ABA'){
  const m=fixture||(await fetchSeason(comp,year)).find(g=>g.game===game);
  check(m,'Partido sin resultado final en el calendario ABA.');
  const endpoint=abaBase+'match/'+game+'/'+(year-2000)+'/1/';
  let html;
  try{html=await get(endpoint+'Boxscore')}catch{html=await get(endpoint+'Overview')}
  return abaBox(html,year,game,m);
 }
 if(comp==='LBA'){
  const b=italianBox(await get(ITA+'game/'+game),year,game);
  if(fixture){
   check(['homeCode','awayCode','date','homeScore','awayScore'].every(k=>b.Meta[k]===fixture[k]),'La ficha italiana no coincide con el calendario.');
   b.Meta.round=fixture.round;
  }
  return b;
 }
 if(comp==='GBL'){
  const html=await get(GRE+'EsakegameView?idgame='+toHex(game)+'&mode=3');
  const round=html.match(/<h5>(\d+)η/)?.[1];
  check(round||fixture,'Jornada griega no identificada.');
  if(!fixture){
   const selector=await get(GRE+'EsakeResults');
   const champ=[...selector.matchAll(/<option value="([A-F0-9]{8})"[^>]*>([^<]*)<\/option>/gi)].find(o=>o[2].includes(year+'-'))?.[1];
   check(champ,'Temporada griega no identificada.');
   const calendar=await get(GRE+'EsakeResults?idchampionship='+champ+'&idteam=&idseason=00000001&series='+pad(round));
   fixture=greekCalendar(calendar,year).find(g=>g.game===game);
  }
  return greekBox(html,year,game,fixture);
 }
 return febBox(await get(FEB+'partido/'+game),year,game,fixture);
}
const abaBase='https://www.aba-liga.com/';
function abaCalendar(html,year){
 const games=new Map(),season=year-2000;
 for(const panel of html.split('class="panel-heading"').slice(1)){
  const round=text(panel.match(/<h4[^>]*>([\s\S]*?)<\/h4>/i)?.[1]).replace(/[^a-z0-9 .-]+$/i,'').replace(/^ROUND /i,'Jornada ').trim();
  for(const row of rows(panel)){
   const link=row.match(/\/match\/(\d+)\/(\d+)\/1\//);
   const [,result,when]=cells(row);
   const score=result?.match(/^(\d+)\s*:\s*(\d+)$/);
   const date=when?.match(/(\d\d)\.(\d\d)\.(\d{4})(?:\s+(\d\d:\d\d))?/);
   if(!link||+link[2]!==season||!score||!date||+score[1]===+score[2])continue;
   const pair=cls=>text(row.match(new RegExp('<p class="'+cls+'">([\\s\\S]*?)</p>'))?.[1]).split(/\s+:\s+/);
   const [home,away]=pair('hidden-xs'),[hc,ac]=pair('visible-xs');
   if(!home||!away||!hc||!ac)continue;
   const game=+link[1];
   games.set(game,meta('ABA',year,game,date[3]+'-'+date[2]+'-'+date[1],date[4]||'',round,home,away,+score[1],+score[2],{homeCode:'ABA'+hc,awayCode:'ABA'+ac}));
  }
 }
 check(games.size,'Sin resultados finalizados en el calendario ABA.');
 return [...games.values()];
}
function abaBox(html,year,game,m){
 check(m?.id==='ABA'+year+'_'+game&&html.includes('/match/'+game+'/'+(year-2000)+'/1/'),'El partido no coincide con el calendario ABA.');
 check((year<=2025&&m.date<new Date().toISOString().slice(0,10)&&!m.walkover)||/game finished/i.test(html),'El acta ABA todavía no está cerrada.');
 const box=html.split('id="Boxscore"')[1]?.split('id="UnofficialBoxscore"')[0]||'';
 const tables=box.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi)||[];
 check(tables.length===3,'La ABA aún no ofrece el acta completa.');
 const totals=rows(tables[1]).map(cells).filter(r=>r.some(v=>/^\d{3}:\d{1,2}$/.test(v)));
 check(totals.length===2&&totals.every((r,i)=>r.includes(m[i?'away':'home'])&&+r[r.findIndex(v=>/^\d{3}:\d{1,2}$/.test(v))+1]===m[i?'awayScore':'homeScore']),'Marcador o equipos distintos del calendario ABA.');
 const seen=new Set();
 return finish(m,[tables[0],tables[2]].map(table=>{
  const list=[];
  for(const row of rows(table)){
   const a=row.match(/\/player\/(\d+)\/(\d+)\/1\/([^/'"<>]+)\//);
   if(!a)continue;
   const c=cells(row);
   check(+a[2]===year-2000&&!seen.has(a[1])&&/^\d{1,2}:\d\d$/.test(c[2]),'Jugador ABA inválido o repetido.');
   seen.add(a[1]);
   const slug=a[3].replace(/-/g,' ').replace(/(^| )\p{L}/gu,l=>l.toUpperCase());
   const surname=c[1].replace(/\s+\p{L}\.\s*\*?$/u,'');
   const norm=s=>s.toLowerCase().normalize('NFD').replace(/đ/g,'dj').replace(/[^a-z]/g,'');
   let name=slug;
   for(let i=slug.indexOf(' ');i>0;i=slug.indexOf(' ',i+1)){
    if(norm(slug.slice(i))===norm(surname)){name=slug.slice(0,i)+' '+surname;break}
   }
   check(c.length===29||c[2]==='00:00','Columnas ABA no reconocidas.');
   list.push(player(name,'PABA'+a[1],c[2],c[3],[c[5],c[6]],[c[8],c[9]],[c[11],c[12]],c[15],c[14],c[16],c[17],c[19],c[18],c[20],c[22],c[23],c[28]));
  }
  return list;
 }));
}

function tblBox(html,g){
 const stamp=g.date.split('-').reverse().join('.');
 const title=text(html.match(/<title>(.*?)<\/title>/)?.[1]);
 check(g.comp==='BSL'&&g.source==='TBLStat'&&html.includes('href="https://bsl.tblstat.net/game/'+g.game+'"')&&html.includes(stamp)&&title.startsWith(g.home+' '+g.homeScore+' - '+g.awayScore+' '+g.away+' |'),'La ficha turca no coincide con el calendario.');
 const tables=html.split('<table class="gd-gl">').slice(1);
 check(tables.length===2,'El archivo turco no incluye ambos equipos.');
 const sides=tables.map(t=>{
  const r=rows(t.split('</table>')[0]);
  check(cells(r[0]).slice(1).join(' ')==='Süre Sy Rib Ast TÇ TK VP SA 2Sy 3Sy','Han cambiado las columnas de la ficha turca.');
  return r.filter(v=>v.includes("go('player/")).map(v=>{
   const a=cells(v).map(x=>x==='~'?'':x),id=v.match(/player\/(\d+)\/(\d{4})/);
   check(a.length===11&&id&&id[2]===String(g.year).slice(-2)+String(g.year+1).slice(-2)&&a[1]&&(a[2]!==''||/^0{1,2}:00$/.test(a[1])),'Faltan minutos o puntos en la ficha turca.');
   return player(a[0],'PTBL'+id[1],a[1],a[2],shot(a[9]),shot(a[10]),shot(a[8]),null,null,a[3],a[4],a[6],a[5],null,null,null,a[7]);
  });
 });
 const rounded=sides.every(t=>t.every(p=>p.DNP||p.Minutes.endsWith(':00')));
 return finish(rounded?{...g,roundedMinutes:true}:g,sides);
}

module.exports={tblBox,greekGame,italianGame,europa,abaCalendar,abaBox,comps,validComp,fetchSeason,fetchActa,greekCalendar,greekBox,italianCalendar,italianBox,febCalendar,febBox};
