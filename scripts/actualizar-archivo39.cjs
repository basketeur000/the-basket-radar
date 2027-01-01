// Se ejecuta en GitHub Actions. Nunca consulta Firebase ni publica estadísticas.
const fs=require('node:fs/promises');
const {seasonYear}=require('./actas-feed.cjs');
const {refresh}=require('./archivo39.cjs');
async function update(file='datos/historico-ligas.json',year=seasonYear(),fetchLeague=refresh){
 const previous=JSON.parse(await fs.readFile(file,'utf8')).games;
 const games=new Map(previous.map(g=>[g.id,g]));
 if(!previous.length||games.size!==previous.length)throw Error('Índice local de Francia e Israel no válido.');
 const leagues=['LNB','IL'];
 const sources=await Promise.allSettled(leagues.map(async c=>{
  const fresh=await fetchLeague(c,year);
  if(!fresh.length||new Set(fresh.map(g=>g.id)).size!==fresh.length||fresh.some(g=>g.year!==year||g.comp!==c||g.id!==c+year+'_'+g.game||g.date>new Date().toISOString().slice(0,10)))throw Error('Calendario no válido.');
  for(const g of fresh)games.set(g.id,g);
  console.log(c,year,fresh.length);
 }));
 sources.forEach((s,i)=>{if(s.status==='rejected')console.warn('::warning::'+leagues[i]+' conserva su índice anterior. '+s.reason.message)});
 if(sources.every(s=>s.status==='rejected'))return;
 const sorted=[...games.values()].sort((a,b)=>b.date.localeCompare(a.date)||b.game-a.game);
 await fs.writeFile(file+'.tmp',JSON.stringify({games:sorted}));
 await fs.rename(file+'.tmp',file);
}
if(require.main===module)update().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports=update;
