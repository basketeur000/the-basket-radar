// Importación de actas cerradas. Ninguna consulta externa al visitar la web.
const elImport=(()=>{
  const by=id=>document.getElementById('el-'+id);
  const fields={pts:'Points',t2c:'FieldGoalsMade2',t2i:'FieldGoalsAttempted2',
    t3c:'FieldGoalsMade3',t3i:'FieldGoalsAttempted3',tlc:'FreeThrowsMade',tli:'FreeThrowsAttempted',
    rebO:'OffensiveRebounds',rebD:'DefensiveRebounds',reb:'TotalRebounds',ast:'Assistances',
    per:'Turnovers',rob:'Steals',tap:'BlocksFavour',pf:'FoulsCommited',fr:'FoulsReceived',val:'Valuation'};
  function check(ok,msg){if(!ok)throw Error(msg)}
  function number(v,key){
    if(v==null||v==='')return null;
    check(/^-?\d{1,3}$/.test(String(v))&&(key==='val'||+v>=0),'Valor incorrecto en '+key);
    return +v;
  }
  function line(row){
    const raw=String(row.Player||'').trim();
    check(raw&&raw.length<=120,'Nombre de jugador no válido.');
    const time=String(row.Minutes??'').trim();
    const dnp=/^(DNP|Did not play|NP|N\/A - DNP)$/i.test(time)||row.DNP===true;
    check(dnp||/^\d{1,2}:[0-5]\d$/.test(time),'Revisa los minutos de '+raw);
    const p={name:raw,min:dnp?null:time,dnp};
    const sourcePlayerId=String(row.Player_ID||'').trim();
    if(/^P[A-Z0-9]{2,20}$/i.test(sourcePlayerId))p.sourcePlayerId=sourcePlayerId.toUpperCase();
    for(const [k,key] of Object.entries(fields))p[k]=number(row[key],k);
    if(dnp){
      check(!Object.keys(fields).some(k=>p[k]),'Figura sin jugar y con estadísticas '+raw);
      return p;
    }
    check(p.pts!==null,'Faltan puntos de '+raw);
    for(const k of ['t2','t3','tl']){
      const c=p[k+'c'],i=p[k+'i'];
      check(c===null||i===null||c<=i,'Más aciertos que intentos de '+raw);
    }
    if([p.t2c,p.t3c,p.tlc].every(Number.isFinite))
      check(2*p.t2c+3*p.t3c+p.tlc===p.pts,'Los tiros no cuadran con los puntos de '+raw);
    if(p.rebO!==null&&p.rebD!==null){
      p.reb??=p.rebO+p.rebD;
      check(p.reb===p.rebO+p.rebD,'Revisa los rebotes de '+raw);
    }
    return p;
  }
  function parse(data,year,game,comp='E'){
    check(data?.Stats?.length===2&&Array.isArray(data.Stats),'Se necesita un JSON Boxscore con los dos equipos.');
    if(data.SeasonCode)check(data.SeasonCode===comp+year,'La temporada del archivo es distinta.');
    if(data.GameCode)check(+data.GameCode===+game,'El código del archivo es distinto.');
    check(data.Live!==true&&data.Ended!==false&&data.IsFinished!==false&&!/^(live|scheduled|in progress)$/i.test(data.Status),'El partido no ha finalizado.');
    const sides=data.Stats.map(s=>{
      check(typeof s.Team==='string'&&s.Team.trim()&&s.Team.length<=120&&Array.isArray(s.PlayersStats)&&s.PlayersStats.length<=24,'Formato de equipo no reconocido.');
      const players=s.PlayersStats.map(line);
      const played=players.filter(p=>!p.dnp);
      const minutes=played.reduce((n,p)=>n+minToDecimal(p.min),0);
      check(played.length>=5&&minutes>=199.5,'Acta incompleta de '+s.Team+'. Revisa los minutos del equipo.');
      const score=played.reduce((n,p)=>n+p.pts,0);
      const total=number(s.totr?.Points??s.Total?.Points,'marcador');
      check(total===null||total===score,'El marcador no cuadra con los puntos de '+s.Team);
      const codes=[...new Set(s.PlayersStats.map(p=>String(p.Team||'').trim()).filter(Boolean))];
      const code=codes.length===1&&/^[A-Z0-9]{2,12}$/i.test(codes[0])?codes[0].toUpperCase():null;
      return {team:s.Team.trim(),code,players,score,minutes};
    });
    check(Math.abs(sides[0].minutes-sides[1].minutes)<0.6&&sides.every(s=>Math.abs(s.minutes-25*Math.round(s.minutes/25))<0.5),'Duración de partido incompleta.');
    check(sides[0].score!==sides[1].score,'El partido sigue empatado.');
    return sides;
  }
  // Una transacción conserva las demás jornadas y evita publicaciones simultáneas.
  async function commit({doc,runTransaction},id,match,remove=false){
    check(isAdmin()&&db,'Inicia sesión como administrador.');
    const ref=doc(db,'partidos_recientes',id);
    const marker=doc(db,'resultados_historicos','el_imports','games',match.elSource);
    await runTransaction(db,async tx=>{
      const [old,source]=await Promise.all([tx.get(ref),tx.get(marker)]);
      if(remove)check(old.data()?.elSource===match.elSource&&source.data()?.id===id,'El acta ha cambiado. Recarga la página.');
      else check(!old.exists()&&!source.exists(),'El partido ya está registrado. No se han publicado duplicados.');
      const m=remove?old.data():match;
      const entries=['home','away'].flatMap(side=>m[side+'Players'].map(({name,pts,...stats})=>{
        const path=doc(db,'jugadores_stats',name.replaceAll('/','_'),'stats_temporadas',(m.elSource.startsWith('U')?'EC_':'EL_')+m.season+'_actas');
        const row={...stats,puntos:pts,fecha:m.date,ronda:m.round,equipo:m[side+'Team'],
          rival:side==='home'?m.awayTeam:m.homeTeam,matchId:id,elSource:m.elSource};
        return {path,row};
      }));
      check(new Set(entries.map(e=>e.path.path)).size===entries.length,'Hay un jugador repetido en el acta.');
      const docs=await Promise.all(entries.map(e=>tx.get(e.path)));
      const aliases=new Map();
      if(!remove)for(const side of ['home','away']){
        if(m[side+'Code'])aliases.set('t_'+m[side+'Code'],m[side+'Team']);
        for(const p of m[side+'Players'])if(p.sourcePlayerId){
          const key='p_'+p.sourcePlayerId;
          check(!aliases.has(key),'El identificador de un jugador aparece dos veces.');
          aliases.set(key,p.name);
        }
      }
      entries.forEach(({path,row},i)=>{
        const rows=(docs[i].data()?.partidos||[]).filter(p=>p.elSource!==m.elSource);
        if(!remove)rows.push(row);
        if(rows.length)tx.set(path,{temporada:m.season,competicion:m.competition,partidos:rows});
        else tx.delete(path);
      });
      if(remove){tx.delete(ref);tx.delete(marker)}
      else {
        tx.set(ref,m);tx.set(marker,{id});
        for(const [key,name] of aliases)tx.set(doc(db,'resultados_historicos','el_imports','aliases',key),{name});
      }
    });
    radarStatCache.clear();
    if(typeof clearClubStatsCache==='function')clearClubStatsCache();
  }
  const sdk=()=>import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
  const remove=async(id,m)=>{await commit(await sdk(),id,m,true);published.delete(m.elSource);if(by('filter'))drawQueue()};
  const esc=v=>radarEsc(v).replaceAll('"','&quot;');
  const inputStyle='style="max-width:100%;padding:9px;background:var(--bg-main,#101115);border:1px solid var(--border);border-radius:8px;color:var(--text-main)"';
  let queue=[],published=new Set(),queueLimit=25,selected=null,knownAliases=new Map();
  const compName=c=>c==='U'?'EuroCup':'Euroliga';
  async function open(){
    if(!isAdmin()||by('year'))return;
    by('import').textContent='Preparando el centro de actas…';
    try{await loadFeature('alta-acta')}catch(e){by('import').textContent=e.message;return}
    if(by('year'))return;
    by('import').innerHTML=`
      <details class="acta-pending-panel" id="el-pending" open><summary><span>Partidos pendientes</span><span class="acta-count-badge" id="el-queue-count">…</span></summary>
        <div class="acta-queue-toolbar">
          <label>Competición<select id="el-filter" class="form-input"><option value="">Todas</option><option value="E">Euroliga</option><option value="U">EuroCup</option></select></label>
          <label>Buscar equipo<input id="el-query" class="form-input" type="search" placeholder="Nombre del equipo"></label>
          <button type="button" class="btn-secondary" id="el-refresh">Actualizar resultados</button>
        </div><p id="el-queue-status" class="acta-status" role="status"></p>
        <div id="el-queue" class="acta-queue"></div>
        <button type="button" id="el-more" class="load-more-btn" hidden>Ver más partidos</button>
      </details>
      <details class="acta-manual-panel" id="el-manual"><summary>Buscar por código o abrir JSON</summary>
        <fieldset id="el-form" class="acta-lookup">
          <label>Competición<select id="el-comp" class="form-input"><option value="E">Euroliga</option><option value="U">EuroCup</option></select></label>
          <label>Año inicial<input class="form-input" type="number" id="el-year" min="2000" max="2099" value="${getCurrentSeasonEndYear()-1}"></label>
          <label>Código<input class="form-input" type="number" id="el-game" min="1" max="9999" placeholder="Ej. 25"></label>
          <button type="button" class="acta-primary" id="el-search">Buscar acta</button>
          <label class="acta-file-label">Archivo JSON<input type="file" accept=".json,application/json" id="el-file"></label>
        </fieldset>
      </details>
      <p id="el-status" role="status" class="acta-status"></p><div id="el-review"></div>`;
    by('search').onclick=()=>read();
    by('file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)read(file)};
    for(const key of ['year','game','comp'])by(key).oninput=()=>{selected=null;by('review').replaceChildren();by('status').textContent=''};
    by('refresh').onclick=()=>loadQueue(true);
    by('filter').onchange=()=>{queueLimit=12;drawQueue()};
    by('query').oninput=()=>{queueLimit=12;drawQueue()};
    by('more').onclick=()=>{queueLimit+=12;drawQueue()};
    queueLimit=12;loadQueue(false);
  }
  function drawQueue(){
    const filter=by('filter').value,q=normText(by('query').value).trim();
    const available=queue.filter(g=>!published.has(g.id));
    const pending=available.filter(g=>(!filter||g.comp===filter)&&(!q||normText(g.home+' '+g.away).includes(q)));
    const root=by('queue');root.replaceChildren();
    by('queue-count').textContent=available.length;
    for(const g of pending.slice(0,queueLimit)){
      const row=document.createElement('div');row.className='acta-queue-row';
      const text=document.createElement('div');text.className='acta-queue-info';
      const meta=document.createElement('small');meta.textContent=compName(g.comp)+' · '+g.date+' · '+g.round;
      const name=document.createElement('div');name.className='acta-queue-score';
      const team=(n)=>{const span=document.createElement('span');span.textContent=n;return span};
      const score=document.createElement('strong');score.textContent=g.homeScore+'–'+g.awayScore;
      name.append(team(g.home),score,team(g.away));text.append(meta,name);
      const button=document.createElement('button');button.type='button';button.className='acta-primary acta-review-button';button.textContent='Revisar';
      button.onclick=()=>{
        if(by('form').disabled)return;
        if(by('sheet')&&!confirm('¿Descartar la revisión abierta y abrir este partido?'))return;
        selected=g;by('comp').value=g.comp;by('year').value=g.year;by('game').value=g.game;
        by('pending').open=false;read();by('status').scrollIntoView({block:'center',behavior:'smooth'});
      };
      row.append(text,button);root.append(row);
    }
    by('more').hidden=pending.length<=queueLimit;
    if(!pending.length)root.textContent='No hay partidos pendientes con estos filtros.';
    by('queue-status').textContent=pending.length+' pendientes · '+queue.filter(g=>published.has(g.id)).length+' publicados';
  }
  async function loadQueue(live){
    if(!isAdmin()||!db)return;
    const b=by('refresh');if(b.disabled)return;b.disabled=true;
    by('queue-status').textContent='Buscando resultados finales…';
    try{
      const {collection,getDocs}=await sdk();
      const [markers,aliases,manifest]=await Promise.all([
        getDocs(collection(db,'resultados_historicos','el_imports','games')),
        getDocs(collection(db,'resultados_historicos','el_imports','aliases')),
        !queue.length?fetch('/datos/actas-finalizadas.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null):Promise.resolve(null)
      ]);
      published=new Set(markers.docs.map(d=>d.id));
      knownAliases=new Map(aliases.docs.map(d=>[d.id,d.data().name]));
      if(!queue.length&&Array.isArray(manifest?.games))queue=manifest.games;
      const errors=[];
      if(live||!queue.length){
        const year=getCurrentSeasonEndYear()-1;
        const headers=await adminAuthHeaders();
        const results=await Promise.allSettled(['E','U'].map(async comp=>{
          const r=await fetch('/api/acta?mode=calendar&comp='+comp+'&year='+year,{headers,cache:'no-store'});
          const d=await r.json();if(!r.ok||!Array.isArray(d.games))throw Error(d.error||'Calendario no disponible');
          return {comp,games:d.games};
        }));
        results.forEach((result,i)=>{
          if(result.status==='fulfilled'){
            const {comp,games}=result.value;
            queue=queue.filter(g=>g.year!==year||g.comp!==comp).concat(games);
          }else errors.push(compName(['E','U'][i]));
        });
      }
      queue=queue.filter(g=>g&&['E','U'].includes(g.comp)&&Number.isInteger(g.year)&&Number.isInteger(g.game)&&g.id===g.comp+g.year+'_'+g.game&&typeof g.date==='string');
      queue=[...new Map(queue.map(g=>[g.id,g])).values()].sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
      drawQueue();
      if(errors.length)by('queue-status').textContent+=' · No se pudo actualizar '+errors.join(' y ')+'. Se conservan los resultados anteriores.';
    }catch(e){by('queue-status').textContent='No se pudo consultar la lista: '+e.message}
    finally{b.disabled=false}
  }
  async function read(file){
    const year=+by('year').value,game=+by('game').value,comp=by('comp').value;
    const candidate=selected?.id===comp+year+'_'+game?selected:null;
    by('review').replaceChildren();
    by('form').disabled=true;by('manual').open=false;
    by('status').textContent='Comprobando el acta…';
    try{
      check(Number.isInteger(year)&&year>=2000&&year<=2099&&Number.isInteger(game)&&game>0&&game<=9999,'Introduce un año y un código válidos.');
      let data;
      if(file){
        check(file.size<2000000,'El JSON debe pesar menos de 2 MB.');
        data=JSON.parse(await file.text());
      }else{
        const r=await fetch('/api/acta?year='+year+'&game='+game+'&comp='+comp,{headers:await adminAuthHeaders(),cache:'no-store'});
        data=await r.json();
        check(r.ok,data.error||'Acta no disponible.');
      }
      const sides=parse(data,year,game,comp);
      if(candidate){
        check(sides[0].score===candidate.homeScore&&sides[1].score===candidate.awayScore,'El marcador del acta no coincide con el calendario final.');
        check((!candidate.homeCode||!sides[0].code||candidate.homeCode===sides[0].code)&&(!candidate.awayCode||!sides[1].code||candidate.awayCode===sides[1].code),'Los códigos de los equipos no coinciden con el calendario.');
      }
      review(sides,year,game,comp,candidate);
      by('status').textContent='Revisa los nombres y confirma el resultado final. Los campos con ? necesitan revisión.';
    }catch(e){by('status').textContent=e instanceof SyntaxError?'No se pudo leer el JSON Boxscore.':e.message}
    finally{by('form').disabled=false}
  }
  function review(sides,year,game,comp,candidate){
    const teams=new Set(getAllTeams()),names=actaRefreshCatalog();
    const season=seasonEndYearToLabel(year+1),nameIndex=new Map();
    for(const n of names){const key=normalizeForMatch(n);if(!nameIndex.has(key))nameIndex.set(key,[]);nameIndex.get(key).push(n)}
    const list=(id,values)=>'<datalist id="el-'+id+'">'+[...values].map(v=>'<option value="'+esc(v)+'"></option>').join('')+'</datalist>';
    const html=sides.map(({team,code,players,score},i)=>{
      const known=knownAliases.get('t_'+code);const resolved=known&&(resolveTeamAlias(known)?.canonical||known);
      const club=teams.has(resolved)?{name:resolved,confidence:1}:normalizeForMatch(team)?matchTeamName(team):{name:team,confidence:0};
      const rows=players.map((p,j)=>{
        const raw=p.name.split(',').reverse().join(' ').replace(/\s+/g,' ').trim();
        const remembered=p.sourcePlayerId&&knownAliases.get('p_'+p.sourcePlayerId);
        const exact=nameIndex.get(normalizeForMatch(raw))||[];
        const match=names.has(remembered)?{name:remembered,confidence:1}:exact.length===1?{name:exact[0],confidence:1}:normalizeForMatch(raw)?matchPlayerName(raw,club.name):{name:raw,confidence:0};
        const verified=match.confidence===1&&names.has(match.name);
        return `<div class="acta-player-review ${verified?'':'needs-review'}" data-side="${i}" data-index="${j}" data-create="">
          <div class="acta-player-source"><strong>${esc(p.name)}</strong><small class="acta-player-state">${verified?'Ficha encontrada':'Revisar coincidencia'}</small></div>
          <div class="acta-player-controls"><input class="form-input acta-player-input" aria-label="Ficha de ${esc(p.name)}" id="el-p${i}-${j}" list="el-names" value="${esc(match.name)}">
            <button type="button" class="btn-secondary acta-create-player">+ Crear ficha</button></div>
          <label class="acta-add-roster" hidden><input type="checkbox"> Añadir también a plantilla actual</label>
          <div class="acta-player-metrics">${p.dnp?'<span>No jugó</span>':[['MIN',p.min],['PTS',p.pts],['REB',p.reb],['AST',p.ast],['VAL',p.val],['PER',p.per],['ROB',p.rob],['TAP',p.tap]].map(([k,v])=>`<span><b>${esc(v??'—')}</b> ${k}</span>`).join('')}</div>
        </div>`;
      }).join('');
      return `<section class="acta-team-review"><div class="acta-team-review-head">
        <div><small>${i?'Visitante':'Local'} · ${esc(team)}</small><input class="form-input" aria-label="Equipo ${i?'visitante':'local'}" id="el-team${i}" value="${esc(club.name)}" list="el-teams"></div>
        <label>Marcador<input class="form-input acta-score-input" type="number" id="el-score${i}" min="0" max="999" value="${score}"></label></div>${rows}</section>`;
    }).join('');
    by('review').innerHTML=`<fieldset id="el-sheet" class="acta-review-sheet">
      <div class="acta-review-title"><div><small>${compName(comp)} · ${season} · Partido ${game}</small><h3>${esc(sides[0].team)} ${sides[0].score}–${sides[1].score} ${esc(sides[1].team)}</h3></div><button type="button" class="btn-secondary" id="el-cancel-review">Volver a pendientes</button></div>
      <div class="acta-review-fields"><label>Fecha<input class="form-input" id="el-date" type="date" min="${year}-07-01" max="${year+1}-06-30"></label>
      <label>Jornada o fase<input class="form-input" id="el-round" maxlength="60" placeholder="Ej. Jornada 4"></label></div>
      ${list('teams',teams)}${list('names',names)}
      <div class="acta-review-toolbar"><button type="button" class="btn-secondary" id="el-only-pending">Mostrar solo por revisar</button><button type="button" class="btn-secondary" id="el-prepare-all">Preparar fichas de jugadores nuevos</button><button type="button" class="btn-secondary" id="el-save-new">Guardar fichas nuevas</button><span id="el-progress" class="acta-count-badge"></span></div>
      ${html}
      <div class="acta-publish-bar"><label><input type="checkbox" id="el-final"> He comprobado que el partido ha terminado, el resultado y los jugadores.</label>
      <p id="el-error" role="alert"></p><button class="acta-primary" type="button" id="el-save">Publicar partido y estadísticas</button></div>
      </fieldset>`;
    if(candidate){by('date').value=candidate.date;by('round').value=candidate.round;}
    const sheet=by('sheet'),competition=comp==='U'?'EuroCup':'EuroLeague';
    const describe=row=>({team:by('team'+row.dataset.side).value.trim(),year:year+1,comp:competition});
    const rows=[...sheet.querySelectorAll('.acta-player-review')];
    const progress=()=>{
      const missed=rows.filter(r=>r.classList.contains('needs-review')).length,prepared=rows.filter(r=>r.dataset.create).length;
      by('progress').textContent=missed+' por revisar · '+prepared+' nuevas';
      by('save-new').disabled=!prepared;
    };
    const prepare=row=>{const d=describe(row);actaDraftRow(row.querySelector('.acta-create-player'),row.querySelector('.acta-player-input'),d.team,d.year,d.comp);by('final').checked=false;progress()};
    rows.forEach(row=>{
      row.querySelector('.acta-create-player').onclick=()=>prepare(row);
      row.querySelector('.acta-player-input').oninput=()=>{actaResetDraft(row);progress()};
    });
    for(const side of [0,1])by('team'+side).oninput=()=>{rows.filter(r=>+r.dataset.side===side&&r.dataset.create).forEach(actaResetDraft);progress()};
    by('only-pending').onclick=()=>{const on=sheet.classList.toggle('acta-filter-pending');by('only-pending').textContent=on?'Mostrar todos':'Mostrar solo por revisar'};
    by('prepare-all').onclick=()=>{
      const existing=new Set([...actaNewNames()].map(actaNameKey));
      const eligible=rows.filter(r=>{const raw=r.querySelector('.acta-player-input').value.trim();return raw&&!r.dataset.create&&!existing.has(actaNameKey(raw))});
      if(!eligible.length)return;
      if(confirm('¿Preparar '+eligible.length+' fichas nuevas? Revisa los nombres y los equipos antes de guardar.'))eligible.forEach(prepare);
    };
    by('cancel-review').onclick=()=>{if(confirm('¿Cerrar la revisión? Las fichas ya guardadas se conservarán.')){by('review').replaceChildren();by('pending').open=true;by('status').textContent=''}};
    sheet.oninput=e=>{if(e.target!==by('final'))by('final').checked=false};
    const saveDrafts=async()=>{
      const entries=actaDraftEntries(sheet,describe);
      if(!entries.length)return [];
      const created=await saveActaNewPlayers(entries);
      actaDraftSaved(sheet,created);
      const catalog=actaRefreshCatalog();by('names').innerHTML=[...catalog].map(v=>'<option value="'+esc(v)+'"></option>').join('');
      progress();return created;
    };
    const busy=value=>{sheet.disabled=by('form').disabled=value};
    by('save-new').onclick=async()=>{
      busy(true);by('error').textContent='Guardando las fichas nuevas…';
      try{const saved=await saveDrafts();by('error').textContent=saved.length+' fichas guardadas. Puedes publicar sin recargar.'}
      catch(e){by('error').textContent=e.message}finally{busy(false)}
    };
    by('save').onclick=async()=>{
      const date=by('date').value,round=by('round').value.trim();
      const m={date,round,season,competition,matchType:'oficial',elSource:comp+year+'_'+game,updatedAt:new Date().toISOString()};
      try{
        check(date&&by('date').validity.valid&&date<=getTodayYMD()&&round,'Revisa la fecha y la jornada o fase.');
        check(by('final').checked,'Confirma el resultado final y las fichas.');
        const existing=actaNewNames(),drafts=actaDraftEntries(sheet,describe),allowed=new Set([...existing,...drafts.map(e=>e.name)]);
        sides.forEach(({players,score,code},i)=>{
          const side=i?'away':'home',club=by('team'+i).value.trim();
          check(teams.has(club),'Selecciona un equipo registrado para '+sides[i].team);
          check(by('score'+i).value!==''&&+by('score'+i).value===score,'La suma de puntos de '+club+' es '+score+'. Revisa el acta.');
          m[side+'Team']=club;m[side+'Score']=score;if(code)m[side+'Code']=code;
          m[side+'Players']=players.map((p,j)=>{
            const name=by('p'+i+'-'+j).value.trim();
            check(allowed.has(name),'Asocia o prepara la ficha de '+p.name+'.');
            return {...p,name};
          });
        });
        check(m.homeTeam!==m.awayTeam,'Selecciona dos equipos distintos.');
        const all=[...m.homePlayers,...m.awayPlayers].map(p=>actaNameKey(p.name));
        check(new Set(all).size===all.length,'Hay un jugador repetido en el acta.');
        busy(true);by('error').textContent='Guardando fichas y partido…';
        const id=buildMatchDocId(m.homeTeam,m.awayTeam,date,season);
        const fs=await sdk();
        if(drafts.length){
          const [old,marker]=await Promise.all([fs.getDoc(fs.doc(db,'partidos_recientes',id)),fs.getDoc(fs.doc(db,'resultados_historicos','el_imports','games',m.elSource))]);
          check(!old.exists()&&!marker.exists(),'El partido ya está registrado.');
        }
        await saveDrafts();
        await commit(fs,id,m);
        published.add(m.elSource);
        for(const side of ['home','away']){
          if(m[side+'Code'])knownAliases.set('t_'+m[side+'Code'],m[side+'Team']);
          for(const p of m[side+'Players'])if(p.sourcePlayerId)knownAliases.set('p_'+p.sourcePlayerId,p.name);
        }
        drawQueue();by('review').replaceChildren();by('pending').open=true;
        by('status').textContent='Publicado · '+m.homeTeam+' '+m.homeScore+' – '+m.awayScore+' '+m.awayTeam;
        loadLatestMatches();if(_allPartidosCache)loadAllPartidosIfNeeded(true);
      }catch(e){(by('error')||by('status')).textContent=e.message}
      finally{by('form').disabled=false;if(by('sheet'))by('sheet').disabled=false}
    };
    progress();
  }
  return {open,remove,parse,commit};
})();
readyFeatures.add('estadisticas');
