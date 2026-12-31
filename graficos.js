function getChartFilteredTeams() {
  const liga = document.getElementById('stats-liga') ? document.getElementById('stats-liga').value : '';
  if (!liga) return null;
  return new Set(
    Object.entries(TEAM_COMPETITIONS)
      .filter(([, comps]) => comps.includes(liga))
      .map(([team]) => team)
  );
}

function getChartLigaLabel() {
  const sel = document.getElementById('stats-liga');
  return sel && sel.value ? ` — ${sel.value}` : '';
}

// Datos se carga bajo demanda. Un cursor de actas por curso, compartido entre
// la vista de jugadores y la de clubes. Los filtros locales no repiten lecturas.
let brSection='players',brSort='pts',brDesc=true,brState=null,brRows=[];
const brEl=id=>document.getElementById('br-'+id);
const brExpiring=p=>!p.isCoach&&!/^DT/i.test(p.c||'')&&String(p.c||'').match(/\d{4}/)?.[0]===String(getCurrentSeasonEndYear());
const brVal=v=>Number.isFinite(v)?v.toFixed(1).replace('.',','):'—';
const brTeamCols={pj:'PJ',wins:'Victorias',win:'% victorias',pts:'Puntos',against:'En contra',diff:'Diferencia',run:'Racha'};
const brPlayerCols={pj:'PJ',min:'MIN',pts:'PTS',reb:'REB',ast:'AST',rob:'ROB',tap:'TAP',val:'VAL'};
function brTab(tab){
  if(tab===brSection)return;
  brSection=tab;brSort=tab==='teams'?'win':'pts';brDesc=true;
  brEl('query').value='';
  if(tab==='salary')currentChart='salarios';
  else if(tab==='market')currentChart='actividad';
  renderStatsDashboard();
}
function brPremium(){
  if(brSection!=='salary'||isPremiumUser()){brTab('salary');byRadarId('view-stats').scrollIntoView({block:'start'});return}
  if(contactEmail)radarContact();
  else if(currentAuthUser)requestPremiumAccess();
  else handlePremiumButtonClick();
}
function brClearSalaries(){
  window._salaryTeamDetails={};
  for(const key of ['widget-podio','chart-container','widget-quick-comp','sd-rows','sd-total','sd-seasons'])byRadarId(key)?.replaceChildren();
}
function renderStatsDashboard(){
  const sports=['players','teams'].includes(brSection),salary=brSection==='salary';
  document.querySelectorAll('.br-tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.section===brSection)));
  document.querySelectorAll('[data-sport]').forEach(n=>n.hidden=!sports);
  brEl('sports').hidden=!sports;brEl('market').hidden=sports;
  brEl('market-main').hidden=salary;brEl('compare').hidden=salary;
  brEl('premium').textContent=isPremiumUser()?'Explorar salarios':salary?(contactEmail?'Pedir acceso':currentAuthUser?'Consultar acceso':'Iniciar sesión'):'Ver Premium';
  brEl('support').hidden=salary&&isPremiumUser();
  if(sports){
    const select=brEl('season'),year=getCurrentSeasonEndYear();
    if(!select.options.length)for(let end=year;end>=2001;end--)select.add(new Option(seasonEndYearToLabel(end),end));
    brLoad();return;
  }
  document.querySelectorAll('#br-market [data-chart]').forEach(b=>{
    b.hidden=['salarios','top_jugadores'].includes(b.dataset.chart)!==salary;
    b.classList.toggle('on',b.dataset.chart===currentChart);
  });
  if(!salary){
    renderKPIs();renderWidgetDonut();renderWidgetPodio();renderQuickCompSelects();renderQuickComp();
  }
  renderChart();
}
function brMonths(year,month){
  const first=month?monthStart().slice(0,7):(year-1)+'-07';
  const last=month?getTodayYMD().slice(0,7):[year+'-06',getTodayYMD().slice(0,7)].sort()[0];
  const result=[];
  for(let m=first;m<=last;m=new Date(Date.UTC(+m.slice(0,4),+m.slice(5),1)).toISOString().slice(0,7))result.push(m);
  return result;
}
function brRefreshGames(months){
  if(months&&brState&&!brMonths(brState.year,brState.month).some(m=>months.includes(m)))return;
  if(!months){gameMonths.clear();recentQuery=null;}
  brState=null;
  if(currentTab==='stats')renderStatsDashboard();
}
async function brLoad(more=false){
  const year=+brEl('season').value,month=brEl('span').value==='month';
  brEl('season').disabled=month;
  if(!brState||brState.month!==month||brState.year!==year||(!more&&Date.now()-brState.time>180000&&!brState.loading))
    brState={year,month,docs:new Map(),more:true,time:Date.now()};
  const state=brState;
  if(state.loading||!state.more||(!more&&state.docs.size))return brDraw();
  state.loading=true;state.error=false;brDraw();
  try{
    if(!db)throw Error('Conexión pendiente');
    const matches=month?await monthGames():await gamesBetween((year-1)+'-07-01',year+'-06-30');
    for(const m of matches)state.docs.set(m.id,m);
    state.more=false;state.time=Date.now();
  }catch{state.error=true}
  finally{state.loading=false;if(state===brState)brDraw()}
}
function brAggregate(matches,teams,span,min){
  const groups=new Map();
  function add(name,team,row,comp){
    if(!name)return;
    const k=teams?team:name;
    if(!groups.has(k))groups.set(k,{name,team,rows:[],comps:new Set()});
    const group=groups.get(k);
    if(span&&group.rows.length>=span)return;
    group.rows.push(row);group.comps.add(comp);
  }
  for(const m of matches){
    for(const side of ['home','away']){
      const team=m[side+'Team'],other=side==='home'?'away':'home';
      if(teams){
        const pts=m[side+'Score'],against=m[other+'Score'];
        add(team,team,{pts,against,diff:pts-against,win:pts>against?100:0},m.competition);
      }else for(const p of m[side+'Players']||[]){
        if(!p.dnp&&Number.isFinite(p.pts))add(p.name,team,{...p,min:minToDecimal(p.min)},m.competition);
      }
    }
  }
  return [...groups.values()].filter(g=>g.rows.length>=min).map(({name,team,rows,comps})=>{
    const v={name,team,pj:rows.length,comp:comps.size===1?[...comps][0]:''};
    for(const key of teams?['win','pts','against','diff']:['pts','reb','ast','rob','tap','val','min']){
      const data=rows.map(p=>p[key]).filter(Number.isFinite);
      v[key]=data.length?data.reduce((a,b)=>a+b,0)/data.length:null;
    }
    if(teams){
      v.wins=rows.filter(r=>r.win).length;
      const end=rows.findIndex(r=>r.win!==rows[0].win);
      v.run=(end<0?rows.length:end)*(rows[0].win?1:-1);
    }
    return v;
  });
}
function brDraw(){
  if(!brState||brEl('sports').hidden)return;
  const {docs,year,error,loading,more}=brState,teams=brSection==='teams',liga=byRadarId('stats-liga').value;
  const today=getTodayYMD();
  const games=[...docs.values()].filter(m=>m.matchType==='oficial'&&(!liga||m.competition===liga)&&Number.isFinite(m.homeScore)&&Number.isFinite(m.awayScore)&&m.homeScore!==m.awayScore&&m.date<=today)
    .sort((a,b)=>(b.date+(b.hora||'')).localeCompare(a.date+(a.hora||'')));
  const coverage=brEl('coverage');
  coverage.innerHTML=`<span>${liga?brCompetition(liga,year):'Todas las ligas'} · ${games.length} partidos oficiales${brState.month?" · Últimos 30 días":""}</span>`;
  if(!loading&&!error){
    const months=brMonths(year,brState.month);
    const entries=months.map(m=>gameMonths.get(m)).filter(Boolean);
    const times=entries.map(e=>e.updatedAt).filter(Number.isFinite);
    const stamp=document.createElement('span');
    const display=t=>new Date(t).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'});
    stamp.textContent=times.length?'Última actualización · '+display(Math.max(...times)):'';
    if(entries.some(e=>e.stale))stamp.textContent+=' · Datos en caché';
    stamp.title=months.map(m=>m+' · '+(gameMonths.get(m)?.updatedAt?display(gameMonths.get(m).updatedAt):'Sin hora')).join('\n');
    coverage.append(stamp);
    if(isAdmin()&&months.length){
      const controls=document.createElement('div'),select=document.createElement('select'),button=document.createElement('button');
      controls.className='admin-only-tab';select.className='form-input';select.style.width='auto';select.setAttribute('aria-label','Mes que actualizar');
      for(const m of months.reverse())select.add(new Option(m,m));
      button.type='button';button.className='br-edit';button.textContent='Actualizar mes';
      button.onclick=async()=>{
        if(!isAdmin()||button.disabled)return;
        button.disabled=true;button.textContent='Actualizando…';
        try{await radarRefreshMonths(select.value)}finally{button.disabled=false;button.textContent='Actualizar mes'}
      };
      controls.append(select,button);coverage.append(controls);
    }
  }
  if(loading)coverage.append('Consultando actas…');
  else if(error){
    if(error)coverage.append('No se pudo completar la consulta.');
    const btn=document.createElement('button');btn.className='br-link';btn.textContent='Reintentar';
    btn.onclick=()=>brLoad(true);coverage.append(btn);
  }
  brRows=brAggregate(games,teams,+brEl('span').value,+brEl('min').value);
  const metrics=teams?[['win','% de victorias'],['pts','Puntos a favor'],['diff','Diferencia media']]:[['pts','Puntos'],['reb','Rebotes'],['ast','Asistencias']];
  const box=brEl('leaders');box.replaceChildren();
  for(const [key,label] of metrics){
    const leader=brRows.filter(r=>Number.isFinite(r[key])).sort((a,b)=>b[key]-a[key]||b.pj-a.pj||a.name.localeCompare(b.name))[0];
    if(!leader)continue;
    const b=document.createElement('button');b.className='br-leader';b.type='button';
    b.innerHTML=`<span class="br-kicker">${label}</span><strong>${brVal(leader[key])}${key==='win'?'%':''}</strong>
      <span class="br-portrait">${teams?teamLogoHtml(leader.name,'lg',year):brPhoto(leader.name)}</span>
      <b>${mEsc(leader.name)}</b><span class="br-caption">${teams?leader.wins+' victorias':brClub(leader.team,year)} · ${leader.pj} PJ</span>`;
    b.onclick=()=>teams?showTeamPage(leader.name):showPlayerPage(leader.name);box.append(b);
  }
  brEl('ranking-title').textContent=teams?'Ranking de equipos':'Ranking de jugadores';
  brEl('query').placeholder=teams?'Buscar equipo':'Jugador o equipo';
  brEl('note').textContent=teams?'Medias por partido. La racha empieza en el partido más reciente del filtro. V indica victoria y D, derrota.':'Medias por partido jugado y club. Se excluyen los ausentes. Un guion indica que falta el dato.';
  brFilter();
}
function brFilter(){
  radarStopPager("rankings");
  const root=brEl('results'),teams=brSection==='teams',cols=teams?brTeamCols:brPlayerCols;
  const q=normText(brEl('query').value.trim());
  const rows=brRows.slice().sort((a,b)=>{
    const x=a[brSort],y=b[brSort];
    if(x==null||y==null)return (x==null)-(y==null);
    return (brDesc?y-x:x-y)||b.pj-a.pj||a.name.localeCompare(b.name,'es');
  }).map((r,i)=>({...r,pos:i+1})).filter(r=>!q||normText(r.name+' '+r.team).includes(q));
  root.replaceChildren();
  if(!rows.length){
    const message=document.createElement('div');message.className='empty';
    message.textContent=brState.loading?'Cargando…':q?'No hay coincidencias.':brState.more?'No hay registros con estos filtros entre las actas cargadas.':'Sin actas para estos filtros. Prueba otra competición o consulta Mercado.';
    root.append(message);return;
  }
  const table=document.createElement('table'),head=table.createTHead().insertRow(),body=table.createTBody();
  head.innerHTML='<th>#</th><th>'+(teams?'Equipo':'Jugador')+'</th>';
  for(const [key,label] of Object.entries(cols)){
    const th=document.createElement('th'),b=document.createElement('button');b.textContent=label;
    if(key===brSort){th.setAttribute('aria-sort',brDesc?'descending':'ascending');b.textContent+=brDesc?' ↓':' ↑'}
    b.onclick=()=>{brDesc=key===brSort?!brDesc:true;brSort=key;brFilter()};th.append(b);head.append(th);
  }
  root.append(table);
  function show(from,to){
    for(const r of rows.slice(from,to)){
      const tr=body.insertRow(),btn=document.createElement('button');
      tr.insertCell().textContent=r.pos;btn.className='br-who';
      btn.innerHTML=`${teams?teamLogoHtml(r.name,'',brState.year):brPhoto(r.name)}<span><b>${mEsc(r.name)}</b><small>${teams?(r.comp?brCompetition(r.comp,brState.year):'Varias ligas'):brClub(r.team,brState.year)}</small></span>`;
      btn.onclick=()=>teams?showTeamPage(r.name):showPlayerPage(r.name);tr.insertCell().append(btn);
      for(const k of Object.keys(cols)){
        const c=tr.insertCell();if(k===brSort)c.className='br-selected';
        c.textContent=k==='run'?(r.run>0?'V':'D')+Math.abs(r.run):k==='pj'||k==='wins'?r[k]:brVal(r[k])+(k==='win'?'%':'');
      }
    }
  }
  show(0,40);
  radarScrollPager({key:'rankings',view:'stats',host:root,shown:Math.min(40,rows.length),total:rows.length,step:40,label:'puestos',
    append:(from,to)=>show(from,to)});
  root.scrollTop=0;
}
function renderKPIs(){
  const filter=getFilteredTeams(),ok=t=>t&&t!=='—'&&!isNonTeam(t)&&(!filter||filter.has(t));
  const inside=m=>!filter||[m.origen,m.destino].some(t=>String(t||'').split(',').some(n=>ok(n.trim())));
  const roster=Object.entries(ROSTERS).filter(([club])=>ok(club)).flatMap(([,list])=>list).filter(p=>!p.isCoach&&!/^DT/i.test(p.c||''));
  const kpis=[['Movimientos',activeMovements().filter(inside).length],['Rumores',rumors.filter(inside).length],['Fichas en plantilla',roster.length],['Fin u opción en '+getCurrentSeasonEndYear(),roster.filter(brExpiring).length]];
  byRadarId('dashboard-kpis').innerHTML=kpis.map(([key,n])=>`<div class="br-kpi"><small>${key}</small><strong>${n.toLocaleString('es-ES')}</strong></div>`).join('');
}

function renderWidgetDonut() {
  const el = document.getElementById('widget-donut');
  if (!el) return;
  const filteredTeams = getFilteredTeams();
  const TIPOS = [
    { key:'Alta',      color:'var(--c-green)', label:'Altas' },
    { key:'Baja',      color:'var(--c-red)', label:'Bajas' },
    { key:'Renovación',color:'var(--c-blue)', label:'Renovaciones' },
    { key:'Traspaso',  color:'var(--brand-purple)', label:'Traspasos' },
    { key:'Cesión',    color:'var(--c-amber)', label:'Cesiones' },
    { key:'Retorno cesión', color:'var(--c-gray)', label:'Retornos de cesión' },
  ];
  const counts = TIPOS.map(t => ({
    ...t,
    val: activeMovements().filter(m => m.tipo === t.key && (!filteredTeams || filteredTeams.has(m.origen) || filteredTeams.has(m.destino))).length
  })).filter(t => t.val > 0);

  if (!counts.length) {
    el.innerHTML = '<div style="color:var(--text-sub); font-size:13px; text-align:center; padding:1rem;">Sin datos</div>';
    return;
  }

  const total = counts.reduce((s, t) => s + t.val, 0);
  const R = 48, CX = 56, CY = 56, STROKE = 16;
  const circumference = 2 * Math.PI * R;
  let offset = 0;
  const segments = counts.map(t => {
    const frac = t.val / total;
    const dash = frac * circumference;
    const gap = circumference - dash;
    const seg = { ...t, frac, dash, gap, offset };
    offset += dash;
    return seg;
  });

  const svgSegments = segments.map(s => `
    <circle cx="${CX}" cy="${CY}" r="${R}" fill="none"
      stroke="${s.color}" stroke-width="${STROKE}"
      stroke-dasharray="${s.dash} ${s.gap}"
      stroke-dashoffset="${-s.offset + circumference * 0.25}"
      opacity="0.9"/>
  `).join('');

  el.innerHTML = `<div class="donut-wrap" style="gap:24px;">
    <svg class="donut-svg" width="112" height="112" viewBox="0 0 112 112">
      <circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="var(--border)" stroke-width="${STROKE}"/>
      ${svgSegments}
      <text x="${CX}" y="${CY+6}" text-anchor="middle" font-size="18" font-weight="800" fill="var(--text-main)">${total}</text>
    </svg>
    <div class="donut-legend" style="gap:8px;">
      ${counts.map(t => `
        <div class="donut-item" style="font-size:14px;">
          <div class="donut-dot" style="background:${t.color}; width:12px; height:12px; border-radius:4px;"></div>
          <span class="donut-label">${t.label}</span>
          <span class="donut-val" style="font-size:15px;">${t.val}</span>
        </div>`).join('')}
    </div>
  </div>`;
}

function selectPodio(btn) {
  document.querySelectorAll('.podio-tab-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  currentPodio = btn.dataset.podio;
  renderWidgetPodio();
}

function renderWidgetPodio() {
  const el = document.getElementById('widget-podio');
  if (!el) return;
  const filteredTeams = getFilteredTeams();
  const medals = ['🥇','🥈','🥉'];

  let data = [];
  if (currentPodio === 'gasto' && !isPremiumUser()) {
    el.innerHTML = `<div style="padding:0.75rem;">${salaryGateHtml('El ranking de gasto salarial es solo para usuarios premium')}</div>`;
    return;
  }
  if (currentPodio === 'gasto') {
    const teamGasto = {};
    activeMovements().forEach(m => {
      if (!m.salario) return;
      const team = m.destino && m.destino !== '—' ? m.destino : m.origen;
      if (!team || team === '—') return;
      if (filteredTeams && !filteredTeams.has(team)) return;
      teamGasto[team] = (teamGasto[team] || 0) + _parseSalary(m.salario);
    });
    data = Object.entries(teamGasto).sort((a,b)=>b[1]-a[1]).slice(0,3)
      .map(([name, val]) => ({ name, display: _formatSalary(val) + ' €', color: 'var(--c-green-bg)', textColor: 'var(--c-green)' }));
  } else if (currentPodio === 'movs') {
    const teamMovs = {};
    activeMovements().forEach(m => {
      new Set([m.origen, m.destino]).forEach(t => {
        if (!t || t === '—') return;
        if (filteredTeams && !filteredTeams.has(t)) return;
        teamMovs[t] = (teamMovs[t] || 0) + 1;
      });
    });
    data = Object.entries(teamMovs).sort((a,b)=>b[1]-a[1]).slice(0,3)
      .map(([name, val]) => ({ name, display: val + ' movs', color: 'var(--c-blue-bg)', textColor: 'var(--c-blue)' }));
  } else {
    const teamRum = {};
    rumors.forEach(r => {
      [r.origen, r.destino].forEach(t => {
        t.split(',').map(x=>x.trim()).forEach(team => {
          if (!team || team === '—') return;
          if (filteredTeams && !filteredTeams.has(team)) return;
          teamRum[team] = (teamRum[team] || 0) + 1;
        });
      });
    });
    data = Object.entries(teamRum).sort((a,b)=>b[1]-a[1]).slice(0,3)
      .map(([name, val]) => ({ name, display: val + ' rumores', color: 'var(--c-amber-bg)', textColor: 'var(--c-amber)' }));
  }

  if (!data.length) {
    el.innerHTML = '<div style="color:var(--text-sub); font-size:12px; text-align:center; padding:0.75rem;">Sin datos suficientes</div>';
    return;
  }

  el.innerHTML = data.map((d, i) => `
    <div class="podio-row" style="padding: 12px 16px; margin-bottom: 8px;">
      <span class="podio-medal" style="font-size: 20px;">${medals[i]}</span>
      <div style="display:flex; align-items:center; gap:10px; flex:1; min-width:0;">
        ${teamLogoHtml(d.name, 'sm')}
        <span class="podio-name" style="font-size: 15px;">${d.name}</span>
      </div>
      <span class="podio-val" style="font-size: 14px; padding: 4px 10px; background:${d.color}; color:${d.textColor};">${d.display}</span>
    </div>
  `).join('');
}

function renderQuickComp() {
  const el = document.getElementById('widget-quick-comp');
  if (!el) return;
  const ta = document.getElementById('qc-team-a').value;
  const tb = document.getElementById('qc-team-b').value;
  if (!ta || !tb || ta === tb) {
    el.innerHTML = '<div style="color:var(--text-sub); font-size:12px; text-align:center; padding:0.5rem;">Selecciona dos equipos distintos para comparar</div>';
    return;
  }

  const filteredTeams = getFilteredTeams();
  const statsFor = (team) => {
    const movs = activeMovements().filter(m => m.origen === team || m.destino === team);
    const rums = rumors.filter(r => r.origen.split(',').map(x=>x.trim()).includes(team) || r.destino.split(',').map(x=>x.trim()).includes(team));
    const roster = (ROSTERS[team] || []);
    const expiring = roster.filter(brExpiring).length;
    // El salario de un movimiento es el nuevo contrato en el equipo DESTINO,
    // no en el origen (ver getPlayerSalaryAtTeam), así que solo contamos aquí
    // los movimientos donde "team" es el destino.
    const gasto = !isPremiumUser()?0:movs.reduce((s, m) => s + (m.destino === team ? _parseSalary(m.salario||'') : 0), 0);
    return { movs: movs.length, rums: rums.length, roster: roster.length, expiring, gasto };
  };

  const a = statsFor(ta), b = statsFor(tb);

  const rows = [
    { label: 'Movimientos', va: a.movs, vb: b.movs, fmt: v => v },
    { label: 'Rumores', va: a.rums, vb: b.rums, fmt: v => v },
    { label: 'Plantilla', va: a.roster, vb: b.roster, fmt: v => v + ' jugs' },
    { label: 'Fin u opción en '+getCurrentSeasonEndYear(), va: a.expiring, vb: b.expiring, fmt: v => v, invertWin: true },
    { label: 'Inversión', va: a.gasto, vb: b.gasto, fmt: v => v > 0 ? maskSalary(_formatSalary(v) + '€') : '—' },
  ];

  el.innerHTML = `<div class="quick-comp-stats" style="gap:10px;">
    <div class="qcs-row" style="margin-bottom:8px;">
      <div style="text-align:right; font-size:14px; font-weight:800; display:flex; align-items:center; justify-content:flex-end; gap:8px;">${teamLogoHtml(ta,'sm')} <span style="color:var(--text-main)">${ta}</span></div>
      <div></div>
      <div style="font-size:14px; font-weight:800; display:flex; align-items:center; gap:8px;">${teamLogoHtml(tb,'sm')} <span style="color:var(--text-main)">${tb}</span></div>
    </div>
    ${rows.map(r => {
      const isInversion = r.label === 'Inversión' && !isPremiumUser();
      const aWins = !isInversion && (r.invertWin ? r.va < r.vb : r.va > r.vb);
      const bWins = !isInversion && (r.invertWin ? r.vb < r.va : r.vb > r.va);
      const tie = isInversion || r.va === r.vb;
      return `<div class="qcs-row" style="font-size: 15px; background: var(--bg-app); padding: 8px 12px; border-radius: 8px;">
        <div class="qcs-val-a ${tie?'':aWins?'win':'lose'}">${r.fmt(r.va)}</div>
        <div class="qcs-label" style="font-size: 12px; font-weight: 700;">${r.label}</div>
        <div class="qcs-val-b ${tie?'':bWins?'win':'lose'}">${r.fmt(r.vb)}</div>
      </div>`;
    }).join('')}
  </div>`;
}

function toggleQuickComp() {
  const content = document.getElementById('qc-content');
  const chevron = document.getElementById('qc-chevron');
  if (content.style.display === 'none') {
    content.style.display = 'block';
    chevron.style.transform = 'rotate(180deg)';
  } else {
    content.style.display = 'none';
    chevron.style.transform = 'rotate(0deg)';
  }
}

function renderChart() {
  const el = document.getElementById('chart-container');
  if (currentChart === 'actividad') renderChartActividad(el);
  else if (currentChart === 'tipos') renderChartTipos(el);
  else if (currentChart === 'rumores') renderChartRumores(el);
  else if (currentChart === 'expirantes') renderChartExpirantes(el);
  else if (currentChart === 'salarios') renderChartSalarios(el);
  else if (currentChart === 'top_jugadores') renderChartTopJugadores(el);
}

function buildBarChart(data, colorFn) {
  const max = Math.max(...data.map(d => d.val), 1);
  return `<div class="bar-chart">` + data.map(d => {
    const pct = Math.round((d.val / max) * 100);
    return `<div class="bar-row">
      <div class="bar-header">
        <div class="bar-label" title="${d.label}">${teamLogoHtml(d.label, 'sm')} ${d.label}</div>
        <div class="bar-val">${d.val > 0 ? d.val : ''}</div>
      </div>
      <div class="bar-track">
        <div class="bar-fill" style="width:${pct}%; background:${colorFn(d, pct)}; opacity:0.9;"></div>
      </div>
    </div>`;
  }).join('') + `</div>`;
}

function getLigaLabel() {
  const sel = document.getElementById('stats-liga');
  return sel && sel.value ? ` — ${sel.value}` : '';
}

function buildVerticalBarChart(data, opts) {
  opts = opts || {};
  const rv = (v, d, i) => typeof v === 'function' ? v(d, i) : v;
  const max = Math.max(...data.map(d => d.val), 1);
  const barHeight = opts.barHeight || 140;
  const bars = data.map((d, i) => {
    const pct = Math.round((d.val / max) * 100);
    const fillBg = opts.fillColor ? rv(opts.fillColor, d, i) : '';
    const valColor = opts.valColor ? rv(opts.valColor, d, i) : '';
    const valBg = opts.valBg ? rv(opts.valBg, d, i) : '';
    const clickable = !!opts.onClick;
    const onclickAttr = clickable ? ` onclick="${rv(opts.onClick, d, i)}"` : '';
    const titleAttr = (opts.title ? rv(opts.title, d, i) : d.label + (d.val ? ' — ' + d.val : '')).toString().replace(/"/g, '&quot;');
    const displayVal = opts.display ? rv(opts.display, d, i) : (d.val > 0 ? d.val : '');
    const logoHtml = opts.logo ? rv(opts.logo, d, i) : teamLogoHtml(d.label, 'lg');
    const nameHtml = opts.nameLabel ? rv(opts.nameLabel, d, i) : `<span class="v-bar-team-name">${d.label}</span>`;
    const badgeHtml = opts.badge ? rv(opts.badge, d, i) : '';
    return `<div class="v-bar-col"${onclickAttr} style="${clickable ? 'cursor:pointer;' : ''}" title="${titleAttr}">
      ${badgeHtml}
      <div class="v-bar-val" style="${valColor ? `color:${valColor};` : ''}${valBg ? `background:${valBg};` : ''}">${displayVal}</div>
      <div class="v-bar-track" style="height:${barHeight}px;">
        <div class="v-bar-fill" style="height:${pct}%;${fillBg ? `background:${fillBg};` : ''}"></div>
      </div>
      <div class="v-bar-label">
        ${logoHtml}
        ${nameHtml}
      </div>
    </div>`;
  }).join('');
  return `<div class="vertical-chart-wrap"><div class="vertical-bar-chart">${bars}</div></div>`;
}

function renderChartActividad(el) {
  const filteredTeams = getChartFilteredTeams();
  const counts = {};
  const details = {};
  activeMovements().forEach(m => {
    new Set([m.origen, m.destino]).forEach(t => {
      if (!t || t === '—') return;
      if (filteredTeams && !filteredTeams.has(t)) return;
      counts[t] = (counts[t] || 0) + 1;
      if (!details[t]) details[t] = [];
      details[t].push(m);
    });
  });
  window._actividadTeamDetails = details;
  const data = Object.entries(counts).map(([label, val]) => ({ label, val }))
    .sort((a, b) => b.val - a.val).slice(0, 20);
  if (!data.length) { el.innerHTML = '<div class="empty">Sin datos de movimientos para esta liga</div>'; return; }
  const chartHtml = buildVerticalBarChart(data, {
    fillColor: () => `var(--brand-orange)`,
    valColor: 'var(--c-blue)',
    valBg: 'var(--c-blue-bg)',
    onClick: d => `openTeamMovsDetail('${d.label.replace(/'/g,"\\'")}')`,
    title: d => `Ver movimientos de ${d.label}`
  });
  el.innerHTML = `<div class="chart-card"><h4>Equipos con más actividad en el mercado${getChartLigaLabel()}</h4>${chartHtml}</div>`;
}

function renderChartTipos(el) {
  const filteredTeams = getChartFilteredTeams();
  const tipos = ['Alta', 'Baja', 'Renovación', 'Cesión'];
  const cols = { Alta: 'var(--c-green)', Baja: 'var(--c-red)', Renovación: 'var(--c-blue)', Cesión: 'var(--c-amber)' };
  const colsLight = { Alta: 'var(--c-green-bg)', Baja: 'var(--c-red-bg)', Renovación: 'var(--c-blue-bg)', Cesión: 'var(--c-amber-bg)' };
  const data = tipos.map(t => ({
    label: t,
    val: activeMovements().filter(m => {
      if (m.tipo !== t) return false;
      if (!filteredTeams) return true;
      return filteredTeams.has(m.origen) || filteredTeams.has(m.destino);
    }).length
  }));
  const chartHtml = buildVerticalBarChart(data, {
    fillColor: d => `${cols[d.label]}`,
    valColor: d => cols[d.label],
    valBg: d => colsLight[d.label],
    logo: () => '',
    nameLabel: d => `<span class="v-bar-team-name" style="font-weight:800;">${d.label}</span>`
  });
  el.innerHTML = `<div class="chart-card"><h4>Movimientos por tipo${getChartLigaLabel()}</h4>${chartHtml}</div>`;
}

function renderChartRumores(el) {
  const filteredTeams = getChartFilteredTeams();
  const counts = {};
  const details = {};
  rumors.forEach(r => {
    [r.origen, r.destino].forEach(t => {
      t.split(',').map(x => x.trim()).forEach(team => {
        if (!team || team === '—') return;
        if (filteredTeams && !filteredTeams.has(team)) return;
        counts[team] = (counts[team] || 0) + 1;
        if (!details[team]) details[team] = [];
        details[team].push(r);
      });
    });
  });
  window._rumoresTeamDetails = details;
  const data = Object.entries(counts).map(([label, val]) => ({ label, val })).sort((a, b) => b.val - a.val).slice(0, 20);
  if (!data.length) { el.innerHTML = '<div class="empty">Sin rumores para esta liga</div>'; return; }
  const chartHtml = buildVerticalBarChart(data, {
    fillColor: () => `var(--brand-orange)`,
    valColor: 'var(--c-amber)',
    valBg: 'var(--c-amber-bg)',
    onClick: d => `openTeamRumorsDetail('${d.label.replace(/'/g,"\\'")}')`,
    title: d => `Ver rumores de ${d.label}`
  });
  el.innerHTML = `<div class="chart-card"><h4>Equipos con más rumores vinculados${getChartLigaLabel()}</h4>${chartHtml}</div>`;
}

function renderChartExpirantes(el) {
  const filteredTeams = getChartFilteredTeams();
  const counts = {};
  const details = {};
  Object.entries(ROSTERS).forEach(([team, players]) => {
    if (filteredTeams && !filteredTeams.has(team)) return;
    const exp = players.filter(brExpiring);
    if (exp.length > 0) {
      counts[team] = exp.length;
      details[team] = exp;
    }
  });
  window._expirantesTeamDetails = details;
  const data = Object.entries(counts).map(([label, val]) => ({ label, val })).sort((a, b) => b.val - a.val);
  if (!data.length) { el.innerHTML = '<div class="empty">Sin datos para esta liga</div>'; return; }
  const chartHtml = buildVerticalBarChart(data, {
    fillColor: () => `var(--brand-orange)`,
    valColor: 'var(--c-amber)',
    valBg: 'var(--c-amber-bg)',
    onClick: d => `openTeamExpirantesDetail('${d.label.replace(/'/g,"\\'")}')`,
    title: d => `Ver jugadores con contrato expirante de ${d.label}`
  });
  el.innerHTML = `<div class="chart-card"><h4>Fin de contrato u opción en ${getCurrentSeasonEndYear()}${getChartLigaLabel()}</h4>${chartHtml}</div>`;
}

function openTeamExpirantesDetail(team) {
  const list = (window._expirantesTeamDetails && window._expirantesTeamDetails[team]) || [];

  document.getElementById('ted-team').innerHTML = `${teamLogoHtml(team, 'sm')} ${team}`;
  document.getElementById('ted-count').textContent = list.length + (list.length === 1 ? ' jugador' : ' jugadores');

  if (!list.length) {
    document.getElementById('ted-rows').innerHTML = `<div class="empty" style="padding:1.5rem;">Sin contratos expirantes registrados.</div>`;
  } else {
    document.getElementById('ted-rows').innerHTML = list.map((p, i) => `
      <div style="display:flex; align-items:center; gap:10px; padding:10px 14px; ${i>0?'border-top:1px solid var(--border);':''}">
        <div style="width:26px; height:26px; border-radius:7px; display:flex; align-items:center; justify-content:center; flex-shrink:0; background:var(--c-amber-bg); color:var(--c-amber);">⏳</div>
        <div style="flex:1; cursor:pointer;" onclick="closeModal('modal-team-expirantes-detail'); showPlayerPage('${p.n.replace(/'/g,"\\'")}')">
          <div style="font-weight:700; font-size:15px; color:var(--text-main);">${p.n}</div>
          <div style="font-size:11px; color:var(--text-sub);">${p.c || '—'}</div>
        </div>
      </div>
    `).join('');
  }

  openModal('modal-team-expirantes-detail');
}

function toggleSalaryYear(val, checked) {
  let cur = window.currentSalaryYears.slice();
  if (val === 'movimientos') {
    cur = checked ? ['movimientos'] : [];
  } else {
    cur = cur.filter(v => v !== 'movimientos'); // "Últimos Movs." es exclusivo
    if (checked) { if (!cur.includes(val)) cur.push(val); }
    else { cur = cur.filter(v => v !== val); }
  }
  if (cur.length === 0) cur = ['movimientos'];
  window.currentSalaryYears = cur;
  renderChartSalarios(document.getElementById('chart-container'));
}

function toggleSalarySeasonDropdown(ev) {
  ev.stopPropagation();
  const dd = document.getElementById('salary-season-dropdown');
  if (!dd) return;
  const isOpen = dd.style.display === 'block';
  dd.style.display = isOpen ? 'none' : 'block';
  if (!isOpen) {
    const closeOnce = (e) => {
      if (!dd.contains(e.target) && e.target.id !== 'salary-season-btn') {
        dd.style.display = 'none';
        document.removeEventListener('click', closeOnce);
      }
    };
    setTimeout(()=>document.addEventListener('click', closeOnce), 10);
  }
}

function collectSalaryEntries(selectedYears, liga) {
  const isMovimientosMode = selectedYears.includes('movimientos');
  const entries = []; // { team, jugador, val, display, temporadaLabel }

  if (!isMovimientosMode) {
    const targetYears = selectedYears.map(y => parseInt(y)).filter(y => !isNaN(y));
    const careerData = getCareerData();

    targetYears.forEach(targetYear => {
      const processedPlayers = new Set(); // por temporada, para no duplicar el mismo jugador/equipo

      // 1. Prioridad: Buscar el salario exacto en la Trayectoria
      Object.entries(careerData).forEach(([playerName, stints]) => {
        stints.forEach(stint => {
          if (!stint.salario && (!stint.salarios || Object.keys(stint.salarios).length === 0)) return;

          const from = stint.from || 1990;
          const to = stint.to || 2099;

          if (targetYear >= from && targetYear <= to) {
            const t = stint.team;
            // Filtramos por la/s competición/es del equipo EN ESA TEMPORADA
            // (usando su historial), no por sus competiciones actuales.
            if (liga && !getTeamCompsForYear(t, targetYear).includes(liga)) return;

            let salToUse = null;
            if (stint.salarios) {
              // Recorremos todas las claves de temporada guardadas y usamos parseSeasonEndYear
              // para reconocer el año de fin sin importar el formato ("2020-21", "2020-2021",
              // "2020/21", "21", etc.). Así no dependemos de que el texto coincida exactamente.
              const matchedKey = Object.keys(stint.salarios).find(k =>
                k.toLowerCase() !== 'general' && parseSeasonEndYear(k) === targetYear
              );
              if (matchedKey) {
                salToUse = stint.salarios[matchedKey];
              } else if (stint.salarios["General"]) {
                salToUse = stint.salarios["General"];
              }
            } else if (stint.salario) {
              salToUse = stint.salario;
            }

            if (salToUse) {
              const val = _parseSalary(salToUse);
              const jugador = resolvePlayerDisplayName(playerName, stint);
              entries.push({ team: t, jugador, val, display: _formatSalary(val), temporadaLabel: `${targetYear-1}-${targetYear}` });
              processedPlayers.add(playerName.toLowerCase());
            }
          }
        });
      });

      // 2. Si no estaba en la Trayectoria, leemos los Movimientos Oficiales
      activeMovements().forEach(m => {
        if (!m.salario) return;
        if (processedPlayers.has(m.jugador.toLowerCase())) return;

        const team = m.destino && m.destino !== '—' ? m.destino : m.origen;
        if (!team || team === '—') return;

        let startYear = 2027;
        let endYear = 2027;
        if (m.contrato) {
          const yearMatch = m.contrato.match(/20\d{2}/);
          if (yearMatch) {
            endYear = parseInt(yearMatch[0]);
            if (endYear < 2027) startYear = endYear;
          }
          if (m.contrato.includes('+1') || m.contrato.includes('+ 1')) endYear += 1;
          else if (m.contrato.includes('+2') || m.contrato.includes('+ 2')) endYear += 2;
        }

        if (targetYear >= startYear && targetYear <= endYear) {
          team.split(',').map(t=>t.trim()).forEach(t => {
            if (liga && !getTeamCompsForYear(t, targetYear).includes(liga)) return;
            const val = _parseSalary(m.salario);
            entries.push({ team: t, jugador: m.jugador, val, display: _formatSalary(val), temporadaLabel: `${targetYear-1}-${targetYear}` });
          });
          processedPlayers.add(m.jugador.toLowerCase());
        }
      });
    });

  } else {
    // "Últimos Movimientos": no hay una temporada concreta seleccionada,
    // así que usamos las competiciones ACTUALES de cada equipo.
    activeMovements().forEach(m => {
      if (!m.salario) return;
      const team = m.destino && m.destino !== '—' ? m.destino : m.origen;
      if (!team || team === '—') return;
      team.split(',').map(t=>t.trim()).forEach(t => {
        if (liga && !(TEAM_COMPETITIONS[t] || []).includes(liga)) return;
        const val = _parseSalary(m.salario);
        entries.push({ team: t, jugador: m.jugador, val, display: _formatSalary(val), temporadaLabel: 'Últ. mov.' });
      });
    });
  }

  return entries;
}

function renderChartSalarios(el) {
  if (!el) return;
  if (!isPremiumUser()) { el.innerHTML = salaryGateHtml('El gráfico de inversión salarial es solo para usuarios premium'); return; }
  const liga = document.getElementById('stats-liga') ? document.getElementById('stats-liga').value : '';
  // Parsear salario (acepta "1.5M", "800k", etc.)
  const parseSalary = s => {
    if (!s) return 0;
    s = s.toString().replace(/,/g,'').replace(/\s/g,'').toUpperCase();
    if (s.endsWith('M')) return parseFloat(s) * 1_000_000;
    if (s.endsWith('K')) return parseFloat(s) * 1_000;
    return parseFloat(s) || 0;
  };
  const formatSalary = n => {
    if (n >= 1_000_000) return (n/1_000_000).toFixed(1) + 'M';
    if (n >= 1_000) return Math.round(n/1_000) + 'K';
    return n.toString();
  };

  const selectedYears = (window.currentSalaryYears && window.currentSalaryYears.length) ? window.currentSalaryYears : ['movimientos'];
  const isMovimientosMode = selectedYears.includes('movimientos');

  const entries = collectSalaryEntries(selectedYears, liga);
  const teamSalary = {};
  // teamDetails[equipo] = [{ jugador, salario, val, temporada }]
  const teamDetails = {};
  entries.forEach(e => {
    teamSalary[e.team] = (teamSalary[e.team] || 0) + e.val;
    if (!teamDetails[e.team]) teamDetails[e.team] = [];
    teamDetails[e.team].push({ jugador: e.jugador, val: e.val, salDisplay: e.display, temporadaLabel: e.temporadaLabel });
  });

  const data = Object.entries(teamSalary)
    .map(([label, val]) => ({ label, val, display: formatSalary(val) }))
    .filter(d => d.val > 0)
    .sort((a,b) => b.val - a.val)
    .slice(0, 20);

  // Guardamos el detalle calculado para que el modal lo pueda leer al hacer clic
  window._salaryTeamDetails = teamDetails;
  window._salarySelectedYearsLabel = isMovimientosMode
    ? 'Basado en los últimos movimientos registrados'
    : 'Temporadas: ' + selectedYears.map(y => `${y-1}-${y}`).join(', ');

  // Dropdown multi-selección de temporadas (2000-01 a 2029-30) + Últimos Movs.
  let seasonCheckboxes = '';
  for (let y = 2030; y >= 2000; y--) {
    const checked = selectedYears.includes(String(y)) || selectedYears.includes(y);
    seasonCheckboxes += `
      <label style="display:flex; align-items:center; gap:8px; padding:6px 10px; font-size:13px; cursor:pointer; border-radius:6px;" onmouseover="this.style.background='var(--bg-app)'" onmouseout="this.style.background='transparent'">
        <input type="checkbox" value="${y}" ${checked?'checked':''} onchange="toggleSalaryYear('${y}', this.checked)" style="cursor:pointer;">
        Temporada ${y-1}-${y}
      </label>`;
  }

  const movChecked = isMovimientosMode;
  const btnLabel = isMovimientosMode
    ? 'General: Últimos Movs.'
    : (selectedYears.length === 1 ? `Temporada ${selectedYears[0]-1}-${selectedYears[0]}` : `${selectedYears.length} temporadas seleccionadas`);

  let selectHtml = `
    <div style="position:relative; margin-left:auto;">
      <button id="salary-season-btn" onclick="toggleSalarySeasonDropdown(event)" type="button" style="height:32px; font-size:12px; padding:0 10px; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-main); outline:none; cursor:pointer; display:flex; align-items:center; gap:6px;">
        ${btnLabel}
        <svg width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"></path></svg>
      </button>
      <div id="salary-season-dropdown" style="display:none; position:absolute; right:0; top:38px; z-index:50; background:var(--bg-card); border:1px solid var(--border); border-radius:8px; box-shadow:0 8px 24px rgba(0,0,0,0.15); width:230px; max-height:320px; overflow-y:auto; padding:6px;">
        <label style="display:flex; align-items:center; gap:8px; padding:6px 10px; font-size:13px; cursor:pointer; border-radius:6px; font-weight:600; border-bottom:1px solid var(--border); margin-bottom:4px;" onmouseover="this.style.background='var(--bg-app)'" onmouseout="this.style.background='transparent'">
          <input type="checkbox" value="movimientos" ${movChecked?'checked':''} onchange="toggleSalaryYear('movimientos', this.checked)" style="cursor:pointer;">
          General: Últimos Movs.
        </label>
        ${seasonCheckboxes}
      </div>
    </div>
  `;

  if (!data.length) {
    el.innerHTML = `<div class="chart-card">
      <div style="display:flex; align-items:center; margin-bottom:1.25rem;">
        <h4 style="margin:0;">Inversión salarial por equipo${getChartLigaLabel()}</h4>
        ${selectHtml}
      </div>
      <div class="empty">No hay salarios registrados para esta selección.</div>
    </div>`;
    return;
  }

 const escFor = s => s.replace(/'/g,"\\'");
  const chartHtml = buildVerticalBarChart(data, {
    // Mismo estilo de degradado que el resto de gráficos de "Análisis
    // detallado" (verde, a juego con el color que ya usa esta pestaña en el
    // resto de sus elementos — valor, total, Top Jugadores...). Antes esta
    // pestaña construía las barras a mano y no fijaba ningún degradado
    // propio, así que dependía de lo que hubiera por defecto en el CSS en
    // vez de tenerlo definido explícitamente aquí como las demás.
    fillColor: () => `var(--c-green)`,
    valColor: 'var(--c-green)',
    valBg: 'var(--c-green-bg)',
    display: d => d.display,
    onClick: d => `openSalaryDetail('${escFor(d.label)}')`,
    title: d => `Ver desglose de ${d.label}`
  });

  const totalSalary = data.reduce((s,d)=>s+d.val,0);
  el.innerHTML = `<div class="chart-card">
    <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:1.25rem;">
      <h4 style="margin:0; width:100%;">Inversión salarial${getChartLigaLabel()} <span style="font-size:13px;font-weight:400;color:var(--text-sub);margin-left:8px;">Total: ${formatSalary(totalSalary)}</span></h4>
      ${selectHtml}
    </div>
    ${chartHtml}
  </div>`;
}

function toggleTopSalaryYear(val, checked) {
  let cur = window.currentTopSalaryYears.slice();
  if (val === 'movimientos') {
    cur = checked ? ['movimientos'] : [];
  } else {
    cur = cur.filter(v => v !== 'movimientos'); // "Últimos Movs." es exclusivo
    if (checked) { if (!cur.includes(val)) cur.push(val); }
    else { cur = cur.filter(v => v !== val); }
  }
  if (cur.length === 0) cur = ['movimientos'];
  window.currentTopSalaryYears = cur;
  renderChartTopJugadores(document.getElementById('chart-container'));
}

function toggleTopSalarySeasonDropdown(ev) {
  ev.stopPropagation();
  const dd = document.getElementById('top-salary-season-dropdown');
  if (!dd) return;
  const isOpen = dd.style.display === 'block';
  dd.style.display = isOpen ? 'none' : 'block';
  if (!isOpen) {
    const closeOnce = (e) => {
      if (!dd.contains(e.target) && e.target.id !== 'top-salary-season-btn') {
        dd.style.display = 'none';
        document.removeEventListener('click', closeOnce);
      }
    };
    setTimeout(()=>document.addEventListener('click', closeOnce), 10);
  }
}

function renderChartTopJugadores(el) {
  if (!isPremiumUser()) { el.innerHTML = salaryGateHtml('El ranking de Top Jugadores por salario es solo para usuarios premium'); return; }
  const liga = document.getElementById('stats-liga') ? document.getElementById('stats-liga').value : '';
  const selectedYears = (window.currentTopSalaryYears && window.currentTopSalaryYears.length) ? window.currentTopSalaryYears : ['movimientos'];
  const isMovimientosMode = selectedYears.includes('movimientos');

  const entries = collectSalaryEntries(selectedYears, liga);

  // Nos quedamos con el salario más alto registrado por jugador dentro de la selección
  const byPlayer = {};
  entries.forEach(e => {
    const key = e.jugador.toLowerCase();
    if (!byPlayer[key] || e.val > byPlayer[key].val) {
      byPlayer[key] = { jugador: e.jugador, equipo: e.team, val: e.val, display: e.display, temporadaLabel: e.temporadaLabel };
    }
  });

  const data = Object.values(byPlayer).sort((a,b) => b.val - a.val).slice(0, 15);

  // Dropdown multi-selección de temporadas (2000-01 a 2029-30) + Últimos Movs.
  let seasonCheckboxes = '';
  for (let y = 2030; y >= 2000; y--) {
    const checked = selectedYears.includes(String(y)) || selectedYears.includes(y);
    seasonCheckboxes += `
      <label style="display:flex; align-items:center; gap:8px; padding:6px 10px; font-size:13px; cursor:pointer; border-radius:6px;" onmouseover="this.style.background='var(--bg-app)'" onmouseout="this.style.background='transparent'">
        <input type="checkbox" value="${y}" ${checked?'checked':''} onchange="toggleTopSalaryYear('${y}', this.checked)" style="cursor:pointer;">
        Temporada ${y-1}-${y}
      </label>`;
  }

  const movChecked = isMovimientosMode;
  const btnLabel = isMovimientosMode
    ? 'General: Últimos Movs.'
    : (selectedYears.length === 1 ? `Temporada ${selectedYears[0]-1}-${selectedYears[0]}` : `${selectedYears.length} temporadas seleccionadas`);

  const selectHtml = `
    <div style="position:relative; margin-left:auto;">
      <button id="top-salary-season-btn" onclick="toggleTopSalarySeasonDropdown(event)" type="button" style="height:32px; font-size:12px; padding:0 10px; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-main); outline:none; cursor:pointer; display:flex; align-items:center; gap:6px;">
        ${btnLabel}
        <svg width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"></path></svg>
      </button>
      <div id="top-salary-season-dropdown" style="display:none; position:absolute; right:0; top:38px; z-index:50; background:var(--bg-card); border:1px solid var(--border); border-radius:8px; box-shadow:0 8px 24px rgba(0,0,0,0.15); width:230px; max-height:320px; overflow-y:auto; padding:6px;">
        <label style="display:flex; align-items:center; gap:8px; padding:6px 10px; font-size:13px; cursor:pointer; border-radius:6px; font-weight:600; border-bottom:1px solid var(--border); margin-bottom:4px;" onmouseover="this.style.background='var(--bg-app)'" onmouseout="this.style.background='transparent'">
          <input type="checkbox" value="movimientos" ${movChecked?'checked':''} onchange="toggleTopSalaryYear('movimientos', this.checked)" style="cursor:pointer;">
          General: Últimos Movs.
        </label>
        ${seasonCheckboxes}
      </div>
    </div>
  `;

  if (!data.length) {
    el.innerHTML = `<div class="chart-card">
      <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:1.25rem;">
        <h4 style="margin:0;">Jugadores mejor pagados${getChartLigaLabel()}</h4>
        ${selectHtml}
      </div>
      <div class="empty">No hay salarios registrados para esta selección.</div>
    </div>`;
    return;
  }

  const chartHtml = buildVerticalBarChart(data, {
    fillColor: () => `var(--c-green)`,
    valColor: 'var(--c-green)',
    valBg: 'var(--c-green-bg)',
    display: d => d.display,
    logo: d => teamLogoHtml(d.equipo, 'lg'),
    nameLabel: d => `<span class="v-bar-team-name" title="${d.jugador}">${d.jugador}</span>`,
    title: d => `${d.jugador} — ${d.display}${d.temporadaLabel ? ' · ' + d.temporadaLabel : ''}`,
    onClick: d => `showPlayerPage('${d.jugador.replace(/'/g,"\\'")}')`,
    badge: (d, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `<span style="color:var(--text-sub);font-size:11px;font-weight:700;">${i+1}</span>`;
      return `<div style="font-size:15px; line-height:1;">${medal}</div>`;
    }
  });

  el.innerHTML = `<div class="chart-card">
    <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:1.5rem;">
      <h4 style="margin:0; width:100%;">Ranking: Contratos más altos${getChartLigaLabel()}</h4>
      ${selectHtml}
    </div>
    ${chartHtml}
  </div>`;
}

function openTeamMovsDetail(team) {
  const list = (window._actividadTeamDetails && window._actividadTeamDetails[team]) || [];
  const bcColors = { Alta:'var(--c-green)', Baja:'var(--c-red)', Renovación:'var(--c-blue)', Traspaso:'var(--c-purple)', 'Cesión':'var(--c-amber)' };
  const bcBg = { Alta:'var(--c-green-bg)', Baja:'var(--c-red-bg)', Renovación:'var(--c-blue-bg)', Traspaso:'var(--c-purple-bg)', 'Cesión':'var(--c-amber-bg)' };
  const bcEmoji=Object.fromEntries(['Alta','Baja','Renovación','Traspaso','Cesión','Retorno cesión'].map(t=>[t,radarMovementIcon(t)]));

  document.getElementById('tmd-team').innerHTML = `${teamLogoHtml(team, 'sm')} ${team}`;
  document.getElementById('tmd-count').textContent = list.length + (list.length === 1 ? ' movimiento' : ' movimientos');

  if (!list.length) {
    document.getElementById('tmd-rows').innerHTML = `<div class="empty" style="padding:1.5rem;">Sin movimientos registrados.</div>`;
  } else {
    document.getElementById('tmd-rows').innerHTML = list.map((m, i) => `
      <div style="display:flex; align-items:center; gap:10px; padding:10px 14px; ${i>0?'border-top:1px solid var(--border);':''}">
        <div style="width:26px; height:26px; border-radius:7px; display:flex; align-items:center; justify-content:center; flex-shrink:0; background:${bcBg[m.tipo]||'var(--c-gray-bg)'}; color:${bcColors[m.tipo]||'var(--c-gray)'};">${bcEmoji[m.tipo]||'•'}</div>
        <div style="flex:1; cursor:pointer;" onclick="closeModal('modal-team-movs-detail'); showPlayerPage('${m.jugador.replace(/'/g,"\\'")}')">
          <div style="font-weight:700; font-size:15px; color:var(--text-main);">${m.jugador}</div>
          <div style="font-size:11px; color:var(--text-sub);">${m.tipo}: ${m.origen} → ${m.destino} · ${m.fecha||'—'}${m.contrato && m.contrato!=='—' ? ' · '+m.contrato : ''}${m.salario ? ' · '+maskSalary(m.salario) : ''}</div>
        </div>
      </div>
    `).join('');
  }

  openModal('modal-team-movs-detail');
}

function openTeamRumorsDetail(team) {
  const list = (window._rumoresTeamDetails && window._rumoresTeamDetails[team]) || [];

  document.getElementById('trd-team').innerHTML = `${teamLogoHtml(team, 'sm')} ${team}`;
  document.getElementById('trd-count').textContent = list.length + (list.length === 1 ? ' rumor' : ' rumores');

  if (!list.length) {
    document.getElementById('trd-rows').innerHTML = `<div class="empty" style="padding:1.5rem;">Sin rumores registrados.</div>`;
  } else {
    document.getElementById('trd-rows').innerHTML = list.map((r, i) => `
      <div style="display:flex; align-items:center; gap:10px; padding:10px 14px; ${i>0?'border-top:1px solid var(--border);':''}">
        <div style="width:26px; height:26px; border-radius:7px; display:flex; align-items:center; justify-content:center; flex-shrink:0; background:var(--c-amber-bg); color:var(--c-amber);">💬</div>
        <div style="flex:1; cursor:pointer;" onclick="closeModal('modal-team-rumors-detail'); showPlayerPage('${r.jugador.replace(/'/g,"\\'")}')">
          <div style="font-weight:700; font-size:15px; color:var(--text-main);">${r.jugador}</div>
          <div style="font-size:11px; color:var(--text-sub);">${r.origen} → ${r.destino} · Fiabilidad: ${r.fiabilidad} · ${r.fecha||'—'}${r.fuente ? ' · '+r.fuente : ''}</div>
        </div>
      </div>
    `).join('');
  }

  openModal('modal-team-rumors-detail');
}

function openSalaryDetail(team) {
  if(!isPremiumUser())return;
  const details = (window._salaryTeamDetails && window._salaryTeamDetails[team]) || [];
  const sorted = details.slice().sort((a,b) => b.val - a.val);
  const total = sorted.reduce((s,d)=>s+d.val,0);
  const formatSalary = n => {
    if (n >= 1_000_000) return (n/1_000_000).toFixed(1) + 'M';
    if (n >= 1_000) return Math.round(n/1_000) + 'K';
    return n.toString();
  };

  document.getElementById('sd-team').innerHTML = `${teamLogoHtml(team, 'sm')} ${team}`;
  document.getElementById('sd-total').textContent = 'Total: ' + formatSalary(total);
  document.getElementById('sd-seasons').textContent = window._salarySelectedYearsLabel || '';

  if (!sorted.length) {
    document.getElementById('sd-rows').innerHTML = `<div class="empty" style="padding:1.5rem;">No hay jugadores con salario registrado para esta selección.</div>`;
  } else {
    document.getElementById('sd-rows').innerHTML = sorted.map((d, i) => `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 14px; ${i>0?'border-top:1px solid var(--border);':''}">
        <div style="display:flex; flex-direction:column;">
          <span style="font-weight:600; color:var(--text-main); cursor:pointer;" onclick="closeModal('modal-salary-detail'); showPlayerPage('${d.jugador.replace(/'/g,"\\'")}')">${d.jugador}</span>
          <span style="font-size:11px; color:var(--text-sub);">${d.temporadaLabel}</span>
        </div>
        <span style="font-weight:700; color:var(--c-green); white-space:nowrap;">${d.salDisplay}</span>
      </div>
    `).join('');
  }

  openModal('modal-salary-detail');
}

readyFeatures.add('graficos');
