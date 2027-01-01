// Alta por lotes desde la revisión. Guarda únicamente los campos necesarios.
const actaNewNames=()=>new Set([...getAllPlayerNamesGlobal(),...getKnownPlayerNames()]);
let actaNameCatalog=null;
function actaRefreshCatalog(){actaNameCatalog=actaNewNames();return actaNameCatalog;}
const actaNameKey=n=>String(n||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
function validateActaNewPlayers(entries,known,teams,currentYear){
  const used=new Set([...known].map(actaNameKey));
  return entries.map(e=>{
    const name=String(e.name||'').trim().replace(/\s+/g,' '),team=e.team,year=Number(e.year);
    if(!name||name.length>120||/[<>/\x00-\x1f]/.test(name))throw Error('Nombre no válido: '+name);
    const key=name.toLowerCase(),normalized=actaNameKey(name);
    if(!normalized||used.has(normalized))throw Error('Ya hay una ficha con ese nombre: '+name);
    if(!teams.has(team)||!Number.isInteger(year)||year<1900||year>currentYear)throw Error('Revisa el equipo y la temporada de '+name);
    used.add(normalized);
    return {name,key,team,year,roster:!!e.roster&&year===currentYear,comp:String(e.comp||'').slice(0,100)};
  });
}
let actaCreateBusy=false;
async function saveActaNewPlayers(entries){
  if(!entries.length)return [];
  if(!isAdmin()||!db||!isFirebaseInitialized||!allShardsSeen())throw Error('Espera a que termine de cargar la base de datos de administración.');
  if(actaCreateBusy||_pendingSaves)throw Error('Hay un guardado en marcha. Vuelve a pulsar en unos segundos.');
  actaCreateBusy=true;let counted=false;
  try{
    // Si hay cambios previos del editor, se guardan por el mecanismo habitual.
    // Evita que una escritura antigua reemplace las nuevas fichas.
    if(_dirtyShards.size||!_careerShardsPresent){
      clearTimeout(_saveDataDebounceTimer);
      if(!await saveData())throw Error('No se han podido guardar los cambios anteriores. Reintenta.');
    }
    await br38.beforeAdd();
    const currentYear=getCurrentSeasonEndYear();
    const records=validateActaNewPlayers(entries,actaNewNames(),new Set(getAllTeams()),currentYear);
    const {doc,runTransaction,FieldPath}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    const owner=currentAuthUser;
    const playerRef=doc(db,'mercado','shard_players'),rosterRef=doc(db,'mercado','shard_rosters');
    const parts=new Map();
    for(const r of records){
      const stint={id:'st_acta_'+crypto.randomUUID(),playerName:r.name,team:r.team,from:r.year-1,to:r.roster?null:r.year,order:0,comp:r.comp,contrato:''};
      r.stint=stint;const shard=careerShardOf(r.key);
      if(!parts.has(shard))parts.set(shard,doc(db,'mercado','shard_career_'+shard));
    }
    _pendingSaves++;counted=true;
    await runTransaction(db,async tx=>{
      if(!isAdmin()||owner!==currentAuthUser)throw Error('La sesión ha cambiado.');
      const [pSnap,rSnap,...cSnaps]=await Promise.all([tx.get(playerRef),tx.get(rosterRef),...[...parts.values()].map(ref=>tx.get(ref))]);
      if(!pSnap.exists()||!rSnap.exists()||cSnaps.some(s=>!s.exists()))throw Error('Los datos de mercado aún no están preparados.');
      const info=pSnap.data().PLAYER_INFO||{},rosters=rSnap.data().ROSTERS||{};
      const remoteNames=new Set(Object.values(rosters).flatMap(list=>(list||[]).map(p=>p.n)));
      const career=new Map([...parts.keys()].map((i,n)=>[i,cSnaps[n].data().PLAYER_CAREER_PART||{}]));
      for(const value of career.values())for(const k of Object.keys(value))remoteNames.add(k);
      validateActaNewPlayers(records,remoteNames,new Set(getAllTeams()),currentYear);
      const rosterUpdates=new Map();
      for(const r of records){
        const similarInfo=Object.keys(info).find(k=>actaNameKey(k)===actaNameKey(r.key));
        if(similarInfo&&similarInfo!==r.key)throw Error('Ya hay información de ese jugador con otra grafía: '+similarInfo);
        if(!Object.prototype.hasOwnProperty.call(info,r.key))tx.update(playerRef,new FieldPath('PLAYER_INFO',r.key),{});
        tx.update(parts.get(careerShardOf(r.key)),new FieldPath('PLAYER_CAREER_PART',r.key),[r.stint]);
        if(r.roster){
          if(!rosterUpdates.has(r.team))rosterUpdates.set(r.team,[...(rosters[r.team]||[])]);
          rosterUpdates.get(r.team).push({n:r.name,c:'—'});
        }
      }
      for(const [team,list] of rosterUpdates){
        checkPublicFields(list);
        tx.update(rosterRef,new FieldPath('ROSTERS',team),list);
      }
    });
    // Los listeners pueden haber recibido ya la transacción. Actualización idempotente.
    const career=getCareerData();
    for(const r of records){
      if(!PLAYER_INFO[r.key])PLAYER_INFO[r.key]={};
      if(!career[r.key]?.length)career[r.key]=[r.stint];
      if(r.roster){
        if(!ROSTERS[r.team])ROSTERS[r.team]=[];
        if(!ROSTERS[r.team].some(p=>actaNameKey(p.n)===actaNameKey(r.name)))ROSTERS[r.team].push({n:r.name,c:'—'});
      }
    }
    saveCareerData(career);persistLocalState();populateAllPlayerList();_plantillasDirty=true;actaRefreshCatalog();
    return records.map(r=>r.name);
  }finally{if(counted)_pendingSaves--;actaCreateBusy=false}
}
// Draft UI shared by online and scanned actas. The actual creation is explicit
// and is performed by saveActaNewPlayers before the match is published.
function actaDraftRow(button,input,team,year,comp){
  if(!isAdmin())return;
  const row=button.closest('.acta-player-review'),status=row.querySelector('.acta-player-state');
  const name=input.value.trim().replace(/\s+/g,' '),known=actaNewNames();input.value=name;
  if([...known].some(n=>actaNameKey(n)===actaNameKey(name))){
    const exact=[...known].find(n=>actaNameKey(n)===actaNameKey(name));input.value=exact;
    row.dataset.create='';row.dataset.roster='';status.textContent='Ficha existente';row.classList.remove('needs-review','draft-new');const label=row.querySelector('.acta-add-roster');if(label)label.hidden=true;button.textContent='+ Crear ficha';return;
  }
  try{
    validateActaNewPlayers([{name,team,year,comp}],known,new Set(getAllTeams()),getCurrentSeasonEndYear());
    row.dataset.create=name;row.dataset.roster=year===getCurrentSeasonEndYear()?'1':'';
    row.classList.remove('needs-review');row.classList.add('draft-new');
    status.textContent='Nueva ficha al publicar';button.textContent='✓ Preparada';
    const label=row.querySelector('.acta-add-roster');
    if(label){label.hidden=year!==getCurrentSeasonEndYear();let c=label.querySelector('input');c.checked=row.dataset.roster==='1';}
  }catch(e){status.textContent=e.message;row.classList.add('needs-review')}
}
function actaResetDraft(row){
  row.dataset.create='';row.dataset.roster='';row.classList.remove('draft-new');
  const label=row.querySelector('.acta-add-roster');if(label)label.hidden=true;
  const btn=row.querySelector('.acta-create-player');if(btn)btn.textContent='+ Crear ficha';
  const status=row.querySelector('.acta-player-state'),name=row.querySelector('.acta-player-input')?.value.trim();
  const exists=(actaNameCatalog||actaRefreshCatalog()).has(name);
  if(status)status.textContent=exists?'Ficha existente':'Pendiente de asociar';
  row.classList.toggle('needs-review',!exists);
}
function actaDraftEntries(root,describe){
  return [...root.querySelectorAll('.acta-player-review[data-create]')].filter(row=>row.dataset.create&&row.querySelector('.acta-player-input').value.trim()===row.dataset.create).map(row=>({...describe(row),name:row.dataset.create,roster:row.querySelector('.acta-add-roster input')?.checked===true}));
}
function actaDraftSaved(root,names){
  const namesSet=new Set(names);
  root.querySelectorAll('.acta-player-review').forEach(row=>{
    if(namesSet.has(row.dataset.create)){actaResetDraft(row);const s=row.querySelector('.acta-player-state');if(s)s.textContent='Ficha guardada';}
  });
}
readyFeatures.add('alta-acta');
