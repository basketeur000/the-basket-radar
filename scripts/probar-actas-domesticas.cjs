// Desde la raíz, node scripts/probar-actas-domesticas.cjs [--live]
// Solo lectura. No usa credenciales ni escribe en la base de datos.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const dom=require('./actas-domesticas.cjs');
const games=[...require('../datos/ligas-oficiales.json').games,...require('../datos/ligas-europa.json').games];
const parse=new Function('minToDecimal','readyFeatures',fs.readFileSync(require.resolve('../estadisticas.js'),'utf8')+';return elImport.parse;')(s=>{const [m,x]=s.split(':').map(Number);return m+x/60},new Set());
async function main(){
 assert.equal(games.length,new Set(games.map(g=>g.id)).size);
 for(const g of games){
  assert(dom.validComp(g.comp)&&g.id===g.comp+g.year+'_'+g.game);
  assert(g.home&&g.away&&g.home!==g.away&&g.homeScore!==g.awayScore);
  assert(g.date>=g.year+'-07-01'&&g.date<=(g.year+1)+'-06-30');
  if(g.comp==='GBL')assert.equal(parseInt(g.officialId,16),g.game);
 }
 assert.throws(()=>dom.italianBox('<html></html>',2026,1));
 assert.throws(()=>dom.febBox('<form action="/competiciones/partido/1234">',2026,11));
 assert.throws(()=>dom.greekBox('',2026,1));
 for(const comp of dom.comps){
  const count=games.filter(g=>g.comp===comp).length;
  console.log(comp,count,'resultados');
  assert(count>0);
 }
 const reserve=require('./reserva-actas.cjs'),boxes={...await reserve.read(),...await reserve.read(true)};
 for(const [key,box] of Object.entries(boxes)){
   const fixture=games.find(g=>g.id===key);
   if(!reserve.matches(fixture,box))continue;
   if(dom.europa.comps.includes(fixture.comp)){
    assert.equal(box.GameCode,fixture.game);
    if(fixture.report)assert.equal(dom.europa.fixtureRef(fixture.comp,fixture.year,fixture.date,fixture.folder,fixture.qr).game,fixture.game);
   }
   parse(box,fixture.year,fixture.game,fixture.comp);
 }
 console.log(Object.keys(boxes).length,'actas guardadas');
 if(!process.argv.includes('--live'))return;
 const samples=[['FEB',2535725],['LBA',25454],['GBL',0x90B23209]];
 for(const comp of dom.europa.comps){const sample=games.find(g=>g.comp===comp&&g.year===2026);if(sample)samples.push([comp,sample.game])}
 const results=await Promise.allSettled(samples.map(async ([comp,game])=>{
  const fixture=games.find(g=>g.comp===comp&&g.game===game);
  const data=await dom.fetchActa(comp,2026,game,fixture);
  const sides=parse(data,2026,game,comp);
  assert.equal(sides[0].score,fixture.homeScore);
  assert.equal(sides[1].score,fixture.awayScore);
  if(comp==='FEB')assert.equal(data.Meta.date,'2026-09-26');
  console.log(comp,fixture.officialId||game, data.Meta.date, sides.map(t=>t.team+' '+t.score+' ('+t.players.length+')').join(' / '));
 }));
 for(const r of results)if(r.status==='rejected'){console.error(r.reason.message);process.exitCode=1}
}
main().catch(e=>{console.error(e);process.exitCode=1});
