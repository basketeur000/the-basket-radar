// Importación de actas cerradas. Ninguna consulta externa al visitar la web.
const elImport=(()=>{
  const by=id=>document.getElementById('el-'+id);
  const original=['E','U','ACB','LNB','IL'];
  const competitions={E:{name:'Euroliga',key:'EuroLeague',prefix:'EL_'},U:{name:'EuroCup',key:'EuroCup',prefix:'EC_'},ACB:{name:'ACB · Liga Endesa',key:'ACB',prefix:'ACB_'},FEB:{name:'Primera FEB',key:'Primera FEB',prefix:'FEB_'},LBA:{name:'LBA · Italia',key:'LBA',prefix:'LBA_'},GBL:{name:'GBL · Grecia',key:'GBL',prefix:'GBL_'},ABA:{name:'ABA League',key:'ABA League',prefix:'ABA_'},LNB:{name:'Betclic Élite · Francia',key:'LNB Pro A',prefix:'LNB_'},IL:{name:'Winner League · Israel',key:'Winner League',prefix:'IL_'},
    LKL:{name:'LKL · Lituania',key:'LKL',prefix:'LKL_',provider:'LKL'},
    VTB:{name:'VTB United League',key:'VTB League',prefix:'VTB_',provider:'VTB · Infobasket'},
    BCL:{name:'Basketball Champions League · BCL',key:'BCL',prefix:'BCL_',provider:'FIBA'},
    FEC:{name:'FIBA Europe Cup',key:'FIBA Europe Cup',prefix:'FEC_',provider:'FIBA'},
    BSL:{name:'BSL · Turquía',key:'BSL',prefix:'BSL_',provider:'365Scores'}};

  const comps=Object.keys(competitions),archive=comps,isDomestic=c=>c!=='E'&&c!=='U';
  const aliasKey=(c,t,id)=>t+'_'+(isDomestic(c)?'as_':'')+id;
  const sourceComp=s=>String(s||'').match(/^([A-Z]+)20\d\d_\d+$/)?.[1];
  const gameOK=(c,n)=>Number.isInteger(n)&&n>0&&n<=(isDomestic(c)?9999999999:9999);
  const options=()=>comps.map(c=>`<option value="${c}">${competitions[c].name}</option>`).join('');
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
    if(row.acbExtra)p.acbExtra=row.acbExtra;
    const sourcePlayerId=String(row.Player_ID||'').trim();
    if(/^P(?:[A-Z0-9]{2,20}|FR[A-F0-9]{32})$/i.test(sourcePlayerId))p.sourcePlayerId=sourcePlayerId.toUpperCase();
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
  function parse(data,year,game,comp='E',fixture=null){
    const rounded=['IL','LNB','BSL'].includes(comp)&&data?.roundedMinutes===true;
    check(data?.Stats?.length===2&&Array.isArray(data.Stats),'Se necesita un JSON Boxscore con los dos equipos.');
    if(data.SeasonCode)check(data.SeasonCode===comp+year,'La temporada del archivo es distinta.');
    if(data.GameCode)check(+data.GameCode===+game,'El código del archivo es distinto.');
    check(data.Live!==true&&data.Ended!==false&&data.IsFinished!==false&&!/^(live|scheduled|in progress)$/i.test(data.Status),'El partido no ha finalizado.');
    const sides=data.Stats.map(s=>{
      check(typeof s.Team==='string'&&s.Team.trim()&&s.Team.length<=120&&Array.isArray(s.PlayersStats)&&s.PlayersStats.length<=24,'Formato de equipo no reconocido.');
      const players=s.PlayersStats.map(line);
      if(rounded)for(const p of players)p.roundedMinutes=true;
      const played=players.filter(p=>!p.dnp);
      const minutes=played.reduce((n,p)=>n+minToDecimal(p.min),0);
      check(played.length>=5&&minutes>=(rounded?200-played.length/2:199.5),'Acta incompleta de '+s.Team+'. Revisa los minutos del equipo.');
      const score=played.reduce((n,p)=>n+p.pts,0);
      const total=number(s.totr?.Points??s.Total?.Points,'marcador');
      check(total===null||total===score,'El marcador no cuadra con los puntos de '+s.Team);
      const codes=[...new Set(s.PlayersStats.map(p=>String(p.Team||'').trim()).filter(Boolean))];
      const code=codes.length===1&&/^[A-Z0-9]{2,12}$/i.test(codes[0])?codes[0].toUpperCase():null;
      return {team:s.Team.trim(),code,players,score,minutes,rounded};
    });
    if(rounded){
      const target=25*Math.round(sides[0].minutes/25);
      check(target>=200&&sides.every(t=>Math.abs(t.minutes-target)<=t.players.filter(p=>!p.dnp).length/2),'La suma de minutos redondeados no cuadra.');
    }else check(Math.abs(sides[0].minutes-sides[1].minutes)<0.6&&sides.every(s=>Math.abs(s.minutes-25*Math.round(s.minutes/25))<0.5),'Duración de partido incompleta.');
    check(sides[0].score!==sides[1].score||(['U','LNB','FEC'].includes(comp)&&fixture?.twoLeg===true&&fixture.id===comp+year+'_'+game&&fixture.homeScore===sides[0].score&&fixture.awayScore===sides[1].score),'El partido sigue empatado.');
    return sides;
  }
  // ACB Live: solo el período 0 representa el partido completo.
  function parseAcb(data,calendar){
    check(data?.matchFinished===true&&data.teamBoxscores?.length===2,'El acta ACB debe estar finalizada.');
    check(calendar&&calendar.comp==='ACB'&&Number.isInteger(calendar.game),'Selecciona primero el partido del calendario ACB.');
    const fields={Points:'points',FieldGoalsMade2:'twoPointersMade',FieldGoalsAttempted2:'twoPointersAttempted',FieldGoalsMade3:'threePointersMade',FieldGoalsAttempted3:'threePointersAttempted',FreeThrowsMade:'freeThrowsMade',FreeThrowsAttempted:'freeThrowsAttempted',OffensiveRebounds:'offRebounds',DefensiveRebounds:'defRebounds',TotalRebounds:'totalRebounds',Assistances:'assists',Turnovers:'turnovers',Steals:'steals',BlocksFavour:'blocks',FoulsCommited:'personalFouls',FoulsReceived:'foulsDrawn',Valuation:'rating'};
    const boxes=new Map(data.teamBoxscores.map(b=>[b.team?.id,b]));
    const Stats=[calendar.homeCode,calendar.awayCode].map((code,i)=>{
      const b=boxes.get(Number(String(code).replace(/^ACB/,'')));
      check(b,'Los equipos del acta no coinciden con el calendario.');
      const period=b.statsByPeriods?.find(p=>p.quarter===0);
      check(Array.isArray(period?.stats?.players),'Faltan estadísticas del partido completo.');
      const PlayersStats=period.stats.players.map(r=>{
        const player=r.player||{}, row={Player:player.nickname||[player.firstName,player.lastName].filter(Boolean).join(' '),Player_ID:'P'+player.id,Minutes:r.playTime==='00:00'&&!r.points?'DNP':r.playTime,Team:'ACB'+b.team.id};
        check(Number.isSafeInteger(player.id),'Jugador ACB sin identificador.');
        for(const [k,v] of Object.entries(fields))row[k]=r[v]??null;
        row.acbExtra={plusMinus:r.plusMinus??null,dunks:r.dunks??null,receivedBlocks:r.receivedBlocks??null,photo:player.headshotImageNoBackgroundUrl||player.headshotImageUrl||null};
        return row;
      });
      return {Team:b.team.fullName,PlayersStats,Total:{Points:period.stats.total?.points}};
    });
    return {SeasonCode:'ACB'+calendar.year,GameCode:calendar.game,Ended:true,Stats};
  }
  // Una transacción conserva las demás jornadas y evita publicaciones simultáneas.
  async function actaTxRead(tx,ref){
    const snapshot=await tx.get(ref);
    radarCountRead(snapshot,'Transacciones de actas');
    return snapshot;
  }
  async function commit({doc,runTransaction},id,match,remove=false){
    check(isAdmin()&&db,'Inicia sesión como administrador.');
    const ref=doc(db,'partidos_recientes',id);
    const marker=doc(db,'resultados_historicos','el_imports','games',match.elSource);
    await runTransaction(db,async tx=>{
      const [old,source]=await Promise.all([actaTxRead(tx,ref),actaTxRead(tx,marker)]);
      if(remove)check(old.data()?.elSource===match.elSource&&source.data()?.id===id,'El acta ha cambiado. Recarga la página.');
      else check(!old.exists()&&!source.exists(),'El partido ya está registrado. No se han publicado duplicados.');
      const m=remove?old.data():match;
      const entries=['home','away'].flatMap(side=>m[side+'Players'].map(({name,pts,...stats})=>{
        const path=doc(db,'jugadores_stats',name.replaceAll('/','_'),'stats_temporadas',competitions[sourceComp(m.elSource)].prefix+m.season+'_actas');
        const row={...stats,puntos:pts,fecha:m.date,ronda:m.round,equipo:m[side+'Team'],
          rival:side==='home'?m.awayTeam:m.homeTeam,matchId:id,elSource:m.elSource};
        return {path,row};
      }));
      check(new Set(entries.map(e=>e.path.path)).size===entries.length,'Hay un jugador repetido en el acta.');
      const docs=await Promise.all(entries.map(e=>actaTxRead(tx,e.path)));
      const aliases=new Map();
      if(!remove)for(const side of ['home','away']){
        if(m[side+'Code'])aliases.set(aliasKey(sourceComp(m.elSource),'t',m[side+'Code']),m[side+'Team']);
        for(const p of m[side+'Players'])if(p.sourcePlayerId){
          const key=aliasKey(sourceComp(m.elSource),'p',p.sourcePlayerId);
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
  async function updateImported({doc,runTransaction},id,old,patch){
    check(isAdmin()&&old.elSource,'Acceso de administración requerido.');
    const next={...old,...patch},prefix=competitions[sourceComp(old.elSource)].prefix;
    const refs=new Map();
    function entries(m){return ['home','away'].flatMap(side=>(m[side+'Players']||[]).map(({name,pts,...stats})=>({
      path:doc(db,'jugadores_stats',name.replaceAll('/','_'),'stats_temporadas',prefix+m.season+'_actas'),
      row:{...stats,puntos:pts,fecha:m.date,ronda:m.round,equipo:m[side+'Team'],rival:m[side==='home'?'awayTeam':'homeTeam'],matchId:id,elSource:m.elSource}
    })))}
    const before=entries(old),after=entries(next);
    check(new Set(after.map(e=>e.path.path)).size===after.length,'Hay jugadores repetidos.');
    for(const e of [...before,...after])refs.set(e.path.path,e.path);
    await runTransaction(db,async tx=>{
      const matchRef=doc(db,'partidos_recientes',id),match=await actaTxRead(tx,matchRef);
      check(match.exists()&&match.data().updatedAt===old.updatedAt&&match.data().elSource===old.elSource,'El acta cambió. Recarga antes de guardar.');
      const snapshots=await Promise.all([...refs.values()].map(ref=>actaTxRead(tx,ref)));
      [...refs].forEach(([key,ref],i)=>{
        const rows=(snapshots[i].data()?.partidos||[]).filter(p=>p.elSource!==old.elSource);
        const replacement=after.find(e=>e.path.path===key);if(replacement)rows.push(replacement.row);
        if(rows.length)tx.set(ref,{temporada:next.season,competicion:next.competition,partidos:rows});else tx.delete(ref);
      });
      for(const side of ['home','away'])for(const p of next[side+'Players']){
        if(p.sourcePlayerId)tx.set(doc(db,'resultados_historicos','el_imports','aliases',aliasKey(sourceComp(next.elSource),'p',p.sourcePlayerId)),{name:p.name});
      }
      tx.update(matchRef,patch);
    });
    radarStatCache.clear();if(typeof clearClubStatsCache==='function')clearClubStatsCache();
    for(const side of ['home','away'])for(const p of next[side+'Players']){
      if(p.sourcePlayerId)knownAliases.set(aliasKey(sourceComp(next.elSource),'p',p.sourcePlayerId),p.name);
    }
    return next;
  }
  const sdk=()=>import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
  const remove=async(id,m)=>{await commit(await sdk(),id,m,true);published.delete(m.elSource);if(by('filter'))drawQueue()};
  const esc=v=>radarEsc(v).replaceAll('"','&quot;');
  const inputStyle='style="max-width:100%;padding:9px;background:var(--bg-main,#101115);border:1px solid var(--border);border-radius:8px;color:var(--text-main)"';
  let queue=[],published=new Set(),queueLimit=25,selected=null,knownAliases=new Map(),queueSeq=0;
  const compName=c=>competitions[c]?.name||c;
  // Los identificadores de actas y alias se comprueban por lotes de hasta 30.
  const checkedGames=new Map(),aliasTimes=new Map();
  async function registryLookup(kind,keys){
    const {collection,query,documentId,where,getDocsFromServer}=await sdk();
    const ref=collection(db,'resultados_historicos','el_imports',kind);
    const times=kind==='games'?checkedGames:aliasTimes;
    const ids=[...new Set(keys)].filter(k=>k&&!k.includes('/')&&(!times.has(k)||Date.now()-times.get(k)>1800000));
    for(let i=0;i<ids.length;i+=30){
      check(isAdmin(),'Se necesita sesión de administrador.');
      const batch=ids.slice(i,i+30);
      const page=await radarFirestoreRead(()=>getDocsFromServer(query(ref,where(documentId(),'in',batch))),'Importador');
      const docs=new Map(page.docs.map(d=>[d.id,d.data()]));
      for(const id of batch){
        times.set(id,Date.now());
        if(kind==='games'){if(docs.has(id))published.add(id);else published.delete(id)}
        else if(docs.has(id))knownAliases.set(id,docs.get(id).name);
        else knownAliases.delete(id);
      }
    }
  }
  async function readAliases(sides,comp){
    const keys=[];
    for(const side of sides){
      if(side.code)keys.push(aliasKey(comp,'t',side.code));
      for(const p of side.players)if(p.sourcePlayerId)keys.push(aliasKey(comp,'p',p.sourcePlayerId));
    }
    await registryLookup('aliases',keys);
  }
  async function open(){
    if(!isAdmin())return;
    if(by('year')){by('pending').open=true;return;}
    by('import').textContent='Preparando el centro de actas…';
    try{await loadFeature('alta-acta')}catch(e){by('import').textContent=e.message;return}
    if(by('year'))return;
    by('import').innerHTML=`
      <details class="acta-pending-panel" id="el-pending" open><summary><span>Partidos pendientes</span><span class="acta-count-badge" id="el-queue-count">…</span></summary>
        <div class="acta-queue-toolbar">
          <label>Temporada<select id="el-course" class="form-input"><option value="">Índice actual</option>${Array.from({length:26},(_,i)=>2025-i).map(y=>`<option value="${y}">${seasonEndYearToLabel(y+1)}</option>`).join('')}</select></label>
          <label>Competición<select id="el-filter" class="form-input"><option value="">Todas</option>${options()}</select></label>
          <label>Buscar partido<input id="el-query" class="form-input" type="search" placeholder="Equipo, fecha, ID o enlace"></label>
          <button type="button" class="btn-secondary" id="el-refresh">Actualizar resultados</button>
        </div><p id="el-queue-status" class="acta-status" role="status"></p>
        <label id="el-kind-label" hidden>Mostrar en el histórico
          <select class="form-input" id="el-kind"><option value="">Todos los resultados</option><option value="link">Con enlace a acta</option><option value="ready">Actas comprobadas</option><option value="score">Solo marcador</option></select>
        </label>
        <div id="el-queue" class="acta-queue"></div>
        <button type="button" id="el-more" class="load-more-btn" hidden>Ver más partidos</button>
      </details>
      <details class="acta-manual-panel" id="el-manual"><summary>Buscar por código o abrir archivo</summary>
        <fieldset id="el-form" class="acta-lookup">
          <label>Competición<select id="el-comp" class="form-input">${options()}</select></label>
          <label>Año inicial<input class="form-input" type="number" id="el-year" min="2000" max="2099" value="${getCurrentSeasonEndYear()-1}"></label>
          <label>Código<input class="form-input" type="text" id="el-game" maxlength="512" placeholder="Código o enlace de partido"></label>
          <button type="button" class="acta-primary" id="el-search">Buscar acta</button>
          <label class="acta-file-label">JSON o acta oficial (.html)<input type="file" accept=".json,application/json,.html,.htm" id="el-file"></label>
        </fieldset>
      </details>
      <p class="acta-status">Cobertura variable desde 2000-01. Los partidos sin acta se pueden consultar sin publicarlos. Las actas se descargan al pulsar Revisar. Los marcadores administrativos quedan fuera de la cola. En Primera FEB la fecha de jornada se sustituye por la del acta al abrirla.</p><p id="el-status" role="status" class="acta-status"></p><div id="el-review"></div>`;
    by('search').onclick=()=>read();
    by('file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)read(file)};
    for(const key of ['year','game','comp'])by(key).oninput=()=>{selected=null;by('review').replaceChildren();by('status').textContent=''};
    by('kind').onchange=()=>{queueLimit=12;drawQueue()};
    by('course').onchange=()=>{
      if(by('form').disabled||(by('sheet')&&!confirm('¿Cerrar la revisión sin publicar y cambiar de temporada?'))){by('course').value=by('course').dataset.previous||'';return}
      by('course').dataset.previous=by('course').value;
      by('review').replaceChildren();by('status').textContent='';
      const past=!!by('course').value;
      by('kind-label').hidden=!past;by('kind').value='';
      for(const opt of by('filter').options)opt.disabled=past&&!!opt.value&&(!archive.includes(opt.value)||(opt.value==='U'&&Number(by('course').value)<2002));
      if(by('filter').selectedOptions[0]?.disabled)by('filter').value='';
      by('year').value=by('course').value||getCurrentSeasonEndYear()-1;
      by('game').value='';selected=null;queueLimit=12;
      by('query').value='';by('queue').replaceChildren();by('more').hidden=true;
      loadQueue(false);
    };
    by('refresh').onclick=()=>loadQueue(true);
    by('filter').onchange=()=>{queueLimit=12;drawQueue()};
    by('query').oninput=debounce(()=>{queueLimit=12;drawQueue()},400);
    by('more').onclick=()=>{if(by('queue').childElementCount>=queueLimit)queueLimit+=12;drawQueue()};
    queueLimit=12;loadQueue(false);
  }
  function clubName(name,comp){
    const map={LKL:{'Juventus':'Utenos Juventus','Nevėžis-Paskolų klubas':'BC Nevėžis','Rytas':'Lietuvos Rytas','Gargždai':'Gargždai Basketball','Hipocredit':'Jonava','Žalgiris':'Žalgiris Kaunas'},VTB:{'CSKA':'CSKA Moscow','Zenit':'Zenit San Petersburgo','UNICS':'UNICS Kazan','PARMA':'Parma Basket','Avtodor':'Avtodor Saratov','MBA-MAI':'MBA Moscow','MBA':'MBA Moscow','Dynamo':'Dynamo Vladivostok','BETCITY PARMA':'Parma Basket'},ABA:{"Borac Mozzart": "Borac Čačak", "Bosna BH Telecom": "Bosna Sarajevo", "Budućnost VOLI": "Budućnost Pogdorica", "Cibona": "Cibona Zagreb", "Crvena zvezda Meridianbet": "Crvena Zvezda", "FMP MrBit": "FMP Belgrado", "Igokea m:tel": "Igokea", "Perspektiva Ilirija": "Ilirija", "Mega Superbet": "Mega", "Partizan Mozzart Bet": "Partizan", "HKK Široki TT Kabeli": "Široki TT Kabeli", "Spartak Office Shoes": "Spartak Subotica", "BC Vienna": "Vienna BC"},LBA:{'BC Roma':'Club Roma SQPR','Virtus Costa Bologna':'Virtus Bologna','Tezenis Verona':'Verona','Nutribullet Treviso Basket':'Treviso','Umana Reyer Venezia':'Reyer Venezia','UNA Hotels Reggio Emilia':'Pallacanestro Reggiana','Bertram Derthona Tortona':'Derthona','Napoli Basketball':'Napoli Basket','Acqua S.Bernardo Cantù':'Pallacanestro Cantù','APU Old Wild West Udine':'APU Udine','Armani Olimpia Milano':'Olimpia Milan','Openjobmetis Varese':'Pallacanestro Varese','Dolomiti Energia Trentino':'Trento','Longobardi Scafati Basket':'Scafati Basket'},FEB:{'ALIMERKA OVIEDO BALONCESTO':'Oviedo','GRUPO ALEGA CANTABRIA':'Cantabria','TALIS MENORCA':'Menorca','BUENO ARENAS ALBACETE BASKET':'Albacete Basket','IBEROLEA PALENCIA':'Palencia Basket','HLA ALICANTE':'Lucentum Alicante','PARTIZÁN DE FUENLABRADA':'Fuenlabrada','PALMER BASKET MALLORCA PALMA':'Palmer Basket','FIBWI MALLORCA BASQUET PALMA':'Bàsquet Palma','CAJASOL COTO CÓRDOBA':'Córdoba CB','CAJA RURAL CB ZAMORA':'Zamora','COVIRAN GRANADA':'Granada','INVEREADY ASKATUAK GIPUZKOA':'Gipuzkoa Basket','MOVISTAR ESTUDIANTES':'Estudiantes','INSOLAC CAJA 87':'Caja 87 Sevilla','CLUB OURENSE BALONCESTO':'Ourense','GRUPO URETA TIZONA BURGOS':'Tizona','CAJASIETE GRAN CANARIA':'Gran Canaria'}};
    return resolveTeamAlias(name)?.canonical||map[comp]?.[name]||name;
  }
  async function drawQueue(){
    const seq=++queueSeq;
    if(!isAdmin())return;

    const filter=by('filter').value;
    let q=normText(by('query').value).trim();
    if(q.startsWith('https://')){
      try{
        const u=new URL(q);
        if(u.hostname==='lnb.fr'||u.hostname==='www.lnb.fr')q=u.pathname.match(/match-center\/([0-9a-f-]{36})/)?.[1]||q;
        if(u.hostname==='basket.co.il'||u.hostname==='www.basket.co.il')q=u.searchParams.get('gameid')||q;
        if(u.hostname==='live.acb.com')q=u.pathname.match(/partidos\/(?:[^/]+-)?(\d+)/)?.[1]||q;
        if(u.hostname==='api-live.euroleague.net')q=u.pathname.replace(/^.*seasons\/([eu]\d{4})\/games\/(\d+).*$/,'$1_$2');
      }catch{}
    }
    const course=Number(by('course').value);
    const visible=queue.filter(g=>course?g.year===course&&archive.includes(g.comp):!g.archived);
    const counts=new Map();
    for(const g of visible)counts.set(g.comp,(counts.get(g.comp)||0)+1);
    for(const opt of by('filter').options){
      if(course&&opt.value)opt.disabled=!counts.has(opt.value);
      if(opt.value)opt.textContent=compName(opt.value)+(counts.has(opt.value)?' · '+counts.get(opt.value):'');
      else opt.textContent='Todas · '+visible.length;
    }
    if(course&&filter&&!counts.has(filter)){by('filter').value='';return drawQueue()}
    const kind=course?by('kind').value:'';
    const matches=visible.filter(g=>(!kind||(kind==='score'?g.scoreOnly||g.walkover:kind==='ready'?g.validated:!g.scoreOnly&&!g.walkover))&&(!filter||g.comp===filter)&&(!q||normText([g.home,g.away,clubName(g.home,g.comp),clubName(g.away,g.comp),g.id,g.fixture,g.date,g.round,g.officialId,g.game,g.folder?.split('_').slice(1).join(' ')].join(' ')).includes(q)));
    const root=by('queue');root.replaceChildren();
    by('more').hidden=true;
    by('queue-count').textContent='…';
    by('queue-status').textContent='Comprobando partidos visibles…';
    const pending=[];
    let inspected=0,queries=0;
    try{
      while(inspected<matches.length&&pending.length<queueLimit){
        const group=matches.slice(inspected,inspected+30);
        const unknown=group.filter(g=>!g.walkover&&!g.scoreOnly&&(!checkedGames.has(g.id)||Date.now()-checkedGames.get(g.id)>1800000));
        if(unknown.length){
          if(queries>=3)break;
          queries++;
          await registryLookup('games',unknown.map(g=>g.id));
          if(seq!==queueSeq||!isAdmin())return;
        }
        inspected+=group.length;
        pending.push(...group.filter(g=>g.scoreOnly||(course&&g.walkover)||(!published.has(g.id)&&!g.walkover)));
      }
    }catch(error){
      if(seq===queueSeq)by('queue-status').textContent=radarIsQuotaError(error)?radarFsWaitMessage():'No se pudo verificar la lista. Pulsa Actualizar resultados.';
      return;
    }
    const partial=inspected<matches.length;
    by('queue-count').textContent=pending.length+(partial?'+':'');
    for(const g of pending.slice(0,queueLimit)){
      const row=document.createElement('div');row.className='acta-queue-row';
      const text=document.createElement('div');text.className='acta-queue-info';
      const meta=document.createElement('small');meta.innerHTML=compLogoHtml(competitions[g.comp].key,'sm');meta.append(seasonEndYearToLabel(g.year+1)+' · '+compName(g.comp)+' · '+(g.roundDate?'Jornada del ':'')+formatDisplayDate(g.date)+(g.hora?' '+g.hora:'')+' · '+g.round);
      const name=document.createElement('div');name.className='acta-queue-score';
      const team=(n)=>{const span=document.createElement('span');const alias=clubName(n,g.comp);span.innerHTML=teamLogoHtml(alias,'sm',g.year+1);span.append(alias);return span};
      const score=document.createElement('strong');score.textContent=g.homeScore+'–'+g.awayScore;
      name.append(team(g.home),score,team(g.away));text.append(meta,name);
      const button=document.createElement('button');button.type='button';button.className='acta-primary acta-review-button';button.textContent='Revisar';
      button.onclick=()=>{
        if(by('form').disabled)return;
        if(by('sheet')&&!confirm('¿Descartar la revisión abierta y abrir este partido?'))return;
        selected=g;by('comp').value=g.comp;by('year').value=g.year;by('game').value=g.officialId||g.game;
        by('pending').open=false;read();by('status').scrollIntoView({block:'center',behavior:'smooth'});
      };
      if(g.archived){
        const note=document.createElement('small');note.className='acta-status';
        note.textContent=(g.source||'Archivo oficial')+' · '+(g.walkover?'Solo marcador · sin acta':g.scoreOnly?'Solo marcador':g.validated?'Acta comprobada':'Acta pendiente de comprobar');
        text.append(note);
        if(g.scoreOnly||g.walkover){button.disabled=true;button.textContent='Solo resultado'}
      }
      if(g.archived&&g.link&&/^https:\/\//.test(g.link)){
        const link=document.createElement('a');link.className='br-link';link.rel='noopener noreferrer';link.target='_blank';link.href=g.link;link.textContent='Fuente ↗';text.append(link);
      }
      if(original.includes(g.comp)){
        const source=document.createElement('a');
        source.href=['E','U'].includes(g.comp)?'https://api-live.euroleague.net/v2/competitions/'+g.comp+'/seasons/'+g.comp+g.year+'/games/'+g.game+'/stats?format=json':g.comp==='LNB'?'https://lnb.fr/fr/match-center/'+encodeURIComponent(g.fixture):g.comp==='IL'?'https://basket.co.il/game-zone.asp?GameId='+g.game+'&lang=en':'https://live.acb.com/es/partidos/'+g.game+'/estadisticas';
        source.target='_blank';source.rel='noopener noreferrer';source.className='br-link';source.textContent=['E','U'].includes(g.comp)?'Estadísticas oficiales (JSON) ↗':'Ficha oficial ↗';text.append(source);
      }
      if(!g.archived&&competitions[g.comp].provider){
        const url=g.comp==='LKL'?'https://en.lkl.lt/rungtynes/'+g.game:
          g.comp==='VTB'?'https://vtb-league.com/en/game/'+g.game+'/':
          g.comp==='BSL'?'https://www.365scores.com/basketball/league/super-ligi-79/results':
          'https://reports.fiba.basketball/api/download.php?file='+encodeURIComponent(g.report);
        const source=document.createElement('a');
        source.href=url;source.target='_blank';source.rel='noopener noreferrer';source.className='br-link';
        source.textContent=competitions[g.comp].provider+(g.report?' · PDF':'')+' ↗';
        text.append(source);
      }
      if(!g.archived&&g.comp==='ABA'){
        const source=document.createElement('a');
        source.href='https://www.aba-liga.com/match/'+g.game+'/'+(g.year-2000)+'/1/Boxscore';
        source.target='_blank';source.rel='noopener noreferrer';source.className='br-link';
        source.textContent='Acta oficial ↗';
        text.append(source);
        if(g.id==='ABA2026_43'){
          const note=document.createElement('small');
          note.textContent='Comprobar minutos de Krka. La primera acta no cuadraba.';
          text.append(note);
        }
      }
      row.append(text,button);root.append(row);
    }
    by('more').hidden=!partial&&pending.length<=queueLimit;
    by('more').textContent=partial&&!pending.length?'Comprobar siguientes partidos':'Ver más partidos';
    if(!pending.length)root.textContent=partial?'Este bloque ya está publicado.':'No hay partidos pendientes con estos filtros.';
    by('queue-status').textContent=matches.length+' resultados · '+inspected+' comprobados · '+pending.length+' visibles en lo revisado'+(course?' · Estadísticas al pulsar Revisar':'');
  }
  async function loadQueue(live){
    if(!isAdmin()||!db)return;
    if(radarFsPaused()){by('queue-status').textContent=radarFsWaitMessage();return;}
    const b=by('refresh');if(b.disabled)return;b.disabled=true;
    const course=Number(by('course').value);
    ++queueSeq;by('course').disabled=true;by('filter').disabled=true;by('query').disabled=true;
    by('queue-status').textContent='Buscando resultados finales…';
    try{

      if(course&&(!queue.some(g=>g.archived&&g.year===course)||live)){
        const res=await fetch('/datos/historico-'+course+'.json?v=40',{cache:live?'reload':'default'});
        check(res.ok,'No se pudo leer el archivo de la temporada '+course);
        const {games}=await res.json();
        check(games?.length&&games.every(g=>g.year===course&&archive.includes(g.comp)&&g.id===g.comp+course+'_'+g.game),'Calendario histórico incorrecto.');
        queue=queue.filter(g=>!g.archived).concat(games.map(g=>({...g,archived:true})));
      }
      const manifest=!course&&!queue.some(g=>!g.archived)?await Promise.all(['actas-finalizadas','ligas-oficiales','historico-ligas','ligas-europa'].map(name=>fetch('/datos/'+name+'.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null))).then(arr=>({games:arr.flatMap(x=>x?.games||[])})):null;
      if(live){checkedGames.clear();aliasTimes.clear()}
      if(Array.isArray(manifest?.games))queue=queue.concat(manifest.games).filter(g=>g&&Object.hasOwn(competitions,g.comp)).sort((a,b)=>b.date.localeCompare(a.date));
      const errors=[];

      const active=comps.filter(c=>!competitions[c].provider||queue.some(g=>g.comp===c));
      if(!course)for(const opt of by('filter').options)opt.disabled=!!opt.value&&!active.includes(opt.value);
      if(!course&&(live||!queue.length||active.some(c=>!queue.some(g=>g.comp===c&&g.year===getCurrentSeasonEndYear()-1)))){
        const year=getCurrentSeasonEndYear()-1;
        const headers=await adminAuthHeaders();
        const filter=by('filter').value;
        const targets=live?(filter?[filter]:active):active.filter(comp=>!queue.some(g=>g.comp===comp&&g.year===year));
        for(const comp of targets){
          try{
            const r=await radarFirestoreFetch('/api/acta?mode=calendar&comp='+comp+'&year='+year,{headers,cache:'no-store'});
            const d=await r.json();if(!r.ok||!Array.isArray(d.games))throw Error(d.error||'Calendario no disponible');
            queue=queue.filter(g=>g.year!==year||['FEB','GBL','LBA'].includes(comp)||!(g.comp===comp||(comp==='ACB'&&g.comp==='ACBP'))).concat(d.games);
          }catch(error){errors.push(compName(comp)+': '+error.message);if(radarIsQuotaError(error))break;}
        }
      }
      queue=queue.filter(g=>g&&Object.hasOwn(competitions,g.comp)&&Number.isInteger(g.year)&&gameOK(g.comp,g.game)&&g.id===g.comp+g.year+'_'+g.game&&typeof g.date==='string');
      queue=[...new Map(queue.map(g=>[g.id,g])).values()].sort((a,b)=>b.date.localeCompare(a.date)||String(b.hora||'').localeCompare(String(a.hora||''))||a.id.localeCompare(b.id));
      await drawQueue();
      if(errors.length)by('queue-status').textContent+=' · No se pudo actualizar '+errors.join(' y ')+'. Se conservan los resultados anteriores.';
    }catch(e){by('queue-status').textContent='No se pudo consultar la lista: '+e.message}
    finally{b.disabled=false;by('course').disabled=false;by('filter').disabled=false;by('query').disabled=false}
  }
  async function read(file,fresh=false){
    const link=by('game').value.trim().match(/^https?:\/\/(?:www\.)?aba-liga\.com\/match\/(\d{1,5})\/(\d{1,2})\/1(?:\/|$)/i);
    if(link){by('comp').value='ABA';by('year').value=2000+Number(link[2]);by('game').value=link[1]}
    // Los PDF de FIBA no llevan el ID del sitio. Mostrar los cruces de esos
    // clubes y dejar elegir la fecha, incluso si hay dos partidos en la serie.
    const fiba=by('game').value.trim().match(/^https?:\/\/(?:www\.)?(championsleague\.basketball|fiba\.basketball)\/(?:[a-z]{2}\/)?(?:events\/fiba-europe-cup-[\w-]+\/)?games\/\d+-([A-Z0-9]{2,9})-([A-Z0-9]{2,9})(?:[/?#]|$)/i);
    if(fiba&&!file){
      if(by('course').value){by('status').textContent='Selecciona Índice actual para consultar los cruces de FIBA.';return}
      by('filter').value=fiba[1].toLowerCase().startsWith('championsleague')?'BCL':'FEC';
      by('query').value=fiba[2]+' '+fiba[3];by('pending').open=true;by('manual').open=false;
      queueLimit=12;await drawQueue();by('pending').scrollIntoView({block:'start'});
      by('status').textContent='Selecciona el cruce por fecha y marcador para revisar el acta.';return;
    }
    const official=by('game').value.trim().match(/^https?:\/\/(?:(?:en\.)?lkl\.lt\/rungtynes\/(\d{1,10})|(?:www\.)?vtb-league\.com\/(?:en\/)?game\/(\d{1,10}))(?:[/?#]|$)/i);
    if(official){by('comp').value=official[1]?'LKL':'VTB';by('game').value=official[1]||official[2]}
    const year=+by('year').value,comp=by('comp').value,raw=by('game').value.trim();
    const game=comp==='GBL'&&/^[a-f0-9]{8}$/i.test(raw)?parseInt(raw,16):Number(raw);
    let candidate=selected?.id===comp+year+'_'+game?selected:(competitions[comp]?.provider&&queue.find(g=>g.id===comp+year+'_'+game))||null;
    by('review').replaceChildren();
    by('form').disabled=true;by('manual').open=false;
    by('status').textContent='Comprobando el acta…';
    try{
      check(Number.isInteger(year)&&year>=2000&&year<=2099&&Object.hasOwn(competitions,comp)&&gameOK(comp,game),'Introduce un año y un código válidos.');
      let data;
      if(file&&['ABA','FEB','LBA','GBL'].includes(comp)&&/\.html?$/i.test(file.name)){
        check(file.size<2000000,'El HTML supera los 2 MB.');
        const response=await radarFirestoreFetch('/api/acta?year='+year+'&game='+game+'&comp='+comp,{method:'POST',headers:{...await adminAuthHeaders(),'Content-Type':'application/json'},body:JSON.stringify({html:await file.text()})});
        data=await response.json();check(response.ok,data.error);
      }else if(file){
        check(file.size<2000000,'El JSON debe pesar menos de 2 MB.');
        data=JSON.parse(await file.text());
      }else{
        const ref=candidate?.folder?'&report='+encodeURIComponent(candidate.date+'/'+candidate.folder+'/'+Number(!!candidate.qr)):'';
        const r=await radarFirestoreFetch('/api/acta?year='+year+'&game='+game+'&comp='+comp+ref+(fresh?'&fresh=1':''),{headers:await adminAuthHeaders(),cache:'no-store'});
        check((r.headers.get('content-type')||'').includes('json'),'El servidor de actas respondió HTTP '+r.status+'. Revisa /api/acta en Vercel.');
        data=await r.json();
        check(r.ok,data.error||'Acta no disponible.');
      }
      if(isDomestic(comp)&&!(comp==='ACB'&&data.teamBoxscores)){
        check(data.SeasonCode===comp+year&&Number(data.GameCode)===game,'El JSON de liga nacional debe identificar competición, curso y partido.');
        if(data.Meta){const m=data.Meta;check(m.id===comp+year+'_'+game&&m.comp===comp&&m.year===year&&m.game===game,'Metadatos de partido incorrectos.');if(candidate)check(m.homeScore===candidate.homeScore&&m.awayScore===candidate.awayScore,'El resultado oficial difiere del calendario. Actualiza la lista.');
        candidate={...m,hora:m.hora||candidate?.hora||'',round:m.round||candidate?.round||''};}
      }
      if(comp==='ACB'&&data.teamBoxscores){
        if(data.Meta){const m=data.Meta;check(m.id===comp+year+'_'+game&&m.comp===comp&&m.year===year&&m.game===game,'Metadatos ACB incorrectos.');candidate=m;}
        if(!candidate){const {games}=await (await radarFirestoreFetch('/api/acta?mode=calendar&comp=ACB&year='+year,{headers:await adminAuthHeaders()})).json();candidate=games?.find(g=>g.game===game);}
        data=parseAcb(data,candidate);
      }
      if(!file&&!isDomestic(comp)&&data.Meta?.id===comp+year+'_'+game)candidate=data.Meta;
      const sides=parse(data,year,game,comp,candidate);
      if(candidate){
        check(sides[0].score===candidate.homeScore&&sides[1].score===candidate.awayScore,'El marcador del acta no coincide con el calendario final.');
        check((!candidate.homeCode||!sides[0].code||candidate.homeCode===sides[0].code)&&(!candidate.awayCode||!sides[1].code||candidate.awayCode===sides[1].code),'Los códigos de los equipos no coinciden con el calendario.');
      }
      await readAliases(sides,comp);
      review(sides,year,game,comp,candidate);
      by('status').textContent='Revisa los nombres y confirma el resultado final. ';
      if(data.fromCalendar){
        const reload=document.createElement('button');reload.className='br-link';reload.type='button';
        reload.textContent='Volver a consultar la web oficial';
        reload.onclick=()=>{if(confirm('Se sustituirá la revisión actual por la nueva consulta. ¿Continuar?'))read(null,true)};
        by('status').append(reload);
      }
    }catch(e){by('status').textContent=e instanceof SyntaxError?'No se pudo leer el JSON Boxscore.':e.message}
    finally{by('form').disabled=false}
  }
  function review(sides,year,game,comp,candidate){
    const teams=new Set(getAllTeams()),names=actaRefreshCatalog();
    const season=seasonEndYearToLabel(year+1),nameIndex=new Map();
    for(const n of names){const key=normalizeForMatch(n);if(!nameIndex.has(key))nameIndex.set(key,[]);nameIndex.get(key).push(n)}
    const list=(id,values)=>'<datalist id="el-'+id+'">'+[...values].map(v=>'<option value="'+esc(v)+'"></option>').join('')+'</datalist>';
    const html=sides.map(({team,code,players,score},i)=>{
      const known=knownAliases.get(aliasKey(comp,'t',code));const resolved=known&&(resolveTeamAlias(known)?.canonical||known);
      const club=teams.has(resolved)?{name:resolved,confidence:1}:normalizeForMatch(team)?matchTeamName(clubName(team,comp)):{name:team,confidence:0};
      const rows=players.map((p,j)=>{
        const raw=p.name.split(',').reverse().join(' ').replace(/\s+/g,' ').trim();
        const remembered=p.sourcePlayerId&&knownAliases.get(aliasKey(comp,'p',p.sourcePlayerId));
        let exact=nameIndex.get(normalizeForMatch(raw))||[];
        if(!exact.length&&['GBL','BCL','FEC'].includes(comp)){
          const words=raw.split(/\s+/);
          // La GBL suele enviar APELLIDO NOMBRE. Solo se acepta una coincidencia inequívoca.
          const names=new Set();
          for(let cut=1;cut<words.length;cut++){
            const alternate=normalizeForMatch([...words.slice(cut),...words.slice(0,cut)].join(' '));
            for(const candidate of nameIndex.get(alternate)||[])names.add(candidate);
          }
          exact=[...names];
        }
        const match=names.has(remembered)?{name:remembered,confidence:1}:exact.length===1?{name:exact[0],confidence:1}:normalizeForMatch(raw)?matchPlayerName(raw,club.name):{name:raw,confidence:0};
        const verified=match.confidence===1&&names.has(match.name);
        return `<div class="acta-player-review ${verified?'':'needs-review'}" data-side="${i}" data-index="${j}" data-create="">
          <div class="acta-player-source"><span class="br-preview">${brPhoto(verified?match.name:p.name)}</span><strong>${esc(p.name)}</strong><small class="acta-player-state">${verified?'Ficha encontrada':'Revisar coincidencia'}</small></div>
          <div class="acta-player-controls"><input class="form-input acta-player-input" aria-label="Ficha de ${esc(p.name)}" id="el-p${i}-${j}" list="el-names" value="${esc(match.name)}">
            <button type="button" class="btn-secondary acta-create-player">+ Crear ficha</button></div>
          <label class="acta-add-roster" hidden><input type="checkbox"> Añadir también a plantilla actual</label>
          <div class="acta-player-metrics">${p.dnp?'<span>No jugó</span>':[['MIN',p.min],['PTS',p.pts],['REB',p.reb],['AST',p.ast],['VAL',p.val],['PER',p.per],['ROB',p.rob],['TAP',p.tap]].map(([k,v])=>`<span><b>${esc(v??'—')}</b> ${k}</span>`).join('')}</div>
        </div>`;
      }).join('');
      return `<section class="acta-team-review"><div class="acta-team-review-head">
        <div><small>${teamLogoHtml(club.name,"sm",year+1)} ${i?'Visitante':'Local'} · ${esc(team)}</small><input class="form-input" aria-label="Equipo ${i?'visitante':'local'}" id="el-team${i}" value="${esc(club.name)}" list="el-teams"></div>
        <label>Marcador<input class="form-input acta-score-input" type="number" id="el-score${i}" min="0" max="999" value="${score}"></label></div>${rows}</section>`;
    }).join('');
    by('review').innerHTML=`<fieldset id="el-sheet" class="acta-review-sheet">
      <div class="acta-review-title"><div><small>${compLogoHtml(competitions[comp].key,"sm")} ${compName(comp)} · ${season} · Partido ${game}</small><h3>${esc(sides[0].team)} ${sides[0].score}–${sides[1].score} ${esc(sides[1].team)}</h3></div><button type="button" class="btn-secondary" id="el-cancel-review">Volver a pendientes</button></div>
      <div class="acta-review-fields"><label>Fecha<input class="form-input" id="el-date" type="date" min="${year}-07-01" max="${year+1}${comp==='IL'&&year===2019?'-07-31':'-06-30'}"></label>
      <label>Hora (Madrid)<input class="form-input" id="el-time" type="time"></label>
      <label>Jornada o fase<input class="form-input" id="el-round" maxlength="60" placeholder="Ej. Jornada 4"></label></div>
      ${sides[0].rounded?'<p class="acta-status">La fuente publica minutos enteros. Los tiempos se muestran redondeados.</p>':''}
      ${isDomestic(comp)?'<p class="acta-status">Comprueba los nombres abreviados del proveedor antes de crear fichas. Los datos no suministrados aparecen como —.</p>':''}${list('teams',teams)}${list('names',names)}
      <div class="acta-review-toolbar"><button type="button" class="btn-secondary" id="el-only-pending">Mostrar solo por revisar</button><button type="button" class="btn-secondary" id="el-prepare-all">Preparar fichas de jugadores nuevos</button><button type="button" class="btn-secondary" id="el-save-new">Guardar fichas nuevas</button><span id="el-progress" class="acta-count-badge"></span></div>
      ${html}
      <div class="acta-publish-bar"><label><input type="checkbox" id="el-final"> He comprobado que el partido ha terminado, el resultado y los jugadores.</label>
      <p id="el-error" role="alert"></p><button class="acta-primary" type="button" id="el-save">Publicar partido y estadísticas</button></div>
      </fieldset>`;
    if(candidate){by('date').value=candidate.date;by('round').value=candidate.round;by('time').value=candidate.hora||'';}
    const sheet=by('sheet'),competition=competitions[comp].key;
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
      row.querySelector('.acta-player-input').oninput=()=>{row.querySelector('.br-preview').innerHTML=brPhoto(row.querySelector('.acta-player-input').value);actaResetDraft(row);progress()};
    });
    for(const side of [0,1])by('team'+side).oninput=()=>{rows.filter(r=>+r.dataset.side===side&&r.dataset.create).forEach(actaResetDraft);progress()};
    by('only-pending').onclick=()=>{const on=sheet.classList.toggle('acta-filter-pending');by('only-pending').textContent=on?'Mostrar todos':'Mostrar solo por revisar'};
    by('prepare-all').onclick=()=>{
      const existing=new Set([...actaNewNames()].map(actaNameKey));
      const eligible=rows.filter(r=>{const raw=r.querySelector('.acta-player-input').value.trim();return raw&&!r.dataset.create&&!existing.has(actaNameKey(raw))&&(!isDomestic(comp)||!/(?:^|\s)[A-Za-z]\.(?:\s|$)/.test(raw))});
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
      const m={date,hora:by('time').value,round,season,competition,matchType:'oficial',...(sides[0].rounded?{roundedMinutes:true}:{}),elSource:comp+year+'_'+game,updatedAt:new Date().toISOString()};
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
        await commit(fs,id,m);await radarRefreshMonths(m.date);
        published.add(m.elSource);
        for(const side of ['home','away']){
          if(m[side+'Code'])knownAliases.set(aliasKey(comp,'t',m[side+'Code']),m[side+'Team']);
          for(const p of m[side+'Players'])if(p.sourcePlayerId)knownAliases.set(aliasKey(comp,'p',p.sourcePlayerId),p.name);
        }
        drawQueue();by('review').replaceChildren();by('pending').open=true;
        by('status').textContent='Publicado · '+m.homeTeam+' '+m.homeScore+' – '+m.awayScore+' '+m.awayTeam;
        loadLatestMatches();if(_allPartidosCache)invalidatePartidosFeed();
      }catch(e){(by('error')||by('status')).textContent=e.message}
      finally{by('form').disabled=false;if(by('sheet'))by('sheet').disabled=false}
    };
    progress();
  }
  return {open,remove,parse,parseAcb,commit,updateImported};
})();
readyFeatures.add('estadisticas');
