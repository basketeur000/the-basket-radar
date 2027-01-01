// Basket Radar 38 · Historial privado de mercado. Solo se carga en Admin.
window.br38=(()=>{
  'use strict';
  const $=id=>document.getElementById('b38-'+id);
  const fields=Object.keys(SHARD_LABELS);
  const groups={
    all:fields,teams:['shard_rosters','shard_team_media'],rosters:['shard_rosters'],
    media:['shard_team_media'],profiles:['shard_players'],career:fields.filter(k=>k.startsWith('shard_career_')),
    core:['shard_core'],salary:[]
  };
  const enc=new TextEncoder(),dec=new TextDecoder();
  const fail=m=>{throw new Error(m)};
  function admin(){
    if(!isAdmin()||!currentAuthUser?.uid)fail('Se requiere una sesión de administrador.');
    return firebaseConfig.projectId+'_'+currentAuthUser.uid;
  }
  function check(who){if(admin()!==who)fail('La sesión ha cambiado.');}
  const when=ts=>new Date(ts).toLocaleString('es-ES');
  const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
  const count=o=>Object.keys(o||{}).length;
  function metrics(x){
    const s=x?.src||{},m=s.shard_core,r=s.shard_rosters?.ROSTERS,t=s.shard_team_media,p=s.shard_players;
    const c=Object.values(s).reduce((n,v)=>n+count(v?.PLAYER_CAREER_PART),0);
    return [count(r),Object.values(r||{}).reduce((n,v)=>n+v.length,0),count(t?.TEAM_LOGOS),
      count(t?.TEAM_INFO),count(p?.PLAYER_INFO),c,m?.movements?.length||0,m?.rumors?.length||0,
      count(x.vault?.mov)+count(x.vault?.ros)+Object.values(x.vault?.car||{}).reduce((n,v)=>n+count(v),0)];
  }
  const labels=['Plantillas','Fichas en plantilla','Escudos','Clubes con información','Perfiles','Trayectorias','Movimientos','Rumores','Registros salariales'];
  function status(msg,bad=false){
    const el=$('state');if(!el)return;
    el.textContent=msg;el.style.color=bad?'var(--c-red)':'';
  }
  function warn(e){
    const text='Copias · '+(e.message||'Error de almacenamiento');
    status(text,true);if(isAdmin())showToast(text,null,9000);
  }
  function validate(x,allowPartial=false){
    if(x?.format!=='BasketRadar38'||x.project!==firebaseConfig.projectId||!Number.isSafeInteger(x.at)||!x.src)fail('El formato o el proyecto de la copia no coincide.');
    const dict=v=>v&&typeof v==='object'&&!Array.isArray(v);
    if(!dict(x.src)||Object.keys(x.src).some(k=>!fields.includes(k)))fail('Documentos no reconocidos.');
    checkPublicFields(x.src);
    if(x.vault!==null&&(!dict(x.vault)||!['car','mov','ros'].every(k=>dict(x.vault[k]))))fail('Salarios privados con formato incorrecto.');
    if(allowPartial)return;
    const s=x.src,m=s.shard_core,r=s.shard_rosters?.ROSTERS;
    if(!fields.every(k=>dict(s[k]))||!dict(r)||!dict(s.shard_players.PLAYER_INFO)||
       !['TEAM_INFO','TEAM_LOGOS','TEAM_COMP_HISTORY','TEAM_LOGO_HISTORY'].every(k=>dict(s.shard_team_media[k]))||
       !Array.isArray(m.movements)||!Array.isArray(m.rumors)||!dict(m.TEAM_COMPETITIONS)||
       !Object.values(r).every(a=>Array.isArray(a)&&a.every(p=>typeof p?.n==='string'))||
       !groups.career.every((k,i)=>s[k].careerShard===i&&dict(s[k].PLAYER_CAREER_PART)&&Object.values(s[k].PLAYER_CAREER_PART).every(Array.isArray)))
      fail('Esta copia tiene bloques incompletos.');
  }
  function pack(src,vault,why){
    return {format:'BasketRadar38',project:firebaseConfig.projectId,at:Date.now(),why,src,vault:vault??null};
  }
  // Una base por administrador. El índice y el contenido cambian en la misma transacción.
  const stores=new Map();
  function open(who){
    if(!stores.has(who))stores.set(who,new Promise((resolve,reject)=>{
      const req=indexedDB.open('basket_radar_guard38_'+who,1);
      req.onupgradeneeded=()=>{for(const n of ['meta','copies','settings'])req.result.createObjectStore(n)};
      req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
    }));
    return stores.get(who);
  }
  async function io(who,store,id,value){
    const storeDb=await open(who),writing=value!==undefined;
    return new Promise((resolve,reject)=>{
      const tx=storeDb.transaction(store,writing?'readwrite':'readonly');
      const obj=tx.objectStore(store);
      const q=writing?obj.put(value,id):id===null?obj.getAll():obj.get(id);
      tx.oncomplete=()=>resolve(q.result);tx.onabort=()=>reject(tx.error||Error('No queda espacio para copias.'));
    });
  }
  async function keyFor(who){
    const k=await io(who,'settings','device');
    if(k)return k;
    const fresh=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    const storage=await open(who);
    // Dos pestañas recién abiertas deben compartir la primera clave.
    return new Promise((resolve,reject)=>{
      const tx=storage.transaction('settings','readwrite'),st=tx.objectStore('settings'),q=st.get('device');
      q.onsuccess=()=>{if(!q.result)st.put(fresh,'device')};
      tx.oncomplete=()=>resolve(q.result||fresh);tx.onabort=()=>reject(tx.error);
    });
  }
  async function insert(who,m,data){
    const storage=await open(who);
    return new Promise((resolve,reject)=>{
      const tx=storage.transaction(['meta','copies'],'readwrite'),a=tx.objectStore('meta'),b=tx.objectStore('copies');
      a.put(m,m.id);b.put(data,m.id);
      const req=a.getAll();
      req.onsuccess=()=>{
        // 20 últimas versiones y un punto por día en los últimos 30 días.
        const days=new Set();
        req.result.sort((x,y)=>y.at-x.at).forEach((v,i)=>{
          const day=Math.floor(v.at/86400000);
          const keep=v.id===m.id||i<20||(!days.has(day)&&Date.now()-v.at<30*86400000);
          days.add(day);if(!keep){a.delete(v.id);b.delete(v.id)}
        });
      };
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('No se pudo conservar la copia previa.'));
    });
  }
  async function derive(password,salt){
    const base=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt,hash:'SHA-256',iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function compress(x){
    const stream=new Blob([JSON.stringify(x)]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  async function unpack(data){
    const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const parts=[];let total=0;
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      total+=value.length;
      if(total>24*1024*1024){await reader.cancel();fail('Copia demasiado grande.')}
      parts.push(value);
    }
    const x=JSON.parse(await new Blob(parts).text(),(k,v)=>{
      if(['__proto__','prototype','constructor'].includes(k))fail('Campo no admitido.');
      return v;
    });
    validate(x,true);return x;
  }
  async function seal(data,key,salt){
    const iv=bytes(12);
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,data);
    return new Blob(['BR38',salt,iv,cipher],{type:'application/octet-stream'});
  }
  async function unlock(blob,key,password){
    if(!blob||blob.size>16*1024*1024||blob.size<49)fail('Archivo incompleto o demasiado grande.');
    const raw=new Uint8Array(await blob.arrayBuffer());
    if(dec.decode(raw.slice(0,4))!=='BR38')fail('Selecciona un archivo .br38.');
    key=key||await derive(password,raw.slice(4,20));
    let compressed;
    try{compressed=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(20,32)},key,raw.slice(32))}
    catch{fail('Contraseña incorrecta o copia dañada. No se ha modificado Firebase.')}
    return unpack(compressed);
  }
  const filename=x=>'BasketRadar-'+new Date(x.at).toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomUUID().slice(0,8)+'.br38';
  async function mirror(who,cfg,x,data){
    if(await cfg.handle.queryPermission({mode:'readwrite'})!=='granted')fail('Vuelve a autorizar la carpeta externa. La copia local sigue disponible.');
    const file=await cfg.handle.getFileHandle(filename(x),{create:true});
    const sealed=await seal(data,cfg.key,cfg.salt);
    const stream=await file.createWritable();
    try{await stream.write(sealed);await stream.close()}catch(e){try{await stream.abort()}catch{}throw e}
    const reread=await unlock(await file.getFile(),cfg.key);
    if(!radar37.same(reread,x))fail('Ha fallado la verificación de la carpeta.');
    await io(who,'settings','externalAt',Date.now());
  }
  async function list(){
    const who=admin(),items=await io(who,'meta',null),folder=await io(who,'settings','folder'),last=await io(who,'settings','externalAt');
    check(who);const sel=$('list'),old=sel.value;sel.replaceChildren();
    for(const m of items.sort((a,b)=>b.at-a.at)){
      sel.add(new Option(when(m.at)+' · '+m.why+' · '+m.n[0]+' plantillas · '+m.n[5]+' trayectorias',m.id));
    }
    if(items.some(m=>m.id===old))sel.value=old;
    $('recent').textContent=items.length?items.length+' versiones en este navegador · Última del '+when(items[0].at):'Todavía no hay versiones en este navegador.';
    $('folder-state').textContent=folder?'Carpeta · '+folder.handle.name+(last?' · Última verificación '+when(last):' · Sin verificar'):'Sin carpeta conectada. Borrar los datos del navegador elimina las versiones locales.';
    $('disconnect').hidden=!folder;$('reconnect').hidden=!folder;
    $('folder').hidden=!window.showDirectoryPicker;
  }
  let chain=Promise.resolve();
  function save(x,{force=false,partial=false}={}){
    const who=admin();
    const work=async()=>{
      check(who);validate(x,partial);
      const key=await keyFor(who);
      const prev=(await io(who,'meta',null)).sort((a,b)=>b.at-a.at)[0];
      if(prev&&!force){
        try{
          const y=await unlock(await io(who,'copies',prev.id),key);
          if(radar37.same(x.src,y.src)&&radar37.same(x.vault,y.vault)){await list();return}
        }catch{/* generar una nueva versión si falló la anterior */}
      }
      const data=await compress(x),id=crypto.randomUUID();
      check(who);
      await insert(who,{at:x.at,why:x.why,id,n:metrics(x)},await seal(data,key,bytes(16)));
      const written=await unlock(await io(who,'copies',id),key);
      if(!radar37.same(written,x))fail('La copia local no coincide con los datos originales.');
      check(who);
      const cfg=await io(who,'settings','folder');
      if(cfg){
        try{await mirror(who,cfg,x,data);status('Copias verificadas en el navegador y en la carpeta.')}
        catch(e){warn(e);await list();return}
      }else status('Copia local verificada. Conecta una carpeta para conservarla fuera del navegador.');
      await list();
    };
    return chain=chain.then(work,work);
  }
  function current(why){
    if(!radar37.allowed()||_dirtyShards.size||_pendingSaves)fail('Espera al guardado y a la sincronización. Si faltan datos, utiliza una copia anterior.');
    return pack(radar37.snapshot(),structuredClone(_salaryVault),why);
  }
  let timer;
  function schedule(){
    clearTimeout(timer);
    timer=setTimeout(async()=>{
      if(!isAdmin())return;
      try{
        await list();
        if(radar37.allowed()&&!_dirtyShards.size&&!_pendingSaves)await save(current('Sincronización'));
      }catch(e){warn(e)}
    },1600);
  }
  function password(repeat){
    const p=$('pass').value,p2=$('pass2').value;
    $('pass').value=$('pass2').value='';
    if(!p||repeat&&p.length<12)fail('Usa una contraseña de al menos 12 caracteres.');
    if(repeat&&p!==p2)fail('Las contraseñas no coinciden.');
    return p;
  }
  async function folder(){
    const who=admin(),pass=password(true);
    const handle=await showDirectoryPicker({mode:'readwrite',id:'basket-radar-backup'});
    const salt=bytes(16),key=await derive(pass,salt);
    check(who);
    const x=current('Carpeta conectada'),cfg={key,salt,handle};
    await mirror(who,cfg,x,await compress(x));
    await io(who,'settings','folder',cfg);
    await list();status('Carpeta conectada. Primera copia verificada.');
    navigator.storage?.persist?.().catch(()=>{});
  }
  async function readLocal(){
    const who=admin(),id=$('list').value;
    if(!id)fail('Selecciona una versión.');
    const x=await unlock(await io(who,'copies',id),await keyFor(who));
    check(who);return x;
  }
  async function download(){
    const p=password(true),x=await readLocal(),salt=bytes(16),key=await derive(p,salt);
    const f=await seal(await compress(x),key,salt);
    if(!radar37.same(await unlock(f,key),x))fail('Fallo al comprobar la descarga.');
    const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=filename(x);
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);status('Descarga preparada. Conserva la contraseña en otro lugar.');
  }
  let review=null,restoring=false;
  async function refsFor(names){
    const sdk=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    const refs=names.map(n=>n==='vault'?sdk.doc(db,VAULT_COLLECTION,VAULT_DOC):sdk.doc(db,'mercado',n));
    return {refs,sdk};
  }
  async function read(tx,refs,names){
    const snaps=await Promise.all(refs.map(r=>tx.get(r)));
    return Object.fromEntries(snaps.map((s,i)=>[names[i],s.exists()?s.data():null]));
  }
  const all=[...fields,'vault'];
  const flat=x=>({...x.src,vault:x.vault});
  function fromFlat(v,reason){
    const src=Object.fromEntries(fields.filter(k=>v[k]!=null).map(k=>[k,v[k]]));
    return pack(src,v.vault,reason);
  }
  function clean(){
    admin();
    if(_dirtyShards.size||_pendingSaves||restoring||_saveDataDebounceTimer)fail('Hay cambios pendientes. Revisa el guardado antes de restaurar.');
    radarRequireFirestore();
  }
  function close(){
    review=null;$('review').hidden=true;$('diff').replaceChildren();$('confirm').value='';
  }
  async function preview(external){
    clean();close();
    const who=admin(),group=$('group').value;
    const x=external?await unlock(external,null,password(false)):await readLocal();
    check(who);
    const chosen=[...groups[group]];
    if(group==='salary'&&!x.vault)fail('La copia no contiene salarios.');
    if(group==='salary'||(group==='all'&&x.vault))chosen.push('vault');
    const {sdk,refs}=await refsFor(all);
    const before=await sdk.runTransaction(db,tx=>read(tx,refs,all),{maxAttempts:1});
    check(who);clean();
    if(group!==$('group').value)fail('Repite la comparación para el bloque elegido.');
    const after={...before},data=flat(x);
    for(const n of chosen){if(!data[n])fail('Falta el bloque '+n+'.');after[n]=data[n]}
    const next=fromFlat(after,'Restauración');
    validate(next);
    const a=metrics(fromFlat(before,'')),b=metrics(next);
    if(b[0]<100||b[1]<500||b[2]<100||b[4]<500||b[5]<500||b[6]<500)fail('La combinación sigue incompleta. Revisa la versión o elige Todo el mercado.');
    const delta=chosen.filter(k=>!radar37.same(before[k],after[k]));
    if(!delta.length)fail('No hay diferencias en los bloques elegidos.');
    $('summary').textContent=when(x.at)+' · Se sustituirán '+delta.map(k=>SHARD_LABELS[k]||'salarios privados').join(', ')+'. También pueden cambiar datos aunque coincidan las cantidades.';
    labels.forEach((v,i)=>{
      const tr=$('diff').insertRow();tr.insertCell().textContent=v;
      tr.insertCell().textContent=a[i];tr.insertCell().textContent=b[i];
      if(b[i]<a[i])tr.style.color='var(--c-red)';
    });
    review={who,refs,sdk,before,after,delta,next};
    $('review').hidden=false;status('Vista previa. Firebase sigue sin cambios.');
  }
  async function restore(){
    clean();
    if(!review||$('confirm').value.trim()!=='RESTAURAR')fail('Escribe RESTAURAR para confirmar la vista previa.');
    const {who,refs,sdk,before,after,delta,next}=review;
    check(who);
    if(!confirm('¿Sustituir en Firebase los bloques indicados por la versión elegida? Se guardará una copia previa.'))return;
    restoring=true;_pendingSaves++;close();let committed=false;
    try{
      await save(fromFlat(before,'Antes de restaurar'),{partial:true,force:true});
      await sdk.runTransaction(db,async tx=>{
        const current=await read(tx,refs,all);
        check(who);
        if(!radar37.same(current,before))fail('Alguien ha modificado Firebase. Repite la vista previa.');
        for(const n of delta)tx.set(refs[all.indexOf(n)],after[n]);
      },{maxAttempts:1});
      committed=true;
      try{await save(next,{force:true})}catch(e){warn(e)}
      alert('Firebase ha confirmado la restauración. La página se recargará.');
      setTimeout(()=>location.reload(),0);
    }finally{_pendingSaves--;if(!committed)restoring=false}
  }
  // Comparar únicamente los bloques que se van a escribir, contra la base
  // que recibió la pestaña antes de editar. No publicar una pestaña obsoleta.
  let baseline;
  const deferred=new Map();
  function defer(k,d){deferred.set(k,d)}
  function begin(){
    if(!baseline)baseline=pack(radar37.snapshot(),structuredClone(_salaryVault),'Antes de guardar');
  }
  async function commit(src,vault){
    const who=admin();
    if(restoring||!baseline)fail('No hay una base sincronizada para guardar.');
    const original=flat(baseline),after={...src,vault};
    const changed=fields.filter(n=>!radar37.same(original[n],after[n]));
    const {updated,...prev}=original.vault||{};
    if(!radar37.same(prev,vault)){changed.push('vault');after.vault={...vault,updated:Date.now()}}
    else after.vault=original.vault;
    if(changed.length){
      await save(baseline);
      const {sdk,refs}=await refsFor(changed);
      await sdk.runTransaction(db,async tx=>{
        const live=await read(tx,refs,changed);
        check(who);
        if(!radar37.allowed()||restoring)fail('La sincronización se ha interrumpido.');
        if(changed.some(n=>!radar37.same(live[n],original[n])))fail('Se ha detectado otra versión en Firebase. Exporta el borrador y recarga para comparar.');
        changed.forEach((n,i)=>tx.set(refs[i],after[n]));
      },{maxAttempts:1});
    }
    // Las notificaciones del servidor pueden llegar mientras se comprueba la copia.
    // Las modificaciones remotas de otros bloques no se descartan.
    for(const n of changed)if(n!=='vault'){
      radar37.observe(n,after[n]);deferred.delete(n);
    }
    baseline=fromFlat(after,'Antes de guardar');
    return after.vault;
  }
  function finish(){
    baseline=null;
    for(const d of deferred.values())applyFirestoreShardData(d);
    if(deferred.size)setTimeout(scheduleSnapshotRepaint,0);
    deferred.clear();
    // Iniciar la copia en cuanto el servidor confirma la escritura.
    if(radar37.allowed()){
      const x=pack(radar37.snapshot(),structuredClone(_salaryVault),'Guardado confirmado');
      save(x).catch(warn);
    }
  }
  let running=false;
  async function action(name,file){
    if(running&&name!=='list'){showToast('Espera a que termine la operación de copias.');return}
    if(name==='list'){try{await list()}catch(e){warn(e)}return}
    const who=admin();running=true;
    try{
      if(name==='cancel'){close();return}
      if(name==='now'){status('Guardando y comprobando la copia…');await save(current('Manual'),{force:true})}

      if(name==='folder')await folder();
      if(name==='disconnect'){
        await io(who,'settings','folder',null);await list();status('Carpeta desconectada. Se conservan los archivos existentes.');
      }
      if(name==='reconnect'){
        const cfg=await io(who,'settings','folder');
        if(await cfg.handle.requestPermission({mode:'readwrite'})!=='granted')fail('La carpeta no tiene permiso de escritura.');
        await save(current('Reconexión'),{force:true});
      }
      if(name==='download')await download();
      if(name==='preview')await preview();
      if(name==='external'&&file)await preview(file);
      if(name==='restore')await restore();
    }catch(e){if(e.name!=='AbortError')warn(e)}
    finally{running=false}
  }
  function reset(){
    clearTimeout(timer);baseline=null;deferred.clear();close();
    $('pass').value=$('pass2').value='';$('list').replaceChildren();
    $('recent').textContent=$('folder-state').textContent='';status('');
  }
  return {action,begin,commit,finish,schedule,reset,close,defer,
    locked:()=>restoring,
    rescue:(src,vault,why)=>save(pack(src,vault,why),{partial:true,force:true}),
    beforeAdd:(why='Antes de añadir fichas')=>save(current(why))};
})();
readyFeatures.add('copias');
