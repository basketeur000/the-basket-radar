// Caché de estadísticas públicas. Nunca se conecta a Firebase ni usa datos de la web privada.
const fs=require('node:fs/promises');
const {gzipSync,gunzipSync}=require('node:zlib');
const domestic=require('./actas-domesticas.cjs');
const filename=extra=>__dirname+'/../datos/actas-'+(extra?'europa':'oficiales')+'.json.gz';
const matches=(fixture,box)=>!!(fixture&&box?.Ended&&box.Meta?.id===fixture.id&&
 ['homeScore','awayScore'].every(key=>fixture[key]===box.Meta[key])&&
 // En LKL los códigos de club aparecen únicamente al abrir la ficha.
 (fixture.comp==='LKL'&&!fixture.homeCode?['home','away']:['homeCode','awayCode']).every(key=>fixture[key]===box.Meta[key])&&
 (fixture.roundDate||fixture.date===box.Meta.date));
async function read(extra=false){
 const file=filename(extra);
 try{return JSON.parse(gunzipSync(await fs.readFile(file),{maxOutputLength:64000000}))}
 catch(e){if(e.code==='ENOENT')return {};throw e}
}
async function save(cache,extra=false){
 const file=filename(extra);
 const stable=Object.fromEntries(Object.keys(cache).sort().map(id=>[id,cache[id]]));
 await fs.writeFile(file+'.tmp',gzipSync(JSON.stringify(stable),{level:9}));
 await fs.rename(file+'.tmp',file);
}
async function update(games,limit=9,extra=false){
 const cache=await read(extra),ids=new Set(games.map(g=>g.id));
 for(const k of Object.keys(cache))if(!ids.has(k))delete cache[k];
 // Un único lector por liga con pausa entre consultas. Se avanza aunque
 // una jornada tenga uno o varios partidos con actas incompletas.
 await Promise.all(domestic.comps.filter(c=>domestic.europa.comps.includes(c)===extra).map(async comp=>{
  const queue=games.filter(g=>g.comp===comp&&!matches(g,cache[g.id]));
  const offset=queue.length?Math.floor(Date.now()/43200000)*3%queue.length:0;
  const selection=[...new Set([...queue.slice(0,Math.ceil(limit/2)),...queue.slice(offset),...queue])].slice(0,limit);
  for(const g of selection){
   try{
    const box=await domestic.fetchActa(comp,g.year,g.game,g);
    if(!matches(g,box))throw Error('Resultado distinto del calendario');
    cache[g.id]=box;
   }catch(e){console.warn('::warning::'+g.id+' · '+e.message)}
   await new Promise(resolve=>setTimeout(resolve,700));
  }
 }));
 await save(cache,extra);console.log('Actas oficiales disponibles en caché',Object.keys(cache).length);
}
module.exports={read,save,matches,update};
if(require.main===module)update(require('../datos/ligas-oficiales.json').games).catch(e=>{console.error(e.message);process.exitCode=1});
