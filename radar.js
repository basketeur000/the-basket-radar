/* Basket Radar: bandeja de propuestas. Importar NUNCA modifica el mercado.
   Solo el formulario normal del administrador publica un movimiento revisado. */
const RADAR_FORMAT = 'basket-radar-transfers-v1';
const RADAR_TYPES = ['Alta','Baja','Traspaso','Cesión','Retorno cesión','Renovación'];
const RADAR_STATUSES = ['confirmado','rumor'];
const RADAR_LIMIT = 5000;
const radarNode = id => document.getElementById(id);
let radarReviewContext = null;
let radarPage = 1;

function radarText(x, max=200) { return typeof x === 'string' ? x.trim().slice(0,max) : ''; }
function radarNorm(x) {
  return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function radarDate(x) {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const d = new Date(x+'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === x;
}
function radarUrl(x) {
  if (typeof x !== 'string' || x.length > 2048) return '';
  try {
    const u = new URL(x);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
  } catch (_) { return ''; }
}
function radarSafeName(x) { return !/[<>"`\\\u0000-\u001f]/.test(x) && !/&#|&[a-z]+;/i.test(x); }
function radarKey(p) {
  return [p.estado,radarNorm(p.jugador),radarNorm(p.tipo),radarNorm(p.origen),radarNorm(p.destino),p.fecha].join('|');
}
function radarParse(raw) {
  if (typeof raw !== 'string' || raw.length > 4000000) throw Error('Archivo demasiado grande (máximo 4 MB).');
  let file; try { file=JSON.parse(raw); } catch (_) { throw Error('El archivo no contiene JSON válido.'); }
  if (!file || file.formato !== RADAR_FORMAT || !Array.isArray(file.propuestas) || file.propuestas.length > 1000)
    throw Error('No es un archivo de propuestas de Basket Radar (máximo 1.000 filas). No importes una copia general de la base de datos aquí.');
  const valid=[], errors=[];
  file.propuestas.forEach((v,i)=>{
    try {
      if (!v || typeof v !== 'object') throw Error('fila inválida');
      const p={
        jugador:radarText(v.jugador,160), tipo:radarText(v.tipo,40), origen:radarText(v.origen,160),
        destino:radarText(v.destino,160), fecha:radarText(v.fecha,10), estado:radarText(v.estado,20).toLowerCase(),
        contrato:radarText(v.contrato,60), competicion:radarText(v.competicion,80),
        pais:radarText(v.pais,80), fuente:radarText(v.fuente,120), url:radarUrl(v.url),
        nota:radarText(v.nota,800), fechaEfectiva:radarDate(v.fechaEfectiva) ? v.fechaEfectiva : ''
      };
      if (!p.jugador || !RADAR_TYPES.includes(p.tipo) || !RADAR_STATUSES.includes(p.estado) || !radarDate(v.fecha) || !p.fuente || !p.url)
        throw Error('faltan datos válidos: jugador, tipo, estado, fecha, fuente y enlace HTTPS');
      if (![p.jugador,p.origen,p.destino,p.contrato,p.fuente].every(radarSafeName) || ![p.jugador,p.origen,p.destino].every(x=>!x||/^[\p{L}\p{M}\p{N} .,'’´&()/-]+$/u.test(x))) throw Error('caracteres no permitidos');
      if (p.tipo === 'Renovación') { if (!p.origen) p.origen=p.destino; if (!p.destino) p.destino=p.origen; }
      if (p.estado === 'confirmado') {
        if (p.tipo === 'Alta' && !p.destino || p.tipo === 'Baja' && !p.origen ||
            ['Traspaso','Cesión','Retorno cesión'].includes(p.tipo) && (!p.origen || !p.destino || radarNorm(p.origen)===radarNorm(p.destino)) ||
            p.tipo === 'Renovación' && !p.origen && !p.destino) throw Error('equipos incompletos o incoherentes');
      }
      // El contrato del mercado usa el año de vencimiento, no texto libre.
      if (p.contrato && !/^\d{4}(\+\d+)?$/.test(p.contrato)) { p.nota = (p.nota+' · Contrato indicado: '+p.contrato).slice(0,800); p.contrato=''; }
      p.key=radarKey(p); p.status='pendiente'; p.importado=new Date().toISOString();
      valid.push(p);
    } catch (e) { errors.push('Fila '+(i+1)+': '+e.message); }
  });
  return {valid, errors};
}
function radarMerge(existing,valid) {
  const keys=new Set(existing.map(p=>p.key)), added=[];
  for(const p of valid) if(!keys.has(p.key)){ keys.add(p.key); added.push(p); }
  if(existing.length+added.length>RADAR_LIMIT) throw Error('La bandeja ha alcanzado su límite. Exporta una copia de revisión antes de ampliar el límite.');
  return {items:existing.concat(added), added:added.length, duplicated:valid.length-added.length};
}
if (typeof module !== 'undefined') module.exports={radarParse,radarMerge,radarKey,radarDate,radarNorm,radarUrl};

function radarOwner() {
  return typeof isAdmin==='function' && isAdmin() && typeof currentAuthUser!=='undefined' && currentAuthUser && currentAuthUser.uid ? currentAuthUser.uid : '';
}
function radarStorageKey(owner=radarOwner()) { return owner ? 'basket_radar_review_v1_'+owner : ''; }
function radarRead(owner=radarOwner()) {
  if(!owner) return [];
  const raw=localStorage.getItem(radarStorageKey(owner));
  if(!raw) return [];
  const items=JSON.parse(raw);
  if(!Array.isArray(items)) throw Error('La bandeja local no es válida; no se ha sobrescrito.');
  return items;
}
function radarWrite(items,owner=radarOwner()) {
  if(!owner) throw Error('Inicia sesión con tu cuenta de administrador.');
  localStorage.setItem(radarStorageKey(owner),JSON.stringify(items));
}
function radarMessage(msg) { const el=radarNode('radar-message'); if(el) el.textContent=msg; }
function radarImportText(raw) {
  if(!radarOwner()) return;
  try {
    const parsed=radarParse(raw), result=radarMerge(radarRead(),parsed.valid);
    radarWrite(result.items); radarPage=1; radarRender();
    radarMessage(result.added+' nuevas propuestas · '+result.duplicated+' ya conocidas · '+parsed.errors.length+' filas rechazadas. '+parsed.errors.slice(0,8).join(' | '));
    if(parsed.valid.length) radarNode('radar-json').value='';
  } catch(e) { radarMessage(e.message); }
}
async function radarImportFile(input) {
  if(!radarOwner()||!input.files[0]) return;
  const file=input.files[0];
  try { if(file.size>4000000) throw Error('Archivo demasiado grande.'); radarImportText(await file.text()); }
  catch(e) { radarMessage(e.message); }
  finally { input.value=''; }
}
function radarTeam(v) {
  if(!v || v==='—' || isNonTeam(v)) return '';
  const n=normalizeTeamFieldValue(v,false);
  const hits=getAllTeams().filter(t=>radarNorm(t)===radarNorm(n));
  return hits.length===1 ? hits[0] : n;
}
function radarPlayer(v) {
  const hits=getAllPlayerNamesGlobal().filter(n=>radarNorm(n)===radarNorm(v));
  return hits.length===1 ? hits[0] : v;
}
function radarExisting(p,strict=false,index=null) {
  const jr=radarNorm(p.jugador), o=radarNorm(radarTeam(p.origen)), d=radarNorm(radarTeam(p.destino));
  const arr=index ? (index.get(p.estado+'|'+jr)||[]) : (p.estado==='rumor'?rumors:movements);
  return arr.find(m=>{
    if(m.radarId===p.key) return true;
    if(radarNorm(m.jugador)!==jr) return false;
    const mo=radarNorm(radarTeam(m.origen)), md=radarNorm(radarTeam(m.destino));
    if(p.estado==='rumor') return !!d && md===d;
    const types=m.tipo===p.tipo || ['Alta','Traspaso'].includes(m.tipo)&&['Alta','Traspaso'].includes(p.tipo);
    if(!types || mo!==o || md!==d || !radarDate(m.fecha)) return false;
    return strict ? m.fecha===p.fecha : Math.abs(Date.parse(m.fecha)-Date.parse(p.fecha))<=7*86400000;
  });
}
function radarEl(tag,text,cls) {
  const el=document.createElement(tag); if(text!=null) el.textContent=text; if(cls) el.className=cls; return el;
}
function radarSourceLink(p) {
  const url=radarUrl(p.url);
  const link=radarEl(url?'a':'span',p.fuente||'Fuente no indicada','radar-source');
  if(url){link.href=url;link.target='_blank';link.rel='noopener noreferrer';}
  return link;
}
function radarButton(text,action,cls='btn-secondary') {
  const b=radarEl('button',text,cls);b.type='button';b.addEventListener('click',action);return b;
}
function radarSetStatus(key,status,owner=radarOwner()) {
  if(!owner || radarOwner()!==owner) return;
  const items=radarRead(owner), p=items.find(r=>r.key===key);
  if(!p) return;
  p.status=status; p.revisado=new Date().toISOString(); radarWrite(items,owner); radarRender();
}
function radarRender() {
  const section=radarNode('admin-sec-radar'), list=radarNode('radar-list');
  if(!section||!list) return;
  list.replaceChildren();
  if(!radarOwner()) { section.hidden=true; radarReviewContext=null; return; }
  section.hidden=false;
  try {
    const items=radarRead();
    const counts={pendiente:0,aprobado:0,descartado:0,duplicado:0,pendiente_sync:0};
    items.forEach(p=>{if(p.status in counts) counts[p.status]++;});
    radarNode('radar-count').textContent=counts.pendiente+' pendientes';
    radarNode('radar-stats').textContent=counts.pendiente+' pendientes · '+counts.aprobado+' publicados · '+counts.pendiente_sync+' por sincronizar · '+(counts.descartado+counts.duplicado)+' archivados';
    const f=radarNode('radar-filter').value, q=radarNorm(radarNode('radar-search').value);
    const index=new Map();
    for (const [status,records] of [['confirmado',movements],['rumor',rumors]]) for (const m of records) { const k=status+'|'+radarNorm(m.jugador); if(!index.has(k)) index.set(k,[]); index.get(k).push(m); }
    const rows=items.filter(p=>(f==='todo'||p.status===f)&&(!q||radarNorm([p.jugador,p.origen,p.destino,p.competicion,p.pais].join(' ')).includes(q))).sort((a,b)=>b.fecha.localeCompare(a.fecha));
    if(!rows.length) list.append(radarEl('p','No hay propuestas en esta vista. Carga el archivo diario para empezar.','radar-muted'));
    rows.slice(0,radarPage*40).forEach(p=>{
      const card=radarEl('article',null,'radar-card'), top=radarEl('div',null,'radar-card-top');
      const tag=radarEl('span',p.estado==='confirmado'?'OFICIAL SEGÚN FUENTE':'RUMOR','radar-tag '+(p.estado==='rumor'?'rumor':'official'));
      top.append(tag,radarEl('span',p.fecha+' · '+p.tipo,'radar-muted'));card.append(top);
      card.append(radarEl('h3',p.jugador),radarEl('div',(p.origen||'Sin origen indicado')+' → '+(p.destino||'Sin destino indicado'),'radar-route'));
      card.append(radarEl('div',[p.competicion,p.pais,p.contrato?'Contrato: '+p.contrato:'',p.fechaEfectiva?'Fecha efectiva: '+p.fechaEfectiva:''].filter(Boolean).join(' · '),'radar-muted'));
      if(p.nota) card.append(radarEl('p',p.nota,'radar-note'));
      const src=radarEl('div',null,'radar-links');src.append(radarSourceLink(p));card.append(src);
      if(p.status==='pendiente'){
        const dup=radarExisting(p,false,index);
        if(dup) card.append(radarEl('div','⚠ Posible duplicado en la base: '+dup.jugador+' · '+(dup.fecha||'sin fecha')+' · '+(dup.tipo||'rumor')+'. Revisa antes de guardar.','radar-warning'));
        const actions=radarEl('div',null,'radar-actions');
        actions.append(radarButton('Revisar y editar',()=>radarOpenReview(p.key),'pp-career-save'),radarButton('Descartar',()=>{if(confirm('¿Descartar esta propuesta? No cambiará la web.'))radarSetStatus(p.key,'descartado');}));
        if(dup) actions.append(radarButton('Ya registrado',()=>radarSetStatus(p.key,'duplicado')));
        card.append(actions);
      } else if(p.status==='pendiente_sync'){
        card.append(radarEl('p','Guardado local; falta confirmación de Firebase.','radar-warning'),radarButton('Reintentar sincronización',()=>radarRetry(p.key)));
      } else {
        card.append(radarEl('p',p.status==='aprobado'?'Publicado':p.status==='duplicado'?'Archivado: ya registrado':'Descartado','radar-muted'));
        if(p.status!=='aprobado')card.append(radarButton('Volver a pendientes',()=>radarSetStatus(p.key,'pendiente')));
      }
      list.append(card);
    });
    if(rows.length>radarPage*40)list.append(radarButton('Mostrar más ('+(rows.length-radarPage*40)+')',()=>{radarPage++;radarRender();}));
  } catch(e) { radarMessage('Error en bandeja: '+e.message); }
}
function radarResetReview(kind) {
  if(radarReviewContext && radarReviewContext.kind===kind) radarReviewContext=null;
  const box=radarNode('radar-context-'+kind);if(box){box.hidden=true;box.replaceChildren();}
}
function radarCanPublish() {
  if(!radarOwner()) { radarMessage('Inicia sesión como administrador.'); return false; }
  if(!isFirebaseInitialized || !allShardsSeen()) { radarMessage('Espera a que se cargue toda la base de datos de Firebase antes de publicar.');return false; }
  return true;
}
function radarOpenReview(key) {
  if(!radarCanPublish()) return;
  let p;try {p=radarRead().find(x=>x.key===key&&x.status==='pendiente');}catch(e){radarMessage(e.message);return;}
  if(!p) return;
  const kind=p.estado==='rumor'?'r':'m';
  if(kind==='m'){
    clearMForm();mEl('m-jugador').value=radarPlayer(p.jugador);mSetTipo(p.tipo);
    mEl('m-origen').value=radarTeam(p.origen); mEl('m-destino').value=radarTeam(p.destino);
    mEl('m-origen').dataset.auto='';mEl('m-destino').dataset.auto='';
    mEl('m-fecha').value=p.fecha;mEl('m-contrato').value=p.contrato;mEl('m-salario').value='';
    openModal('modal-m');mEl('modal-m-title').textContent='Revisar propuesta oficial';mEl('btn-save-m').textContent='Aprobar y publicar';
    mEl('btn-save-m-another').style.display='none';
  } else {
    clearRForm();mEl('r-jugador').value=radarPlayer(p.jugador);mEl('r-origen').value=radarTeam(p.origen);mEl('r-destino').value=radarTeam(p.destino);
    mEl('r-desc').value=p.nota ? p.nota.replace(/[<>]/g,c=>c==='<'?'‹':'›') : 'Información de '+p.fuente+' pendiente de confirmación oficial.';
    mEl('r-fuente').value=p.fuente;mEl('r-url').value=p.url;mEl('r-fecha').value=p.fecha;mEl('r-fiab').value='Media';
    openModal('modal-r');rRefreshPreview();mEl('modal-r-title').textContent='Revisar propuesta de rumor';mEl('btn-save-r').textContent='Aprobar como rumor';mEl('btn-save-r-another').style.display='none';
  }
  radarReviewContext={kind,p,owner:radarOwner()};
  const ctx=radarNode('radar-context-'+kind);ctx.replaceChildren(radarEl('b','Propuesta pendiente de tu aprobación'),radarEl('p',(p.nota||'Comprueba jugador, equipos, fecha y contrato.')+' · '+p.fuente),radarSourceLink(p));ctx.hidden=false;
  snapshotModalInputs('modal-'+kind);
}
function radarCapture(kind,mergeExisting=false) {
  if(!radarReviewContext || radarReviewContext.kind!==kind) return null;
  const c=radarReviewContext;
  if(!radarCanPublish() || c.owner!==radarOwner()) { alert('Necesitas una sesión de administrador sincronizada.');return false; }
  try {
    if(!radarRead().some(x=>x.key===c.p.key&&x.status==='pendiente')){alert('Esta propuesta ya no está pendiente.');return false;}
    const get=id=>mEl(kind+'-'+id).value;
    const reviewed={...c.p,jugador:get('jugador'),origen:get('origen'),destino:get('destino'),fecha:get('fecha'),tipo:kind==='m'?get('tipo'):c.p.tipo};
    if(kind==='r' && !mergeExisting && radarExisting(reviewed,true)) { alert('Ya hay un rumor de este jugador con el mismo destino. Usa «Sumar esta fuente» o marca la propuesta como ya registrada.');return false; }
    if(kind==='m' && radarExisting(reviewed,true)) { alert('Ya existe este movimiento oficial. Cierra el formulario y archívalo como ya registrado.');return false; }
    if(![reviewed.jugador,reviewed.origen,reviewed.destino].every(radarSafeName)){alert('Revisa los caracteres de jugador y equipos.');return false;}
  } catch(e){alert(e.message);return false;}
  return c;
}
function radarAttach(record,c) {
  if(!c) return;
  record.radarId=c.p.key; record.radarFuente=c.p.fuente;record.radarUrl=c.p.url; if(c.p.fechaEfectiva) record.radarFechaEfectiva=c.p.fechaEfectiva;
}
function radarFinish(c,promise) {
  if(!c)return;
  try{radarSetStatus(c.p.key,'pendiente_sync',c.owner);}catch(e){radarMessage(e.message);}
  Promise.resolve(promise).then(ok=>{
    if(!ok||radarOwner()!==c.owner)return;
    try{radarSetStatus(c.p.key,'aprobado',c.owner);}catch(e){radarMessage(e.message);}
  }).catch(()=>radarMessage('No se pudo confirmar la subida. Reintenta la sincronización.'));
}
async function radarRetry(key) {
  if(!radarCanPublish())return;
  const p=radarRead().find(x=>x.key===key&&x.status==='pendiente_sync');
  if(!p)return;
  if(![...movements,...rumors].some(m=>m.radarId===key)){
    if(confirm('No se encontró el registro local. ¿Volver a pendientes para comprobarlo de nuevo?'))radarSetStatus(key,'pendiente');
    return;
  }
  radarFinish({p,owner:radarOwner()},saveData());
}
function radarPublicSource(m) {
  const url=radarUrl(m.radarUrl);
  return url ? ' <a href="'+mEsc(url)+'" target="_blank" rel="noopener noreferrer" title="'+mEsc(m.radarFuente||'Fuente')+'" class="radar-published-link">↗ Fuente</a>' : '';
}
