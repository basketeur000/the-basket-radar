const fs=require('node:fs/promises');
const {fetchSeason,seasonYear}=require('./actas-feed.cjs');
const domestic=require('./actas-domesticas.cjs');
const acb=require('./actas-acb.cjs');
async function main(){
  const year=seasonYear();
  // Se conservan las dos últimas temporadas si ya estaban en el índice.
  // Los cursos anteriores se añadirán mediante un proceso histórico separado.
  const path='datos/actas-finalizadas.json';
  let previous={games:[]};
  try{previous=JSON.parse(await fs.readFile(path,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  if(!Array.isArray(previous.games))throw Error('Índice local inválido.');
  const comps=['E','U','ACB'];
  const settled=await Promise.allSettled(comps.map(c=>c==='ACB'?acb.fetchCalendar(year):fetchSeason(c,year))); 
  const successful=settled.flatMap((r,i)=>r.status==='fulfilled'?[comps[i]]:[]);
  settled.forEach((r,i)=>{if(r.status==='rejected')console.error(comps[i]+': '+r.reason.message)});
  const games=previous.games.filter(g=>g.year>=year-1&&g.year<=year&&!(g.year===year&&successful.includes(g.comp)));
  for(const r of settled)if(r.status==='fulfilled')games.push(...r.value);
  games.sort((a,b)=>b.date.localeCompare(a.date)||String(b.hora||'').localeCompare(String(a.hora||''))||a.id.localeCompare(b.id));
  if(!successful.length)throw Error('No se pudo actualizar ninguna competición. Se conserva el índice anterior.');
  const next=JSON.stringify({version:1,games},null,2)+'\n';
  await fs.mkdir('datos',{recursive:true});
  await fs.writeFile(path,next);
  console.log('Finalizados en índice: '+games.length);
  if(successful.length<comps.length)console.warn('Actualización parcial: se conservaron los datos anteriores de la competición con error.');
}
async function updateLeagues(extra=false){
  const path=extra?'datos/ligas-europa.json':'datos/ligas-oficiales.json';
  const comps=domestic.comps.filter(c=>domestic.europa.comps.includes(c)===extra);
  const year=seasonYear(),index=JSON.parse(await fs.readFile(path,'utf8'));
  const all=new Map(index.games.filter(g=>g.year>=year-1).map(g=>[g.id,g]));
  const results=await Promise.allSettled(comps.map(async comp=>{
    const full=process.env.GITHUB_EVENT_NAME==='workflow_dispatch'||new Date().getUTCDay()===1||!index.games.some(g=>g.year===year&&g.comp===comp);
    const games=await domestic.fetchSeason(comp,year,full,index.games.filter(g=>g.comp===comp&&g.year===year));
    for(const g of games)all.set(g.id,g);
    console.log(comp, games.length,'resultados consultados');
  }));
  results.forEach((v,i)=>{if(v.status==='rejected')console.warn('::warning::'+comps[i]+' · '+v.reason.message)});
  const games=[...all.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  await fs.writeFile(path,JSON.stringify({games},null,1)+'\n');
  if(extra)await require('./reserva-actas.cjs').update(games,12,true);
}
Promise.allSettled([main(),updateLeagues(),updateLeagues(true)]).then(results=>{
 for(const r of results)if(r.status==='rejected')console.warn('::warning::'+r.reason.message);
 if(results.every(r=>r.status==='rejected'))throw Error('No se pudo comprobar ningún índice.');
}).catch(e=>{console.error(e.message);process.exitCode=1});
