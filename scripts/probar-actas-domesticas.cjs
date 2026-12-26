// Fixtures sintéticos basados en la documentación de API-Basketball, sin llamadas ni datos reales.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const provider=require('./actas-domesticas.cjs');
const now=new Date('2026-12-26T20:00:00Z');
const countries={FEB:['ES','LEB - Oro'],LBA:['IT','Lega A'],GBL:['GR','A1']};
function fixture(comp,i){
  const [code,name]=countries[comp],leagueId=100+i,gameId=1000000+i;
  const league={id:leagueId,name,type:'League',country:{code},seasons:[{season:'2026-2027',coverage:{games:{statistics:{players:true}}}}]};
  const game={id:gameId,date:'2026-12-20T18:00:00+00:00',league:{id:leagueId,season:'2026-2027',round:12},status:{short:'FT'},teams:{home:{id:1,name:'Club A'},away:{id:2,name:'Club B'}},scores:{home:{total:80},away:{total:70}}};
  const players=[1,2].flatMap(t=>Array.from({length:5},(_,i)=>({game:{id:gameId},team:{id:t},player:{id:t*100+i,name:'Jugador '+t+'-'+i},type:'starters',minutes:'40:00',points:t===1?16:14,field_goals:{total:t===1?5:4,attempts:10},threepoint_goals:{total:2,attempts:4},freethrows_goals:{total:0,attempts:0},rebounds:{total:3},assists:2})));
  return {league,game,players};
}
const app=fs.readFileSync('app.js','utf8'),read=f=>fs.readFileSync(f+'.js','utf8');
const block=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
const {parse,commit}=new Function('readyFeatures','db','isAdmin','PLAYER_INFO',read('rendimiento')+block('function minToDecimal','const PLAYER_STAT_FIELD_KEYS')+block('const PLAYER_STAT_FIELDS','const TROPHIES_KEY')+read('estadisticas')+';return elImport')(new Set(),{},()=>true,{});
let db=new Map();const sdk={doc:(_, ...a)=>({path:a.join('/')}),runTransaction:async(_,f)=>{const copy=new Map(db);await f({get:({path})=>({exists:()=>db.has(path),data:()=>db.get(path)}),set:({path},v)=>copy.set(path,v),delete:({path})=>copy.delete(path)});db=copy;}};
(async()=>{
 process.env.BASKETBALL_API_KEY='fixture-only';
 assert.equal(provider.validComp('ACB'),false);
 for(const [i,comp] of provider.comps.entries()){
  const {league,game,players}=fixture(comp,i);
  const fake=async(url,opt)=>{assert.equal(opt.headers['x-apisports-key'],'fixture-only');const u=new URL(url);assert.equal(u.hostname,'v1.basketball.api-sports.io');let rows;if(u.pathname==='/leagues')rows=[league];else if(u.pathname==='/games')rows=[game];else if(u.pathname==='/games/statistics/players')rows=players;else throw Error('ruta no prevista');return {ok:true,json:async()=>({response:rows,results:rows.length,errors:[]})}};
  const games=await provider.fetchSeason(comp,2026,fake,now);assert.equal(games.length,1);assert.equal(games[0].hora,'19:00');
  const data=await provider.fetchActa(comp,2026,game.id,fake,now);const sides=parse(data,2026,game.id,comp);assert.equal(sides[0].score,80);assert.equal(sides[0].players[0].val,null);assert.equal(sides[0].players[0].t2c,5);
  const m={date:games[0].date,hora:games[0].hora,round:'Jornada 12',season:'2026-27',competition:comp==='FEB'?'Primera FEB':comp,homeTeam:'Club A',awayTeam:'Club B',homePlayers:sides[0].players,awayPlayers:sides[1].players,homeCode:'AS1',awayCode:'AS2',elSource:games[0].id};
  await commit(sdk,'game'+i,m);await assert.rejects(commit(sdk,'duplicate'+i,m));
  assert(db.has('jugadores_stats/Jugador 1-0/stats_temporadas/'+comp+'_2026-27_actas'));
  assert(db.has('resultados_historicos/el_imports/aliases/p_as_PAS100'));
  assert.throws(()=>provider.boxscore([game],players.slice(1),comp,2026,game.id,league.id,now));
  assert.throws(()=>provider.boxscore([{...game,status:{short:'Q4'}}],players,comp,2026,game.id,league.id,now));
  assert.throws(()=>provider.boxscore([game],players,comp,2026,game.id,9999,now));
  await commit(sdk,'game'+i,m,true);assert(!db.has('jugadores_stats/Jugador 1-0/stats_temporadas/'+comp+'_2026-27_actas'));
 }
 const {league}=fixture('FEB',8);league.seasons=[{season:'2025-2026',coverage:{games:{statistics:{players:false}}}}];
 await assert.rejects(provider.fetchSeason('FEB',2025,async()=>({ok:true,json:async()=>({response:[league],results:1,errors:[]})}),now),/no confirma/);
 delete process.env.BASKETBALL_API_KEY;
 await assert.rejects(provider.fetchSeason('FEB',2024,()=>{throw Error('No debe llamar sin clave')},now),/Configura/);
 console.log('OK: cinco competiciones compatibles; tres calendarios y actas nacionales simulados, fecha/hora, campos ausentes, cobertura, validación final, duplicados, borrado y separación de ligas.');
})().catch(e=>{console.error(e);process.exitCode=1});
