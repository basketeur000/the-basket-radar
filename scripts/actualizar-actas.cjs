const fs=require('node:fs/promises');
const {fetchSeason,seasonYear}=require('./actas-feed.cjs');
async function main(){
  const year=seasonYear();
  // Se conservan las dos últimas temporadas si ya estaban en el índice.
  // Los cursos anteriores se añadirán mediante un proceso histórico separado.
  const path='datos/actas-finalizadas.json';
  let previous={games:[]};
  try{previous=JSON.parse(await fs.readFile(path,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  if(!Array.isArray(previous.games))throw Error('Índice local inválido.');
  const settled=await Promise.allSettled(['E','U'].map(c=>fetchSeason(c,year)));
  const successful=settled.flatMap((r,i)=>r.status==='fulfilled'?[['E','U'][i]]:[]);
  settled.forEach((r,i)=>{if(r.status==='rejected')console.error(['E','U'][i]+': '+r.reason.message)});
  const games=previous.games.filter(g=>g.year>=year-1&&g.year<=year&&!(g.year===year&&successful.includes(g.comp)));
  for(const r of settled)if(r.status==='fulfilled')games.push(...r.value);
  games.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  if(!successful.length)throw Error('No se pudo actualizar ninguna competición. Se conserva el índice anterior.');
  const next=JSON.stringify({version:1,games},null,2)+'\n';
  await fs.mkdir('datos',{recursive:true});
  await fs.writeFile(path,next);
  console.log('Finalizados en índice: '+games.length);
  if(successful.length<2)console.warn('Actualización parcial: se conservaron los datos anteriores de la competición con error.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
