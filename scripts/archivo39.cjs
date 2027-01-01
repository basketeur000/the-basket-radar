// Temporada = año inicial. Solo calendarios y actas oficiales, sin acceso a Firebase.
const guard=(v,msg)=>{if(!v)throw Error(msg||'Formato de partido no reconocido.')};
const txt=v=>String(v??'').replace(/<[^>]*>/g,'').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n)).replace(/\s+/g,' ').trim();
const pad=n=>String(n).padStart(2,'0');
const time=s=>pad(Math.floor(s/60))+':'+pad(s%60);
const ilPhases={5:'Liga regular',11:'Segunda fase',16:'Cuartos',26:'Semifinales',17:'Final',18:'Final Four · Semifinales',19:'Tercer puesto',20:'Final',21:'Permanencia',27:'Permanencia',33:'Play-in'};
function gameRow(comp,year,game,date,round,home,away,homeScore,awayScore,homeCode,awayCode,extra={}){
 guard(Number.isSafeInteger(game)&&game>0&&date>=year+'-07-01'&&date<=(year+1)+(comp==='IL'&&year===2019?'-07-31':'-06-30')&&new Date(date).toISOString().slice(0,10)===date&&home&&away&&home!==away&&homeCode!==awayCode&&[homeScore,awayScore].every(v=>Number.isInteger(v)&&v>=0&&v<500)&& (homeScore!==awayScore||extra.twoLeg),'Revisa el calendario '+comp+year+'_'+game+' '+date);
 return {id:comp+year+'_'+game,comp,year,game,date,round,home,away,homeScore,awayScore,homeCode,awayCode,...extra};
}
function french(d,year){
 guard(d.status&&Array.isArray(d.data),'LNB no ha devuelto el calendario.');
 const games=[];
 for(const a of d.data.flatMap(x=>x.data)){
  if(!['PROA','PROA PIN','PROA PO'].includes(a.competition_abbrev)||a.match_status!=='COMPLETE')continue;
  const [h,v]=a.teams;
  guard(h&&v&&[h,v].every(t=>/^\d+$/.test(t.score_string)&&t.external_id)&&/^[\da-f-]{36}$/i.test(a.match_id));
  const twoLeg=h.score_string===v.score_string&&a.competition_abbrev==='PROA PO'&&/aller|retour/i.test(a.round_description);
  const phase=a.competition_abbrev==='PROA'?'Jornada '+a.round_number:a.competition_abbrev==='PROA PIN'?'Play-in':'Playoffs';
  games.push(gameRow('LNB',year,+a.external_id,a.match_date,phase+(phase.startsWith('Jornada')?'':' · '+(a.round_description||a.display_round||a.round_number)),txt(h.team_name),txt(v.team_name),+h.score_string,+v.score_string,'FR'+h.external_id,'FR'+v.external_id,{fixture:a.match_id,...(twoLeg?{twoLeg:true}:{})}));
 }
 guard(games.length&&new Set(games.map(g=>g.id)).size===games.length,'LNB sin resultados únicos.');
 return games;
}
function israeli(s,year,b){
 guard(ilPhases[b]&&s.includes('value="'+(year+1)+'" selected')&&s.includes('value="'+b+'" selected'),'Año o fase de Israel incorrectos.');
 const games=[];let round='';
 for(const [,r] of s.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
  const label=r.match(/class="round_break en"[^>]*>([^<]*)/);
  if(label)round=txt(label[1]).replace(/^Game (\d+)/,'Jornada $1');
  const score=r.match(/game-zone\.asp\?GameId=(\d+)&lang=en">\s*(\d+)\s*-\s*(\d+)/i);
  if(!score||(+score[2]===0&&+score[3]===0))continue;
  const [h,v]=[...r.matchAll(/team\.asp\?TeamId=(\d+)&lang=en"[\s\S]*?class="game_item mid deskOnly">([^<]+)/gi)];
  const day=r.match(/>(\d+)\/(\d+)\/(\d{4})</);
  guard(day&&h&&v,'Fila de Israel incompleta.');
  const date=day[3]+'-'+pad(day[2])+'-'+pad(day[1]);
  games.push(gameRow('IL',year,+score[1],date,ilPhases[b]+(round&&round!==ilPhases[b]?' · '+round:''),txt(h[2]),txt(v[2]),+score[2],+score[3],'IL'+h[1],'IL'+v[1]));
 }
 return games;
}
async function request(url,opts={}){
 const r=await fetch(url,{...opts,signal:AbortSignal.timeout(18000)});
 guard(r.ok,'El proveedor oficial respondió HTTP '+r.status);return r;
}
async function refresh(c,year){
 if(c==='LNB'){
  const {token}=await (await request('https://lnb.fr/api/token')).json();
  guard(token,'La LNB no ha iniciado la sesión pública.');
  const d=await (await request('https://api-prod.lnb.fr/match/v3/getCalendar',{method:'POST',headers:{'Content-Type':'application/json',language_code:'fr',device_type:'web',Origin:'https://lnb.fr',Referer:'https://lnb.fr/',Authorization:'Bearer '+token},body:JSON.stringify({year,competition_abbrev:'',division_external_id:1,team_external_id:0,round_number:0,phase_id:0,tournament_number:0,direction:'initial',limit:650})})).json();
  return french(d,year);
 }
 guard(c==='IL');
 const page=async board=>(await request('https://basket.co.il/results.asp?Board='+board+'&RoundNumber=0&TeamId=0&cYear='+(year+1)+'&lang=en')).text();
 const first=await page(0),games=israeli(first,year,5);
 const menu=first.split('name="Board"')[1]?.split('</select>')[0]||'';
 for(const b of Object.keys(ilPhases))if(b!=='5'&&menu.includes('value="'+b+'"')){
  const text=await page(b);if(text.includes('value="'+b+'" selected'))games.push(...israeli(text,year,b));
 }
 guard(games.length,'Israel sin partidos finalizados.');return games;
}
const names=['Points','FieldGoalsMade2','FieldGoalsAttempted2','FieldGoalsMade3','FieldGoalsAttempted3','FreeThrowsMade','FreeThrowsAttempted','OffensiveRebounds','DefensiveRebounds','TotalRebounds','Assistances','Steals','Turnovers','BlocksFavour','FoulsCommited','FoulsReceived','Valuation'];
const numbers=arr=>Object.fromEntries(names.map((k,i)=>{
 const n=arr[i];
 if(n==null||n===''||n==='-')return [k,null];
 guard(Number.isFinite(Number(n)),'Estadística no numérica.');
 return [k,Number(n)];
}));
const played=(s,pts)=>s>0||pts>0?time(s):'DNP';
function result(g,sides,flags={}){
 const Stats=sides.map((players,i)=>{
  const side=i?'away':'home',score=g[side+'Score'];
  guard(players.length>=5&&players.reduce((n,p)=>n+(p.Points||0),0)===score,'Los puntos individuales no cuadran con el resultado oficial.');
  return {Team:g[side],PlayersStats:players.map(p=>({...p,Team:g[side+'Code']})),Total:{Points:score}};
 });
 return {Meta:g,SeasonCode:g.comp+g.year,GameCode:g.game,Ended:true,Stats,...flags};
}
function euroBox(d,g){
 return result(g,[d.local,d.road].map((s,i)=>{
  guard(s?.total?.points===g[i?'awayScore':'homeScore'],'Marcador europeo distinto al del archivo.');
  return s.players.map(({player:p,stats:t})=>{
   guard(p.season.code===g.comp+g.year&&p.club.code===g[i?'awayCode':'homeCode'],'El acta no corresponde al partido.');
   return {Player:p.person.name,Player_ID:'P'+p.person.code,Minutes:played(Math.round(t.timePlayed),t.points),...numbers(names.map(n=>t[n[0].toLowerCase()+n.slice(1)]))};
  });
 }));
}
const frURL=g=>'https://embed-api.eui.connect.sportradar.com/v1/embed/12/fixture_detail?fixtureId='+encodeURIComponent(g.fixture);
const ilURL=g=>'https://basket.co.il/game-zone.asp?GameId='+g.game+'&lang=en';
function frenchBox(d,g){
 const f=d.data?.fixture;
 guard(f?.status==='CONFIRMED'&&f.fixtureId===g.fixture&&Number(f.externalId)===g.game,'La LNB no ha confirmado esta ficha.');
 let exact=false;
 const sides=['home','away'].map(side=>{
  const team=f.competitors.find(x=>x.isHome===(side==='home'));
  guard(Number(team?.score)===g[side+'Score'],'Resultado LNB distinto al archivo.');
  const rows=d.data.statistics.data.base[side].persons[0].rows;
  return rows.map(p=>{
   const t=p.statistics||{},m=/^PT(?:(\d+)M)?(?:(\d+)S)?$/.exec(t.minutes||'');
   guard(p.entityId===team.entityId&&(m||!p.participated),'Faltan datos de jugador en LNB.');
   if(m?.[2])exact=true;
   return {Player:p.personName,Player_ID:'PFR'+p.personId.replaceAll('-',''),Minutes:p.participated?time(60*Number(m[1]||0)+Number(m[2]||0)):'DNP',
    ...numbers([t.points,t.pointsTwoMade,t.pointsTwoAttempted,t.pointsThreeMade,t.pointsThreeAttempted,t.freeThrowsMade,t.freeThrowsAttempted,t.reboundsOffensive,t.reboundsDefensive,t.rebounds,t.assists,t.steals,t.turnovers,t.blocks,t.foulsTotal,t.foulsReceived,t.efficiency])};
  });
 });
 return result(g,sides,{roundedMinutes:!exact});
}
function israeliBox(s,g){
 guard(s.includes('GameId='+g.game+'#')||s.includes('GameId='+g.game+'&'),'El identificador israelí no coincide.');
 const tables=s.split('<table class="stats_tbl">').slice(1,3).map(v=>v.split('</table>')[0]);
 const sides=['home','away'].map(side=>{
  const table=tables.find(t=>t.includes('team.asp?TeamId='+g[side+'Code'].slice(2)+'&'));
  guard(table,'El equipo del acta de Israel no coincide.');
  const players=[];
  for(const [,r] of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
   const id=r.match(/player.asp\?PlayerId=(\d+)/);if(!id)continue;
   const c=[...r.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>txt(m[1]));
   guard(c.length>=22&&c[1]&&/^\d+$/.test(c[3]),'El acta israelí carece de minutos registrados. Se conserva solo el resultado.');
   const shots=i=>/^\d+\/\d+$/.test(c[i])?c[i].split('/'):[null,null];
   players.push({Player:c[1],Player_ID:'PIL'+id[1],Minutes:time(+c[3]*60),...numbers([c[4],...shots(5),...shots(7),...shots(9),c[12],c[11],c[13],c[18],c[16],c[17],c[19],c[14],c[15],c[21]])});
  }
  return players;
 });
 return result(g,sides,{roundedMinutes:true});
}
async function box(g){
 if(g.comp==='LNB')return frenchBox(await (await request(frURL(g))).json(),g);
 if(g.comp==='IL')return israeliBox(await (await request(ilURL(g))).text(),g);
 guard(['E','U'].includes(g.comp));
 const url='https://api-live.euroleague.net/v2/competitions/'+g.comp+'/seasons/'+g.comp+g.year+'/games/'+g.game+'/stats';
 const response=await request(url,{headers:{Accept:'application/json'}});
 const payload=await response.json().catch(async()=>await (await request(url+'?format=json',{headers:{Accept:'application/json'}})).json());
 return euroBox(payload,g);
}
module.exports={french,israeli,frenchBox,israeliBox,euroBox,refresh,box};
