@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

* { box-sizing: border-box; margin: 0; padding: 0; }
:root {
  /* Modo Claro */
  --c-green: #15803d; --c-green-bg: #dcfce7;
  --c-red: #b91c1c; --c-red-bg: #fee2e2;
  --c-blue: #1d4ed8; --c-blue-bg: #dbeafe;
  --c-amber: #b45309; --c-amber-bg: #fef3c7;
  --c-purple: #6d28d9; --c-purple-bg: #ede9fe;
  --c-gray: #475569; --c-gray-bg: #f1f5f9;
  /* Tonos extra para diferenciar competiciones con colores de marca reales
     muy parecidos entre sí (varias ligas usan azul o naranja/dorado). */
  --c-navy: #1e3a8a; --c-navy-bg: #e0e7ff;
  --c-cyan: #0e7490; --c-cyan-bg: #cffafe;
  --c-gold: #a16207; --c-gold-bg: #fef9c3;

  /* ── Identidad de marca ──────────────────────────────────────
     Inspirada en las competiciones: naranja (EuroLeague), morado
     (rebranding reciente de EuroLeague) y azul (EuroCup). Se usan
     para botones principales, pestaña activa, enlaces e iconos
     destacados — NO sustituyen a los colores "de significado" de
     arriba (verde=alta, rojo=baja, etc.), que se quedan igual. */
  --brand-orange: #F2600C; --brand-orange-bg: #fef0e6;
  --brand-purple: #7C2CD6; --brand-purple-bg: #f3e8ff;
  --brand-blue: #0057B8; --brand-blue-bg: #e6f0fb;
  --brand-gradient: linear-gradient(135deg, var(--brand-orange), var(--brand-purple));

  --bg-app: #f8fafc;
  --bg-card: #ffffff;
  --border: #e2e8f0;
  --border-hover: #cbd5e1;
  --text-main: #0f172a;
  --text-sub: #64748b;
  --shadow-sm: 0 1px 2px 0 rgb(0 0 0 / 0.05);
  --shadow-md: 0 4px 6px -1px rgb(0 0 0 / 0.1);
  --radius-md: 12px;
  --radius-lg: 16px;
}

/* Modo Oscuro */
body.dark-theme {
  --bg-app: #05080f;
  --bg-card: #0d1117;
  --border: #1e2736;
  --border-hover: #2d3d52;
  --text-main: #e2e8f0;
  --text-sub: #64748b;
  
  --c-green: #4ade80; --c-green-bg: rgba(74, 222, 128, 0.12);
  --c-red: #f87171; --c-red-bg: rgba(248, 113, 113, 0.12);
  --c-blue: #3b82f6; --c-blue-bg: rgba(59, 130, 246, 0.14);
  --c-amber: #fbbf24; --c-amber-bg: rgba(251, 191, 36, 0.12);
  --c-purple: #a78bfa; --c-purple-bg: rgba(167, 139, 250, 0.12);
  --c-gray: #94a3b8; --c-gray-bg: rgba(148, 163, 184, 0.12);
  --c-navy: #818cf8; --c-navy-bg: rgba(129, 140, 248, 0.14);
  --c-cyan: #22d3ee; --c-cyan-bg: rgba(34, 211, 238, 0.14);
  --c-gold: #eab308; --c-gold-bg: rgba(234, 179, 8, 0.14);

  --brand-orange: #FF7A24; --brand-orange-bg: rgba(255, 122, 36, 0.14);
  --brand-purple: #A855F7; --brand-purple-bg: rgba(168, 85, 247, 0.14);
  --brand-blue: #4C9AFF; --brand-blue-bg: rgba(76, 154, 255, 0.14);
  --brand-gradient: linear-gradient(135deg, var(--brand-orange), var(--brand-purple));

  --shadow-sm: 0 1px 3px 0 rgb(0 0 0 / 0.6);
  --shadow-md: 0 4px 10px -1px rgb(0 0 0 / 0.7);
}

body { font-family: 'Inter', system-ui, sans-serif; background: var(--bg-app); color: var(--text-main); line-height: 1.6; padding: 1.75rem; transition: background-color 0.3s, color 0.3s; }
.app { max-width: 1040px; margin: 0 auto; }

/* Navegación */
.nav { display: flex; align-items: center; justify-content: space-between; margin-bottom: 2.5rem; flex-wrap: wrap; gap: 1rem; }
.nav-header-group { display: flex; flex-direction: column; gap: 5px; }
.nav-title-row { display: flex; align-items: center; gap: 12px; }
.nav-title { font-size: 25px; font-weight: 800; letter-spacing: -0.6px; }
.nav-sub { font-size: 14px; color: var(--text-sub); letter-spacing: 0.1px; }

.theme-toggle { background: var(--bg-card); border: 1px solid var(--border); color: var(--text-main); width: 34px; height: 34px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease; }
.theme-toggle:hover { background: var(--bg-app); border-color: var(--border-hover); }

.premium-toggle { background: var(--bg-card); border: 1px solid var(--border); color: var(--text-sub); height: auto; padding: 6px 10px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: flex-start; gap: 10px; font-size: 12px; font-weight: 700; white-space: nowrap; text-align: left; transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease; }
.premium-toggle:hover { background: var(--bg-app); border-color: var(--border-hover); }
.premium-toggle.is-premium { background: var(--c-amber-bg); border-color: transparent; color: var(--c-amber); }
.premium-btn-avatar { width: 28px; height: 28px; border-radius: 50%; background: var(--bg-app); display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-weight: 700; font-size: 12px; color: var(--text-sub); }
.premium-btn-text { display: flex; flex-direction: column; overflow: hidden; gap: 1px; }
.premium-btn-title { font-size: 12px; font-weight: 700; color: var(--text-main); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.premium-btn-sub { font-size: 11px; font-weight: 500; color: var(--text-sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.premium-toggle.is-premium .premium-btn-avatar { background: rgba(255,255,255,0.5); color: var(--c-amber); }
.premium-toggle.is-premium .premium-btn-title { color: var(--c-amber); }
.premium-toggle.is-noaccess .premium-btn-avatar { background: var(--c-red-bg); color: var(--c-red); }

.nav-footer { margin-top: 12px; }
.nav-footer .premium-toggle { width: 100%; }

/* Placeholder que sustituye a un dato de salario cuando el usuario no tiene
   acceso premium. Se usa en línea (dentro de tablas, tarjetas, gráficos...)
   en vez de mostrar la cifra real. */
.salary-locked { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; color: var(--text-sub); background: var(--bg-app); border: 1px dashed var(--border); border-radius: 6px; padding: 2px 8px; cursor: pointer; white-space: nowrap; }
.salary-locked:hover { border-color: var(--border-hover); color: var(--text-main); }

/* Bloque grande que sustituye a un gráfico/sección entera de salarios. */
.salary-gate { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; padding: 40px 20px; border: 1px dashed var(--border); border-radius: var(--radius-md); background: var(--bg-app); color: var(--text-sub); }
.salary-gate .salary-gate-icon { font-size: 28px; }
.salary-gate .salary-gate-title { font-size: 14px; font-weight: 700; color: var(--text-main); }
.salary-gate .salary-gate-btn { margin-top: 4px; background: var(--c-amber-bg); color: var(--c-amber); border: none; border-radius: 8px; padding: 8px 16px; font-size: 13px; font-weight: 700; cursor: pointer; }
body.dark-theme .icon-moon { display: none; }
body.dark-theme .icon-sun { display: block !important; }

/* Estilos para el Navegador de PC (Horizontal) */
.tabs { 
  display: flex; 
  background: var(--bg-card); 
  border: 1px solid var(--border); 
  border-radius: 12px; 
  padding: 5px; 
  box-shadow: var(--shadow-sm); 
  gap: 4px; 
}
.tab { 
  display: flex; 
  align-items: center; 
  justify-content: center; 
  gap: 8px; 
  padding: 9px 17px; 
  border-radius: 8px; 
  font-size: 14px; 
  cursor: pointer; 
  border: none; 
  background: transparent; 
  color: var(--text-sub); 
  font-weight: 600; 
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease; 
}
.tab svg { 
  width: 18px; 
  height: 18px; 
  flex-shrink: 0; 
}
.tab span { 
  display: inline; 
  white-space: nowrap; 
}
.tab:hover { color: var(--text-main); }
.tab.on { background: var(--brand-gradient); color: #fff; box-shadow: 0 2px 10px -2px rgba(124, 44, 214, 0.45); }
.tab.on svg { filter: drop-shadow(0 2px 4px rgba(124, 44, 214, 0.4)); }
body.dark-theme .tab.on { color: #fff; }
body.dark-theme .tab.on svg { filter: drop-shadow(0 2px 4px rgba(168, 85, 247, 0.4)); }

/* ── SIDEBAR EN ESCRITORIO (pantallas grandes) ── */
@media (min-width: 1024px) {
  body { padding: 0; }
  .app { max-width: none; margin: 0; display: flex; align-items: flex-start; }
  .nav {
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    width: 240px;
    flex-shrink: 0;
    position: sticky;
    top: 0;
    height: 100vh;
    padding: 1.85rem 1.3rem;
    border-right: 1px solid var(--border);
    background: var(--bg-card);
    margin-bottom: 0;
    gap: 2rem;
    overflow-y: auto;
  }
  .nav-header-group { gap: 6px; }
  .nav-title { font-size: 20px; }
  .tabs {
    flex-direction: column;
    background: transparent;
    border: none;
    box-shadow: none;
    padding: 0;
    gap: 5px;
  }
  .tab {
    justify-content: flex-start;
    padding: 11px 14px;
    font-size: 14px;
  }
  .app-content {
    flex: 1;
    min-width: 0;
    padding: 2.25rem 3rem;
    max-width: 1150px;
    margin: 0 auto;
  }
  .nav-footer {
    margin-top: auto;
    padding-top: 1.25rem;
    border-top: 1px solid var(--border);
  }
}

/* Estadísticas */
.stats-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1.1rem; margin-bottom: 2.5rem; }
.sc { position: relative; overflow: hidden; background-color: var(--bg-card); background-image: linear-gradient(150deg, var(--sc-accent-bg, transparent) 0%, transparent 60%); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 1.4rem 1.3rem; text-align: center; box-shadow: var(--shadow-sm); transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease; }
.sc::before { content:''; position:absolute; top:0; left:0; right:0; height:3px; background: var(--sc-accent, transparent); }
.sc-accent-green { --sc-accent: var(--c-green); --sc-accent-bg: var(--c-green-bg); }
.sc-accent-red { --sc-accent: var(--c-red); --sc-accent-bg: var(--c-red-bg); }
.sc-accent-blue { --sc-accent: var(--c-blue); --sc-accent-bg: var(--c-blue-bg); }
.sc-accent-amber { --sc-accent: var(--c-amber); --sc-accent-bg: var(--c-amber-bg); }
.sc:hover { transform: translateY(-3px); box-shadow: var(--shadow-md); border-color: var(--border-hover); }
.sc-n { font-size: 29px; font-weight: 800; line-height: 1; margin-bottom: 5px; }
.sc-l { font-size: 13px; color: var(--text-sub); font-weight: 500; letter-spacing: 0.1px; }

/* Filtros */
.filters { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 1.75rem; background: var(--bg-card); padding: 14px; border-radius: var(--radius-md); border: 1px solid var(--border); }
.filters input, .filters select { height: 38px; font-size: 14px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); outline: none; transition: border-color 0.2s; }
.filters input:focus, .filters select:focus { border-color: var(--brand-orange); }
.filters input { flex: 1; min-width: 160px; }
.filters select { min-width: 140px; }
optgroup { font-weight: 600; color: var(--text-sub); }

.section-head { font-size: 19px; font-weight: 700; letter-spacing: -0.2px; margin-bottom: 1.25rem; display: flex; align-items: center; justify-content: space-between; }
.add-btn { height: 38px; padding: 0 18px; border-radius: 9px; border: none; background: var(--brand-gradient); color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; transition: transform 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease; display: flex; align-items: center; gap: 6px; box-shadow: 0 3px 10px -2px rgba(124, 44, 214, 0.4); }
.add-btn:hover { transform: translateY(-1px); box-shadow: 0 5px 14px -2px rgba(124, 44, 214, 0.5); opacity: 1; }

/* Badges */
.badge { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 20px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.b-alta { background: var(--c-green-bg); color: var(--c-green); }
.b-baja { background: var(--c-red-bg); color: var(--c-red); }
.b-fa { background: var(--c-red-bg); color: var(--c-red); }
.b-ret { background: var(--c-gray-bg); color: var(--text-sub); }
.b-renovacion { background: var(--c-blue-bg); color: var(--c-blue); }
.b-rumor { background: var(--c-amber-bg); color: var(--c-amber); }
.b-traspaso { background: var(--c-purple-bg); color: var(--c-purple); }
.b-falta { background: var(--c-gray-bg); color: var(--c-gray); }
.b-cesion { background: var(--c-amber-bg); color: var(--c-amber); }
/* Rumores */
.rumor-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 1.4rem; margin-bottom: 1.1rem; position: relative; box-shadow: var(--shadow-sm); transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease; cursor: pointer; }
.rumor-card:hover { border-color: var(--border-hover); box-shadow: var(--shadow-md); transform: translateY(-2px); }
.rh { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; margin-bottom: 8px; padding-right: 4rem; }
.rplayer { font-weight: 600; font-size: 16px; display:flex; align-items:center; gap:6px; }
.rteams { font-size: 13px; color: var(--text-sub); margin-top: 2px; font-weight: 500; }
.rdesc { font-size: 14px; color: var(--text-main); line-height: 1.6; margin-bottom: 12px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.rfooter { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; border-top: 1px solid var(--border); padding-top: 12px; }
.rdate { font-size: 12px; color: var(--text-sub); }

.card-actions { position: absolute; top: 12px; right: 12px; display: flex; gap: 6px; opacity: 0; transition: opacity 0.2s; z-index: 2; }
.rumor-card:hover .card-actions { opacity: 1; }
.card-action-btn { background: var(--bg-app); color: var(--text-sub); border: 1px solid var(--border); cursor: pointer; width: 28px; height: 28px; border-radius: 6px; font-size: 14px; display: flex; align-items: center; justify-content: center; transition: background-color 0.2s, border-color 0.2s, color 0.2s, transform 0.2s, box-shadow 0.2s, opacity 0.2s; }
.card-action-btn:hover { background: var(--border); color: var(--text-main); }
.card-action-btn.edit:hover { background: var(--c-blue-bg); color: var(--c-blue); border-color: var(--c-blue); }
.card-action-btn.del:hover { background: var(--c-red-bg); color: var(--c-red); border-color: var(--c-red); }

/* Tablas */
.tbl-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-card); box-shadow: var(--shadow-sm); }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
thead tr { background: var(--bg-app); border-bottom: 1px solid var(--border); }
th { padding: 12px 16px; text-align: left; font-weight: 600; font-size: 12px; color: var(--text-sub); text-transform: uppercase; letter-spacing: 0.5px; white-space: nowrap; }
td { padding: 12px 16px; border-bottom: 1px solid var(--border); vertical-align: middle; }
tr:last-child td { border-bottom: none; }
tr:hover td { background: var(--bg-app); }
.link-btn { display: inline-flex; align-items: center; gap: 4px; color: var(--c-blue); font-size: 13px; font-weight: 500; text-decoration: none; padding: 4px 10px; border-radius: 6px; background: var(--c-blue-bg); transition: background 0.2s; }
.link-btn:hover { background: #bfdbfe; }
body.dark-theme .link-btn:hover { background: rgba(96, 165, 250, 0.25); }

.player-cell { display: flex; align-items: center; gap: 10px; }
.av { width: 32px; height: 32px; border-radius: 50%; background: var(--c-gray-bg); border: 1px solid var(--border); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; color: var(--c-gray); flex-shrink: 0; }

.action-btn { background: none; border: none; color: var(--text-sub); cursor: pointer; padding: 4px; border-radius: 4px; transition: background-color 0.2s, border-color 0.2s, color 0.2s, transform 0.2s, box-shadow 0.2s, opacity 0.2s; display: inline-flex; align-items: center; justify-content: center; }
.action-btn:hover { background: var(--border); color: var(--text-main); }
.action-btn.del:hover { background: var(--c-red-bg); color: var(--c-red); }
.td-actions { display: flex; gap: 4px; align-items: center; }

/* Plantillas */
.eq-section { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); margin-bottom: 1.1rem; overflow: hidden; box-shadow: var(--shadow-sm); transition: border-color 0.2s, box-shadow 0.2s; }
.eq-section:hover { border-color: var(--border-hover); box-shadow: var(--shadow-md); }
.eq-header { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; cursor: pointer; list-style: none; background: var(--bg-card); transition: background 0.2s; }
.eq-header::-webkit-details-marker { display: none; }
.eq-header:hover { background: var(--bg-app); }
.eq-title-group { display: flex; align-items: center; gap: 12px; }
.eq-name { font-weight: 600; font-size: 16px; }
.eq-counts { display: flex; gap: 8px; align-items: center; }
.count-pill { background: var(--c-gray-bg); color: var(--text-sub); font-size: 12px; padding: 4px 10px; border-radius: 20px; font-weight: 500; }
.count-pill.warn { background: var(--c-amber-bg); color: var(--c-amber); }
details[open] .eq-header { border-bottom: 1px solid var(--border); background: var(--bg-app); }
details[open] .chevron { transform: rotate(180deg); }
.chevron { transition: transform 0.3s ease; color: var(--text-sub); }

.roster-wrapper { padding: 16px; background: var(--bg-card); }
.roster-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.player-card { background: linear-gradient(135deg, var(--bg-card), var(--brand-purple-bg)); border: 1px solid var(--border); border-radius: 9px; padding: 12px 16px; display: flex; align-items: center; justify-content: space-between; transition: border-color 0.2s ease, color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease; position: relative; }
.player-card.has-edit { padding-right: 36px; }
.player-card:hover { transform: translateY(-2px); border-color: var(--border-hover); box-shadow: var(--shadow-sm); }
.pc-info { display: flex; flex-direction: column; gap: 2px; }
.pc-name { font-size: 14px; font-weight: 600; color: var(--text-main); display:flex; align-items:center; gap:4px; }
.pc-type { font-size: 11px; color: var(--text-sub); text-transform: uppercase; letter-spacing: 0.5px; }
.pc-cont { font-size: 12px; font-weight: 500; padding: 3px 8px; border-radius: 6px; background: var(--c-gray-bg); color: var(--text-sub); }
.pc-cont.expiring { background: var(--c-amber-bg); color: var(--c-amber); }

.pc-edit-btn { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); width: 26px; height: 26px; opacity: 0; background: var(--bg-app); border: 1px solid var(--border); border-radius: 6px; color: var(--text-sub); display: flex; align-items: center; justify-content: center; cursor: pointer; transition: background-color 0.2s, border-color 0.2s, color 0.2s, transform 0.2s, box-shadow 0.2s, opacity 0.2s; }
.pc-edit-btn:hover { background: var(--c-blue-bg); color: var(--c-blue); border-color: var(--c-blue); }
.player-card:hover .pc-edit-btn { opacity: 1; }

.add-player-btn { margin-top: 12px; width: 100%; justify-content: center; background: var(--bg-app); color: var(--text-sub); border: 1px dashed var(--border); box-shadow: none; font-weight: 500; }
.add-player-btn:hover { background: var(--bg-card); color: var(--text-main); border-color: var(--border-hover); opacity: 1; }

.team-link { color: var(--c-blue); text-decoration: none; font-weight: 600; transition: color 0.2s; padding: 2px 4px; border-radius: 4px; }
.team-link:hover { background: var(--c-blue-bg); color: var(--c-blue); }
body.dark-theme .team-link:hover { color: #bfdbfe; }

/* Competición badges en cabecera equipo */
.comp-badge { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 10px; font-size: 10px; font-weight: 700; white-space: nowrap; background: var(--brand-purple-bg); color: var(--brand-purple); border: 1px solid transparent; }
.comp-badge.euroleague { background: var(--brand-orange-bg); color: var(--brand-orange); }
.comp-badge.eurocup { background: var(--brand-purple-bg); color: var(--brand-purple); }
.comp-badge.bcl { background: var(--brand-purple-bg); color: var(--brand-purple); }
.comp-badge.acb { background: var(--brand-orange-bg); color: var(--brand-orange); }
.comp-badge.aba { background: var(--brand-purple-bg); color: var(--brand-purple); }
.comp-badge.lnb { background: var(--brand-purple-bg); color: var(--brand-purple); }
.comp-badge.lba { background: var(--brand-orange-bg); color: var(--brand-orange); }
.comp-badge.gbl { background: var(--brand-purple-bg); color: var(--brand-purple); }
.comp-badge.lkl { background: var(--brand-purple-bg); color: var(--brand-purple); }
.comp-badge.winner { background: var(--brand-orange-bg); color: var(--brand-orange); }
.comp-badge.domestic { background: var(--brand-purple-bg); color: var(--brand-purple); }
.comp-badges-row { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 4px; }
.comp-badge-logo { width: 12px; height: 12px; border-radius: 3px; object-fit: contain; flex-shrink: 0; }
.comp-logo, .comp-logo-sm, .comp-logo-lg { object-fit: contain; background: var(--bg-app); border: 1px solid var(--border); border-radius: 6px; flex-shrink: 0; vertical-align: middle; }
.comp-logo { width: 18px; height: 18px; }
.comp-logo-sm { width: 14px; height: 14px; border-radius: 4px; }
.comp-logo-lg { width: 32px; height: 32px; border-radius: 8px; }
.comp-logo-placeholder { display: flex; align-items: center; justify-content: center; background: var(--bg-app); border: 1px solid var(--border); border-radius: 8px; color: var(--text-sub); font-size: 12px; font-weight: 700; flex-shrink: 0; }

/* Botones de acción en cabecera equipo */
.eq-header-actions { display: flex; gap: 6px; align-items: center; flex-shrink: 0; }
.eq-action-btn { width: 28px; height: 28px; border-radius: 6px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-sub); cursor: pointer; display: flex; align-items: center; justify-content: center; transition: background-color 0.2s, border-color 0.2s, color 0.2s, transform 0.2s, box-shadow 0.2s, opacity 0.2s; flex-shrink: 0; }
.eq-action-btn:hover { background: var(--c-blue-bg); color: var(--c-blue); border-color: var(--c-blue); }
.eq-action-btn.del-team:hover { background: var(--c-red-bg); color: var(--c-red); border-color: var(--c-red); }

/* Modal de edición de equipo */
.comp-checkboxes { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
.comp-check-label { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--border); transition: background-color 0.15s, border-color 0.15s, color 0.15s, transform 0.15s, box-shadow 0.15s, opacity 0.15s; }
.comp-check-label:hover { background: var(--bg-app); border-color: var(--border-hover); }
.comp-check-label input[type=checkbox] { width: 15px; height: 15px; cursor: pointer; accent-color: var(--c-blue); }
.comp-check-label.checked { background: var(--c-blue-bg); border-color: var(--c-blue); color: var(--c-blue); }

/* Lista de jugadores en modal equipo */
.eq-player-list { max-height: 260px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; margin-top: 8px; border: 1px solid var(--border); border-radius: 10px; padding: 8px; background: var(--bg-app); }
.eq-player-row { display: flex; align-items: center; gap: 8px; padding: 7px 10px; background: var(--bg-card); border-radius: 8px; border: 1px solid var(--border); font-size: 13px; }
.eq-player-row .pname { flex: 1; font-weight: 600; }
.eq-player-row .pcont { font-size: 11px; color: var(--text-sub); background: var(--bg-app); border-radius: 5px; padding: 2px 7px; border: 1px solid var(--border); }
.eq-player-row .del-player-btn { width: 24px; height: 24px; border-radius: 5px; border: none; background: transparent; cursor: pointer; color: var(--text-sub); display: flex; align-items: center; justify-content: center; transition: background-color 0.15s, border-color 0.15s, color 0.15s, transform 0.15s, box-shadow 0.15s, opacity 0.15s; flex-shrink: 0; }
.eq-player-row .del-player-btn:hover { background: var(--c-red-bg); color: var(--c-red); }

/* Barra superior plantillas con botones adicionales */
.plantillas-toolbar { display: flex; gap: 8px; align-items: center; justify-content: space-between; margin-bottom: 1rem; flex-wrap: wrap; }
.toolbar-left { display: flex; gap: 8px; align-items: center; }
.btn-secondary { height: 36px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-main); font-size: 13px; font-weight: 500; cursor: pointer; display: flex; align-items: center; gap: 6px; transition: background-color 0.2s, border-color 0.2s, color 0.2s, transform 0.2s, box-shadow 0.2s, opacity 0.2s; }
.btn-secondary:hover { background: var(--bg-app); border-color: var(--border-hover); }
.btn-secondary.danger:hover { background: var(--c-red-bg); color: var(--c-red); border-color: var(--c-red); }
.load-more-btn { height: 36px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-main); font-size: 13px; font-weight: 500; cursor: pointer; display: flex; align-items: center; gap: 6px; transition: background-color 0.2s, border-color 0.2s, color 0.2s, transform 0.2s, box-shadow 0.2s, opacity 0.2s; }
.load-more-btn:hover { background: var(--bg-app); border-color: var(--border-hover); }

/* Modales */
.modal-bg { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.7); display: flex; align-items: center; justify-content: center; z-index: 300; padding: 1rem; opacity: 0; pointer-events: none; transition: opacity 0.3s ease; }
.modal-bg.active { opacity: 1; pointer-events: all; backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); }
.modal { position: relative; background: var(--bg-card); border-radius: var(--radius-lg); padding: 2.25rem; width: 100%; max-width: 500px; box-shadow: 0 20px 25px -5px rgb(0 0 0 / 0.3); transform: translateY(20px); transition: transform 0.3s ease; max-height: 90vh; overflow-y: auto; }
.modal::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 4px; background: var(--brand-gradient); border-radius: var(--radius-lg) var(--radius-lg) 0 0; z-index: 10; }
.modal-bg.active .modal { transform: translateY(0); }
.modal h3 { font-size: 19px; font-weight: 700; letter-spacing: -0.2px; margin-bottom: 1.6rem; color: var(--text-main); }

/* ── VISTA A PANTALLA COMPLETA: estadísticas de un partido ──
   Reutiliza el mismo sistema de modal (.modal-bg / .modal / openModal /
   closeModal) pero, para ESTE modal en concreto, ocupa toda la pantalla en
   vez de aparecer como una ventana centrada estrecha: una tabla de
   baloncesto completa (MIN, PTS, T2, T3, TL, REB, AST, PER, ROB, TAP, VAL)
   necesita mucho ancho para no apretujarse. */
.modal-bg.match-fullscreen-bg { padding: 0; align-items: stretch; }
.modal-bg.match-fullscreen-bg .modal.match-fullscreen-modal {
  width: 100vw; max-width: 100vw; height: 100vh; max-height: 100vh;
  border-radius: 0; padding: 0; margin: 0;
  display: flex; flex-direction: column;
}
.match-fullscreen-header {
  display: flex; align-items: center; gap: 12px;
  padding: 14px 20px; border-bottom: 1px solid var(--border);
  background: var(--bg-card); position: sticky; top: 0; z-index: 5; flex-shrink: 0;
}
.btn-volver-partido {
  background: var(--bg-app); color: var(--text-main); border: 1px solid var(--border);
  padding: 8px 16px; border-radius: 8px; font-weight: 600; font-size: 13px;
  cursor: pointer; transition: background 0.15s; flex-shrink: 0; white-space: nowrap;
}
.btn-volver-partido:hover { background: var(--brand-purple-bg); }
.mms-tabs {
  display: flex; justify-content: center; gap: 8px;
  padding: 12px 20px 0; flex-shrink: 0;
}
.mms-tab-btn {
  background: var(--bg-app); color: var(--text-sub); border: 1px solid var(--border);
  padding: 8px 16px; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 13px;
  transition: all 0.15s; display: inline-flex; align-items: center; gap: 6px;
}
.mms-tab-btn.active { background: var(--brand-purple); color: #fff; border-color: var(--brand-purple); }
.mms-fullscreen-body {
  flex: 1; overflow-y: auto; padding: 16px 20px 24px; margin-top: 0.5rem;
}

/* Escudos junto a los nombres en la cabecera del marcador */
#mms-title { display: flex; align-items: center; justify-content: center; gap: 14px; flex-wrap: wrap; }
.mms-title-team { display: inline-flex; align-items: center; gap: 8px; }
.mms-title-score { font-weight: 800; color: var(--text-main); flex-shrink: 0; }

/* Porcentajes de tiro en la tabla de estadísticas */
.stat-pct { font-size: 11px; color: var(--brand-blue); margin-left: 2px; }
.stat-pct.muted { color: var(--text-sub); }

/* Valoración calculada automáticamente cuando el acta no la trae */
.val-auto { cursor: help; border-bottom: 1px dashed var(--text-sub); }

@media (max-width: 640px) {
  .match-fullscreen-header { padding: 10px 14px; }
  .mms-tabs { padding: 10px 14px 0; }
  .mms-fullscreen-body { padding: 10px 14px 20px; }
}
.form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 1.15rem; }
.form-row.full { grid-template-columns: 1fr; }
label { font-size: 13px; color: var(--text-main); display: block; margin-bottom: 6px; font-weight: 600; }
.form-input { width: 100%; height: 40px; font-size: 14px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); transition: border-color 0.2s; outline: none; }
.form-input:focus { border-color: var(--brand-orange); background: var(--bg-card); }
textarea.form-input { height: 90px; padding: 12px; resize: vertical; }
.modal-actions { display: flex; gap: 12px; justify-content: flex-end; margin-top: 2.25rem; }
.btn-cancel { height: 40px; padding: 0 20px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-main); font-size: 14px; font-weight: 500; cursor: pointer; transition: background 0.2s; }
.btn-cancel:hover { background: var(--bg-app); }
.btn-save { height: 40px; padding: 0 22px; border-radius: 8px; border: none; background: var(--brand-gradient); color: #fff; font-size: 14px; cursor: pointer; font-weight: 600; transition: transform 0.2s ease, box-shadow 0.2s ease; box-shadow: 0 3px 10px -2px rgba(124, 44, 214, 0.4); }
.btn-save:hover { transform: translateY(-1px); box-shadow: 0 5px 14px -2px rgba(124, 44, 214, 0.5); }
.empty { text-align: center; padding: 3rem 1rem; color: var(--text-sub); font-size: 14px; background: var(--bg-card); border-radius: var(--radius-md); border: 1px dashed var(--border); }

/* ── LOGOS DE EQUIPO ── */
.team-logo { width: 28px; height: 28px; border-radius: 7px; object-fit: contain; background: var(--bg-app); border: 1px solid var(--border); flex-shrink: 0; }
.team-logo-sm { width: 20px; height: 20px; border-radius: 5px; object-fit: contain; background: var(--bg-app); border: 1px solid var(--border); flex-shrink: 0; vertical-align: middle; }
.team-logo-placeholder { width: 28px; height: 28px; border-radius: 7px; background: var(--bg-app); border: 1px solid var(--border); flex-shrink: 0; display: flex; align-items: center; justify-content: center; color: var(--text-sub); font-size: 12px; font-weight: 700; }
.eq-logo-edit { display: flex; align-items: center; gap: 12px; margin-bottom: 1rem; }
.eq-logo-preview { width: 56px; height: 56px; border-radius: 12px; object-fit: contain; background: var(--bg-app); border: 1px solid var(--border); flex-shrink: 0; }
.eq-logo-placeholder { width: 56px; height: 56px; border-radius: 12px; background: var(--bg-app); border: 1px dashed var(--border); display: flex; align-items: center; justify-content: center; color: var(--text-sub); font-size: 11px; text-align: center; flex-shrink: 0; }

/* ── AÑADIR COMPETICIÓN PERSONALIZADA ── */
.add-comp-row { display: flex; gap: 8px; margin-top: 10px; }
.add-comp-row input { flex: 1; height: 36px; font-size: 13px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); outline: none; }
.add-comp-row button { height: 36px; padding: 0 14px; border-radius: 8px; border: none; background: var(--c-blue); color: #fff; font-size: 13px; font-weight: 600; cursor: pointer; flex-shrink: 0; }
.add-comp-row button:hover { opacity: 0.9; }
.comp-check-label .del-comp-btn { margin-left: auto; width: 18px; height: 18px; border-radius: 4px; border: none; background: transparent; color: var(--text-sub); cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; opacity: 0.5; transition: opacity 0.15s; }
.comp-check-label .del-comp-btn:hover { opacity: 1; color: var(--c-red); }

/* ── PANEL LATERAL JUGADOR ── */
.player-panel-overlay { position: fixed; inset: 0; background: rgba(15,23,42,0.5); z-index: 200; opacity: 0; pointer-events: none; transition: opacity 0.3s; }
.player-panel-overlay.open { opacity: 1; pointer-events: all; backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px); }
.player-panel { position: fixed; top: 0; right: 0; width: 420px; max-width: 100vw; height: 100vh; background: var(--bg-card); border-left: 1px solid var(--border); z-index: 201; transform: translateX(100%); transition: transform 0.35s cubic-bezier(.16,1,.3,1); overflow-y: auto; display: flex; flex-direction: column; box-shadow: -8px 0 32px rgba(0,0,0,0.2); }
.player-panel::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 4px; background: var(--brand-gradient); z-index: 10; }
.player-panel.open { transform: translateX(0); }
.pp-header { padding: 1.5rem; border-bottom: 1px solid var(--border); display: flex; align-items: flex-start; gap: 14px; position: sticky; top: 0; background: var(--bg-card); z-index: 1; }
.pp-avatar { width: 52px; height: 52px; border-radius: 14px; background: var(--c-blue-bg); color: var(--c-blue); font-size: 18px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.pp-name { font-size: 20px; font-weight: 700; line-height: 1.2; }
.pp-team { font-size: 13px; color: var(--text-sub); margin-top: 3px; }
.pp-close { margin-left: auto; width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--border); background: transparent; color: var(--text-sub); cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: background-color 0.15s, border-color 0.15s, color 0.15s, transform 0.15s, box-shadow 0.15s, opacity 0.15s; }
.pp-close:hover { background: var(--c-red-bg); color: var(--c-red); border-color: var(--c-red); }
.pp-body { padding: 1.25rem 1.5rem; flex: 1; }
.pp-section { margin-bottom: 1.5rem; }
.pp-section-title { font-size: 11px; font-weight: 700; color: var(--text-sub); text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 10px; }
.pp-stat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.pp-stat { background: var(--bg-app); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; }
.pp-stat-label { font-size: 11px; color: var(--text-sub); margin-bottom: 3px; }
.pp-stat-val { font-size: 15px; font-weight: 700; color: var(--text-main); }
.pp-timeline { display: flex; flex-direction: column; gap: 8px; }
.pp-timeline-item { display: flex; gap: 12px; align-items: flex-start; padding: 10px 12px; background: var(--bg-app); border: 1px solid var(--border); border-radius: 10px; cursor: pointer; transition: background 0.15s; }
.pp-timeline-item:hover { background: var(--bg-card); border-color: var(--border-hover); }
.pp-tl-dot { width: 28px; height: 28px; border-radius: 8px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 12px; }
.pp-tl-main { font-size: 13px; font-weight: 600; }
.pp-tl-sub { font-size: 12px; color: var(--text-sub); margin-top: 2px; }
.pp-empty { font-size: 13px; color: var(--text-sub); text-align: center; padding: 16px; background: var(--bg-app); border-radius: 8px; border: 1px dashed var(--border); }
.pp-tl-actions { display: flex; gap: 4px; margin-left: auto; flex-shrink: 0; }
.pp-tl-action-btn { width: 24px; height: 24px; border-radius: 6px; border: none; background: transparent; color: var(--text-sub); cursor: pointer; display: flex; align-items: center; justify-content: center; transition: background-color 0.15s, border-color 0.15s, color 0.15s, transform 0.15s, box-shadow 0.15s, opacity 0.15s; flex-shrink: 0; }
.pp-tl-action-btn:hover { background: var(--c-blue-bg); color: var(--c-blue); }
.pp-tl-action-btn.del:hover { background: var(--c-red-bg); color: var(--c-red); }
.pp-add-mov-btn { width: 100%; height: 38px; border-radius: 8px; border: 1px dashed var(--border); background: transparent; color: var(--text-sub); font-size: 13px; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; transition: background-color 0.15s, border-color 0.15s, color 0.15s, transform 0.15s, box-shadow 0.15s, opacity 0.15s; margin-top: 8px; }
.pp-add-mov-btn:hover { border-color: var(--c-blue); color: var(--c-blue); background: var(--c-blue-bg); }
.pp-notes-textarea { width: 100%; min-height: 80px; font-size: 13px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); outline: none; resize: vertical; font-family: inherit; transition: border-color 0.2s; }
.pp-notes-textarea:focus { border-color: var(--brand-orange); background: var(--bg-card); }
.pp-notes-saved { font-size: 11px; color: var(--c-green); margin-top: 6px; opacity: 0; transition: opacity 0.3s; height: 14px; }
.pp-notes-saved.show { opacity: 1; }

/* ── HISTORIAL DE CARRERA (ETAPAS POR CLUB) ── */
/* ── HISTORIAL DE CARRERA (ETAPAS POR CLUB) ── */
.pp-career-row { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; background: var(--bg-app); border: 1px solid var(--border); border-radius: 10px; }
.pcr-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.pcr-move-buttons { display: flex; flex-direction: column; gap: 2px; flex-shrink: 0; margin-left: -4px; }
.pcr-move-btn { display: flex; align-items: center; justify-content: center; width: 20px; height: 15px; padding: 0; border: none; background: var(--bg-card); color: var(--text-sub); border-radius: 4px; cursor: pointer; }
.pcr-move-btn:hover:not(:disabled) { color: var(--text-main); background: var(--border); }
.pcr-move-btn:disabled { opacity: 0.3; cursor: default; }
.pp-career-row .pcr-team { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; font-weight: 600; font-size: 14px; }
.pp-career-row .pcr-team span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-main); }
.pp-career-actions { display: flex; gap: 4px; flex-shrink: 0; }
.pcr-bottom { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-left: 28px; }
.pp-career-row .pcr-years { font-size: 11px; color: var(--text-sub); background: var(--bg-card); border: 1px solid var(--border); border-radius: 6px; padding: 2px 6px; white-space: nowrap; font-weight: 500; }
.pp-career-row .pcr-cont { font-size: 11px; color: var(--c-blue); background: var(--c-blue-bg); padding: 2px 6px; border-radius: 6px; white-space: nowrap; font-weight: 600; }

.pp-career-form { display: grid; grid-template-columns: 1fr 64px 64px 1fr 1fr; gap: 6px; margin-top: 10px; align-items: end; }
.pp-career-form label { font-size: 10px; margin-bottom: 3px; color: var(--text-sub); }
.pp-career-form input, .pp-career-form select { width: 100%; height: 34px; font-size: 12px; padding: 0 8px; border-radius: 7px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); outline: none; }
.pp-career-form input:focus, .pp-career-form select:focus { border-color: var(--brand-orange); background: var(--bg-card); }
.pp-career-form-actions { grid-column: 1 / -1; display: flex; gap: 8px; margin-top: 4px; }
.pp-career-form-actions button { flex: 1; height: 32px; border-radius: 7px; border: none; font-size: 12px; font-weight: 600; cursor: pointer; }
.pp-career-save { background: var(--c-blue); color: #fff; }
.pp-career-save:hover { opacity: 0.9; }
.pp-career-cancel { background: var(--bg-card); border: 1px solid var(--border) !important; color: var(--text-sub); }
.pp-career-cancel:hover { background: var(--bg-app); }

/* Campos extra del Salario Dinámico */
.pcf-salaries-wrap { grid-column: 1 / -1; background: var(--bg-card); border: 1px dashed var(--border); border-radius: 8px; padding: 10px; margin-top: 4px; }
.pcf-salary-row { display: flex; gap: 8px; margin-top: 6px; align-items: center; }
.pcf-salary-row input { height: 32px; font-size: 12px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); outline:none; }
.pcf-btn-add-salary { background: var(--c-blue-bg); color: var(--c-blue); border: none; padding: 6px 12px; border-radius: 6px; font-size: 11px; cursor: pointer; font-weight: 600; margin-top: 8px; display:inline-block; transition:opacity 0.2s; }
.pcf-btn-add-salary:hover { opacity: 0.8; }
.tch-row { display: flex; gap: 8px; margin-top: 6px; align-items: center; flex-wrap: wrap; }
.tch-row input { height: 32px; font-size: 12px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); outline:none; }
.tch-row input.tch-season { width: 100px; flex-shrink: 0; }
.tch-row input.tch-season-to { width: 100px; flex-shrink: 0; }
.tch-row input.tch-comps { flex: 1; min-width: 140px; }

.tlh-row { display: flex; gap: 8px; margin-top: 6px; align-items: center; flex-wrap: wrap; }
.tlh-row input { height: 32px; font-size: 12px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); outline:none; }
.tlh-row input.tlh-season { width: 100px; flex-shrink: 0; }
.tlh-row input.tlh-season-to { width: 100px; flex-shrink: 0; }
.tlh-row input.tlh-logo { flex: 1; min-width: 140px; }
.tlh-row img.tlh-logo-preview { width: 24px; height: 24px; border-radius: 6px; object-fit: contain; background: var(--bg-app); border: 1px solid var(--border); flex-shrink: 0; }

/* ── Gestión de competiciones (Admin) ── */
.admin-comp-row { margin-bottom: 10px; }
.admin-comp-body { padding: 14px 18px 18px; }
.acl-hist-row input.acl-season { width: 130px; flex-shrink: 0; }
.acl-hist-row input.acl-name { width: 190px; flex-shrink: 0; }
.acl-hist-row input.acl-logo { flex: 1; min-width: 140px; }

.ta-row { display: flex; gap: 8px; margin-top: 6px; align-items: center; flex-wrap: wrap; }
.ta-row input { height: 32px; font-size: 12px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); outline:none; }
.ta-row input.ta-season { width: 100px; flex-shrink: 0; }
.ta-row input.ta-season-to { width: 100px; flex-shrink: 0; }
.ta-row input.ta-nombre { flex: 1; min-width: 140px; }

/* ── SORTABLE TABLE HEADERS ── */
th.sortable { cursor: pointer; user-select: none; white-space: nowrap; }
th.sortable:hover { background: var(--bg-app); color: var(--c-blue); }
th.sortable .sort-icon { display: inline-block; margin-left: 4px; opacity: 0.35; font-size: 10px; transition: opacity 0.15s; }
th.sortable.asc .sort-icon, th.sortable.desc .sort-icon { opacity: 1; color: var(--c-blue); }
th.sortable.asc .sort-icon::after { content: '▲'; }
th.sortable.desc .sort-icon::after { content: '▼'; }
th.sortable:not(.asc):not(.desc) .sort-icon::after { content: '⇅'; }
#toast-container { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); z-index: 9999; display: flex; flex-direction: column; gap: 8px; align-items: center; pointer-events: none; }
.toast { background: var(--text-main); color: var(--bg-card); padding: 12px 20px; border-radius: 10px; font-size: 14px; font-weight: 500; display: flex; align-items: center; gap: 12px; box-shadow: 0 8px 24px rgba(0,0,0,0.25); pointer-events: all; opacity: 0; transform: translateY(12px); transition: opacity 0.25s, transform 0.25s; min-width: 260px; }
.toast.show { opacity: 1; transform: translateY(0); }
.toast-undo { background: transparent; border: 1.5px solid var(--bg-card); color: var(--bg-card); border-radius: 6px; padding: 4px 12px; font-size: 13px; font-weight: 600; cursor: pointer; transition: background 0.15s; flex-shrink: 0; }
.toast-undo:hover { background: rgba(255,255,255,0.15); }
.toast-progress { position: absolute; bottom: 0; left: 0; height: 3px; background: rgba(255,255,255,0.35); border-radius: 0 0 10px 10px; transition: width linear; }

/* Barra de progreso de subida a Firebase (solo admin) */
.save-progress-widget { position: fixed; bottom: 24px; right: 24px; z-index: 9998; background: var(--bg-card); border: 1px solid var(--border); border-radius: 12px; padding: 10px 14px; box-shadow: 0 8px 24px rgba(0,0,0,0.18); min-width: 200px; animation: saveProgressIn 0.2s ease; }
@keyframes saveProgressIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.save-progress-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.save-progress-icon { font-size: 14px; line-height: 1; }
.save-progress-label { font-size: 13px; font-weight: 600; color: var(--text-main); white-space: nowrap; }
.save-progress-track { height: 6px; border-radius: 4px; background: var(--border); overflow: hidden; }
.save-progress-bar { height: 100%; width: 0%; background: var(--brand-gradient); border-radius: 4px; transition: width 0.25s ease; }
.save-progress-widget.save-progress-done .save-progress-bar { background: var(--c-green, #16a34a); }
.save-progress-widget.save-progress-error .save-progress-bar { background: var(--c-red, #dc2626); }
.save-progress-widget.save-progress-done .save-progress-label,
.save-progress-widget.save-progress-error .save-progress-label { color: var(--text-main); }

/* ── BÚSQUEDA GLOBAL ── */
.global-search-wrap { position: relative; margin-bottom: 1.5rem; }
.global-search-input { width: 100%; height: 46px; font-size: 15px; padding: 0 16px 0 44px; border-radius: 12px; border: 1.5px solid var(--border); background: var(--bg-card); color: var(--text-main); outline: none; transition: border-color 0.2s, box-shadow 0.2s; box-shadow: var(--shadow-sm); }
.global-search-input:focus { border-color: var(--brand-orange); box-shadow: 0 0 0 3px var(--brand-orange-bg); }
.global-search-icon { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); color: var(--text-sub); pointer-events: none; }
.global-search-kbd { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); font-size: 11px; color: var(--text-sub); background: var(--bg-app); border: 1px solid var(--border); border-radius: 5px; padding: 2px 7px; pointer-events: none; }
.search-results-panel { background: var(--bg-card); border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--shadow-md); overflow: hidden; }
.search-section-title { font-size: 11px; font-weight: 700; color: var(--text-sub); text-transform: uppercase; letter-spacing: 0.6px; padding: 10px 16px 6px; background: var(--bg-app); border-bottom: 1px solid var(--border); }
.search-result-item { display: flex; align-items: center; gap: 12px; padding: 11px 16px; cursor: pointer; transition: background 0.15s; border-bottom: 1px solid var(--border); }
.search-result-item:last-child { border-bottom: none; }
.search-result-item:hover { background: var(--bg-app); }
.sri-icon { width: 32px; height: 32px; border-radius: 8px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 14px; }
.sri-icon.rumor { background: var(--c-amber-bg); color: var(--c-amber); }
.sri-icon.mov { background: var(--c-green-bg); color: var(--c-green); }
.sri-icon.player { background: var(--c-blue-bg); color: var(--c-blue); }
.sri-main { font-size: 14px; font-weight: 600; flex: 1; }
.sri-sub { font-size: 12px; color: var(--text-sub); margin-top: 1px; }
.sri-tag { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 5px; flex-shrink: 0; }

/* ── AGENTES LIBRES ── */
#view-agentes .section-head { margin-bottom: 1rem; }
.fa-filter-row { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 1.25rem; background: var(--bg-card); padding: 12px; border-radius: var(--radius-md); border: 1px solid var(--border); align-items: center; }
.fa-filter-row input, .fa-filter-row select { height: 38px; font-size: 14px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); outline: none; }
.fa-filter-row input { flex: 1; min-width: 160px; }
.fa-filter-row select { min-width: 140px; }
.fa-year-toggle { display: flex; gap: 4px; background: var(--bg-app); border: 1px solid var(--border); border-radius: 8px; padding: 3px; }
.fa-year-btn { padding: 4px 12px; border-radius: 5px; font-size: 13px; font-weight: 600; border: none; background: transparent; color: var(--text-sub); cursor: pointer; transition: background-color 0.15s, border-color 0.15s, color 0.15s, transform 0.15s, box-shadow 0.15s, opacity 0.15s; }
.fa-year-btn.on { background: var(--c-amber-bg); color: var(--c-amber); }

/* ── DASHBOARD KPIs (v2) ── */
.kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 1.5rem; }
.kpi-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 1.3rem 1.4rem 1.05rem; box-shadow: var(--shadow-sm); display: flex; flex-direction: column; gap: 3px; transition: transform 0.2s, box-shadow 0.2s; position: relative; overflow: hidden; }
.kpi-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-md); border-color: var(--border-hover); }
.kpi-card::before { content:''; position:absolute; top:0; left:0; right:0; height:3px; background: var(--kpi-accent, var(--brand-gradient)); border-radius: var(--radius-md) var(--radius-md) 0 0; }
.kpi-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.kpi-icon { width:30px; height:30px; border-radius:8px; background: var(--kpi-accent-bg, var(--c-blue-bg)); color: var(--kpi-accent, var(--c-blue)); display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.kpi-title { font-size: 11px; color: var(--text-sub); font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
.kpi-value { font-size: 30px; font-weight: 800; color: var(--text-main); line-height: 1.1; margin-bottom: 4px; }
.kpi-sparkline { height: 28px; margin: 4px 0 6px; }
.kpi-sparkline svg { width:100%; height:100%; }
.kpi-sub { font-size: 11px; color: var(--text-sub); padding-top: 7px; border-top: 1px dashed var(--border); display: flex; align-items: center; justify-content: space-between; }
.kpi-trend { display:inline-flex; align-items:center; gap:3px; font-size:11px; font-weight:700; padding:2px 6px; border-radius:5px; }
.kpi-trend.up { background: var(--c-green-bg); color: var(--c-green); }
.kpi-trend.down { background: var(--c-red-bg); color: var(--c-red); }
.kpi-trend.neutral { background: var(--c-gray-bg); color: var(--c-gray); }

/* ── CAPA 1: GRID DE WIDGETS (Donut + Podio + Comparador rápido) ── */
.dash-widgets-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 1.75rem; }
.dash-widget { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 1.5rem; box-shadow: var(--shadow-sm); }
.dash-widget-title { font-size: 12px; font-weight: 700; color: var(--text-sub); text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 1.15rem; display:flex; align-items:center; gap:6px; }

/* Widgets con estilo de las tarjetas KPI (barra de acento + icono en caja de color) */
.dash-widget.kpi-style-widget { position: relative; overflow: hidden; background-color: var(--bg-card); background-image: linear-gradient(150deg, var(--kpi-accent-bg, transparent) 0%, transparent 55%); transition: transform 0.2s, box-shadow 0.2s; }
.dash-widget.kpi-style-widget:hover { transform: translateY(-2px); box-shadow: var(--shadow-md); border-color: var(--border-hover); }
.dash-widget.kpi-style-widget::before { content:''; position:absolute; top:0; left:0; right:0; height:3px; background: var(--kpi-accent, var(--brand-gradient)); border-radius: var(--radius-md) var(--radius-md) 0 0; }
.dash-widget.kpi-style-widget .dash-widget-title { text-transform: uppercase; letter-spacing: 0.5px; }
.dash-widget-icon { width:30px; height:30px; border-radius:8px; background: var(--kpi-accent-bg, var(--c-blue-bg)); color: var(--kpi-accent, var(--c-blue)); display:flex; align-items:center; justify-content:center; flex-shrink:0; }

/* Donut SVG */
.donut-wrap { display: flex; align-items: center; gap: 16px; }
.donut-svg { flex-shrink: 0; }
.donut-legend { display: flex; flex-direction: column; gap: 6px; flex: 1; }
.donut-item { display: flex; align-items: center; gap: 7px; font-size: 12px; }
.donut-dot { width:10px; height:10px; border-radius:3px; flex-shrink:0; }
.donut-label { color: var(--text-sub); flex: 1; }
.donut-val { font-weight: 700; color: var(--text-main); }

/* Podio Top 3 */
.podio-wrap { display: flex; flex-direction: column; gap: 7px; }
.podio-tab { display: flex; gap: 6px; background: var(--bg-app); border: 1px solid var(--border); border-radius: 8px; padding: 3px; margin-bottom: 10px; }
.podio-tab-btn { flex:1; padding: 4px; border-radius: 6px; font-size: 11px; font-weight: 600; border: none; background: transparent; color: var(--text-sub); cursor: pointer; transition: background-color 0.15s, border-color 0.15s, color 0.15s, transform 0.15s, box-shadow 0.15s, opacity 0.15s; }
.podio-tab-btn.on { background: var(--bg-card); color: var(--text-main); box-shadow: var(--shadow-sm); }
.podio-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 9px; border: 1px solid var(--border); background: var(--bg-app); transition: background 0.15s; }
.podio-row:hover { background: var(--bg-card); }
.podio-medal { font-size: 16px; width: 22px; text-align: center; flex-shrink:0; }
.podio-name { flex: 1; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.podio-val { font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 6px; white-space: nowrap; }

.match-row { cursor: pointer; }
.match-kind-badge { font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 5px; white-space: nowrap; text-transform: uppercase; letter-spacing: 0.3px; }
.match-kind-badge.oficial { background: var(--c-green-bg); color: var(--c-green); }
.match-kind-badge.amistoso { background: var(--c-amber-bg); color: var(--c-amber); }

/* Tabla del acta (modal de estadísticas de un partido): scroll horizontal
   en móvil con la columna del nombre fija, usando las variables de tema
   de la app (respeta claro/oscuro en vez de colores fijos). */
.team-header-table { display: flex; align-items: center; gap: 8px; margin: 4px 0 8px; }
.table-responsive { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; margin-bottom: 20px; background: var(--bg-app); border: 1px solid var(--border); border-radius: 8px; }
.boxscore-table { width: 100%; min-width: 680px; border-collapse: collapse; color: var(--text-main); font-size: 12.5px; text-align: center; }
.boxscore-table th { background: var(--bg-card); padding: 8px 7px; font-weight: 700; font-size: 11px; border-bottom: 1px solid var(--border); color: var(--text-sub); white-space: nowrap; }
.boxscore-table td { padding: 8px 7px; border-bottom: 1px solid var(--border); white-space: nowrap; }
.boxscore-table tr:last-child td { border-bottom: none; }
.boxscore-table .col-name { text-align: left; position: sticky; left: 0; background: var(--bg-app); z-index: 2; border-right: 1px solid var(--border); min-width: 150px; font-weight: 600; }
.boxscore-table th.col-name { background: var(--bg-card); }
.boxscore-table .highlight-stat { font-weight: 700; color: var(--text-main); }
.boxscore-table .bxt-sub { font-size: 10.5px; color: var(--text-sub); }
.boxscore-table .dnp-text { color: var(--text-sub); font-style: italic; text-align: left; }
.boxscore-table .dnp-tag { font-size: 10.5px; color: var(--text-sub); font-weight: 400; margin-left: 4px; }
.boxscore-table .dnp-row { opacity: 0.65; }
.mms-player-link { cursor: pointer; color: var(--c-blue); }
.mms-player-link:hover { text-decoration: underline; }

/* Edición de estadísticas (acta) de un partido, solo admin */
.bxe-table th, .bxe-table td { white-space: nowrap; }
.bxe-input { width: 46px; padding: 4px 3px; border: 1px solid var(--border); border-radius: 5px; background: var(--bg-card); color: var(--text-main); font-size: 12px; text-align: center; }
.bxe-name-input { width: 150px; text-align: left; }
.bxe-table .col-name { background: var(--bg-app); }
.bxe-row-del { color: var(--c-red); }
.bxe-add-row-btn { display: inline-flex; }

/* Comparador rápido inline */
.quick-comp-selects { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.quick-comp-selects select { flex: 1; height: 34px; font-size: 12px; padding: 0 8px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-app); color: var(--text-main); outline: none; }
.quick-comp-vs { font-size: 12px; font-weight: 800; color: var(--text-sub); flex-shrink:0; }
.quick-comp-stats { display: flex; flex-direction: column; gap: 6px; }
.qcs-row { display: grid; grid-template-columns: 1fr auto 1fr; gap: 6px; align-items: center; font-size: 12px; }
.qcs-val-a { font-weight: 700; text-align: right; }
.qcs-label { color: var(--text-sub); font-size: 10px; text-align: center; text-transform: uppercase; letter-spacing: 0.4px; background: var(--bg-app); border-radius: 4px; padding: 2px 5px; white-space: nowrap; }
.qcs-val-b { font-weight: 700; text-align: left; }
.qcs-val-a.win, .qcs-val-b.win { color: var(--c-green); }
.qcs-val-a.lose, .qcs-val-b.lose { color: var(--c-red); }

/* ── CAPA 2: PESTAÑAS DETALLADAS ── */
.stat-toggle { display: inline-flex; background: var(--bg-app); border: 1px solid var(--border); border-radius: 10px; padding: 4px; margin-bottom: 1.5rem; flex-wrap: wrap; gap: 4px; }
.stat-toggle-btn { padding: 6px 16px; border-radius: 8px; font-size: 13px; font-weight: 600; border: 1px solid transparent; background: transparent; color: var(--text-sub); cursor: pointer; transition: background-color 0.2s, border-color 0.2s, color 0.2s, transform 0.2s, box-shadow 0.2s, opacity 0.2s; white-space: nowrap; }
.stat-toggle-btn:hover { color: var(--text-main); }
.stat-toggle-btn.on { background: var(--brand-gradient); color: #fff; box-shadow: 0 2px 10px -2px rgba(124, 44, 214, 0.45); border-color: transparent; }
body.dark-theme .stat-toggle-btn.on { color: #fff; }

@media (max-width: 768px) {
  .dash-widgets-grid { grid-template-columns: 1fr; }
}

/* ── GRÁFICOS DE BARRAS MODERNOS ── */
  /* Logos tamaño grande (40px) */
.team-logo-lg { width: 52px; height: 52px; border-radius: 12px; object-fit: contain; background: var(--bg-card); border: 1px solid var(--border); flex-shrink: 0; box-shadow: var(--shadow-sm); }
.team-logo-xl { width: 104px; height: 104px; border-radius: 16px; object-fit: contain; background: var(--bg-card); flex-shrink: 0; }

/* Gráfico Vertical (Especial para Salarios) */
.vertical-chart-wrap { width: 100%; overflow-x: auto; padding-bottom: 15px; scroll-snap-type: x mandatory; cursor: grab; }
.vertical-chart-wrap::-webkit-scrollbar { display: none; }
.vertical-chart-wrap.dragging { cursor: grabbing; scroll-snap-type: none; user-select: none; }
.vertical-chart-wrap.dragging .v-bar-col { pointer-events: none; }
.vertical-bar-chart { display: flex; align-items: flex-end; justify-content: center; gap: 22px; height: 280px; min-width: max-content; margin: 0 auto; padding: 0 10px; }
.v-bar-col { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; width: 84px; gap: 8px; scroll-snap-align: center; }
.v-bar-val { font-size: 16px; font-weight: 800; color: var(--c-green); background: var(--c-green-bg); padding: 4px 10px; border-radius: 8px; }
.v-bar-track { width: 100%; max-width: 64px; background: var(--bg-app); border-radius: 8px 8px 4px 4px; border: 1px solid var(--border); position: relative; display: flex; align-items: flex-end; overflow: hidden; }
.v-bar-fill { width: 100%; background: linear-gradient(0deg, var(--c-green) 0%, #4ade80 100%); border-radius: 8px 8px 0 0; transition: height 0.8s cubic-bezier(0.22, 1, 0.36, 1); box-shadow: inset 0 2px 4px rgba(255,255,255,0.3); }
.v-bar-label { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 6px; margin-top: 4px; }
.v-bar-team-name { font-size: 13px; font-weight: 800; color: var(--text-main); width: 84px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chart-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 1.5rem; margin-bottom: 1.25rem; box-shadow: var(--shadow-sm); }
.chart-card h4 { font-size: 15px; font-weight: 700; margin-bottom: 1.5rem; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--bg-app); padding-bottom: 12px; }

.bar-chart { display: flex; flex-direction: column; gap: 16px; }
.bar-row { display: flex; flex-direction: column; gap: 6px; }
.bar-header { display: flex; justify-content: space-between; align-items: flex-end; font-size: 13px; }
.bar-label { font-weight: 600; color: var(--text-main); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; gap: 8px; }
.bar-val { font-weight: 700; color: var(--text-sub); font-variant-numeric: tabular-nums; }
.bar-track { width: 100%; height: 8px; background: var(--bg-app); border-radius: 8px; overflow: hidden; border: 1px solid var(--border); }
.bar-fill { height: 100%; border-radius: 8px; transition: width 0.8s cubic-bezier(0.22, 1, 0.36, 1); }

/* ── 1. TRANSICIONES SUAVES ── */
.view-section { animation: fadeIn 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
@keyframes fadeIn {
  0% { opacity: 0; transform: translateY(10px); }
  100% { opacity: 1; transform: translateY(0); }
}

/* ── 2. COMPARADOR DE EQUIPOS ── */
.comp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-top: 1rem; }
.comp-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 1.5rem; text-align: center; box-shadow: var(--shadow-sm); }
.comp-vs { display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 20px; color: var(--text-sub); }
.comp-stat-row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px dashed var(--bg-app); font-size: 14px; }
.comp-stat-row:last-child { border-bottom: none; }
.comp-stat-label { color: var(--text-sub); font-weight: 500; text-align: left; }
.comp-stat-val { font-weight: 700; color: var(--text-main); }
.comp-stat-val.win { color: var(--c-green); }
.comp-stat-val.lose { color: var(--c-red); }

/* ── 3. ADAPTACIÓN A MÓVILES (TABLAS A TARJETAS) ── */
@media (max-width: 768px) {
  body { padding: 1rem; }
  .nav { flex-direction: column; align-items: flex-start; }

  /* Cabeceras de sección (título + botón "Añadir..."): en pantallas
     estrechas, si no caben en la misma línea, que bajen de línea en vez
     de desbordar la página hacia los lados. */
  .section-head { flex-wrap: wrap; row-gap: 10px; }
  .chart-card { padding: 1.1rem; }

  /* Conversión de Tablas a Tarjetas */
  .tbl-wrap { border: none; background: transparent; box-shadow: none; overflow: visible; }
  table, thead, tbody, th, td, tr { display: block; }
  thead tr { display: none; } /* Ocultar cabeceras en móvil */
  tr { background: var(--bg-card); margin-bottom: 12px; border-radius: 12px; border: 1px solid var(--border); box-shadow: var(--shadow-sm); padding: 6px 0; position: relative; }
  td { border: none; border-bottom: 1px solid var(--bg-app); position: relative; padding: 10px 16px 10px 45%; min-height: 42px; display: flex; align-items: center; justify-content: flex-end; text-align: right; }
  td:last-child { border-bottom: none; }
  /* La magia: inyecta el nombre de la columna a la izquierda */
  td::before { content: attr(data-label); position: absolute; left: 16px; width: 40%; white-space: nowrap; font-size: 11px; text-transform: uppercase; font-weight: 700; color: var(--text-sub); text-align: left; }
  
  .player-cell { justify-content: flex-end; text-align: right; }
  .td-actions { width: 100%; justify-content: flex-end; }
  .comp-grid { grid-template-columns: 1fr; } /* Comparador apilado en móvil */
  .comp-vs { display: none; }

  /* Bottom Navigation (Barra de app inferior) */
  /* ── Barra Inferior Estilo App (SÓLO MÓVIL) ── */
  .app { padding-bottom: 90px; }
  .nav { margin-bottom: 1rem; }
  .tabs { 
    position: fixed; 
    bottom: 0; 
    left: 0; 
    right: 0; 
    z-index: 999; 
    display: flex;
    flex-direction: row;
    justify-content: space-around;
    border-radius: 20px 20px 0 0; 
    border: none;
    border-top: 1px solid rgba(255, 255, 255, 0.3);
    padding: 10px 5px calc(10px + env(safe-area-inset-bottom)) 5px; 
    background: rgba(255, 255, 255, 0.85); 
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
    box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.05); 
    gap: 2px;
  }
  
  body.dark-theme .tabs { 
    background: rgba(13, 17, 23, 0.85);
    border-top: 1px solid rgba(255, 255, 255, 0.05);
    box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.5); 
  }

  .tab { 
    flex: 1;
    min-width: 0; /* ESTA ES LA CLAVE: Evita que el contenedor explote */
    display: flex;
    flex-direction: column; 
    align-items: center; 
    justify-content: center; 
    gap: 3px; 
    font-size: 10px; /* Tamaño app nativa */
    font-weight: 600;
    padding: 6px 2px;
    border-radius: 12px;
    background: transparent !important;
    color: var(--text-sub);
  }

  .tab svg { 
    width: 22px; 
    height: 22px; 
    margin-bottom: 2px;
    flex-shrink: 0;
  }
  
  .tab span { 
    display: block;
    width: 100%;
    text-align: center;
    overflow: hidden; 
    text-overflow: ellipsis; 
    white-space: nowrap; 
    line-height: 1.2; 
  }

  /* ── OPTIMIZACIONES NATIVAS MÓVIL ── */
  
  /* KPIs horizontales deslizables */
  .stats-row { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: 8px; flex-wrap: nowrap; margin-bottom: 1.25rem; }
  .stats-row::-webkit-scrollbar { display: none; }
  .sc { min-width: 140px; scroll-snap-align: start; flex-shrink: 0; padding: 1rem; }

  /* Filtros: en vez de una fila con scroll horizontal (donde el filtro de
     liga/temporada quedaba oculto hasta deslizar), se organizan en
     cuadrícula para verse todos de un vistazo, sin tener que buscarlos. */
  .filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); flex-wrap: wrap; overflow: visible; padding: 12px; gap: 8px; }
  .filters input, .filters select { flex-shrink: initial; width: 100%; min-width: 0; height: 44px; font-size: 16px; }

  /* Igual para los filtros de la pestaña "Jugadores" (fa-filter-row), que
     tenía el mismo problema de filtros difíciles de encontrar en móvil. */
  .fa-filter-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; padding: 12px; }
  .fa-filter-row input, .fa-filter-row select { width: 100%; min-width: 0; height: 44px; font-size: 16px; }
  .fa-year-toggle { grid-column: 1 / -1; justify-content: space-between; }
  .fa-year-btn { flex: 1; text-align: center; }

  /* Modales 100% optimizados al dedo */
  .modal { padding: 1.25rem; margin: 10px; max-height: 85vh; width: calc(100% - 20px); }
  .form-row { grid-template-columns: 1fr; gap: 12px; margin-bottom: 0.75rem; }
  .modal-actions { flex-direction: column-reverse; gap: 8px; margin-top: 1.5rem; }
  .btn-cancel, .btn-save { width: 100%; height: 44px; }

  /* Ajustes en Rumores para no depender del hover */
  .rumor-card { padding: 1rem; }
  .rh { flex-direction: column; gap: 6px; padding-right: 0; }
  .card-actions { position: relative; top: 0; right: 0; opacity: 1; justify-content: flex-end; margin-bottom: 8px; }
  
  /* Panel lateral de jugador a pantalla completa */
  .player-panel { width: 100%; border-left: none; }
  .pp-header { padding: 1rem; }
  .pp-body { padding: 1rem; }

  /* Filas de "logo actual" (Editar Equipo / Gestión de competiciones): en
     móviles muy estrechos, que el campo baje debajo del logo en vez de
     apretarse todos en la misma línea. */
  .eq-logo-edit { flex-wrap: wrap; }
}
  /* ── MODO LECTURA (Ocultar edición a visitantes por defecto) ── */
body:not(.admin-mode) .add-btn,
body:not(.admin-mode) .card-action-btn,
body:not(.admin-mode) .action-btn,
body:not(.admin-mode) .pc-edit-btn,
body:not(.admin-mode) .eq-action-btn,
body:not(.admin-mode) .del-player-btn,
body:not(.admin-mode) .del-comp-btn,
body:not(.admin-mode) .pp-tl-action-btn,
body:not(.admin-mode) .pp-add-mov-btn,
body:not(.admin-mode) .btn-secondary,
body:not(.admin-mode) .add-comp-row,
body:not(.admin-mode) .pp-notes-textarea,
body:not(.admin-mode) .pp-notes-saved,
body:not(.admin-mode) button[onclick="deleteCurrentPlayer()"],
body:not(.admin-mode) .admin-hint-text,
body:not(.admin-mode) .admin-only-tab {
    display: none !important;
}

/* Ajuste visual para que las tarjetas de jugador se vean bien sin el botón */
body:not(.admin-mode) .player-card.has-edit { 
    padding-right: 14px; 
}

/* ════════════════════════════════════════════════════════════════
   PÁGINA DEDICADA DEL JUGADOR — estilo plataforma deportiva
   ════════════════════════════════════════════════════════════════ */
.pj-page {
  display: none;
  position: fixed; inset: 0; z-index: 500;
  background: var(--bg-app);
  overflow-y: auto;
  animation: pjFadeIn 0.25s ease;
}
.pj-page.open { display: block; }
@keyframes pjFadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }

.pj-page-inner { max-width: 1100px; margin: 0 auto; padding: 1.5rem 1.5rem 4rem; }

.pj-back {
  background: var(--bg-card); border: 1px solid var(--border); color: var(--text-main);
  font-size: 13px; font-weight: 600; padding: 8px 14px; border-radius: 10px; cursor: pointer;
  margin-bottom: 1.25rem; transition: background-color 0.2s, border-color 0.2s;
}
.pj-back:hover { background: var(--bg-app); border-color: var(--border-hover); }

.pj-hero {
  position: relative;
  display: grid; grid-template-columns: auto 1fr auto; gap: 1.75rem; align-items: center;
  background: linear-gradient(135deg, var(--bg-card), var(--brand-purple-bg));
  border: 1px solid var(--border); border-radius: var(--radius-lg);
  padding: 1.75rem; box-shadow: var(--shadow-md); margin-bottom: 1.75rem;
}
.pj-hero::before {
  content: ''; position: absolute; top: 0; left: 0; right: 0; height: 4px;
  background: var(--brand-gradient); border-radius: var(--radius-lg) var(--radius-lg) 0 0;
}
.pj-hero-photo {
  width: 128px; height: 128px; border-radius: 20px; overflow: hidden;
  background: var(--bg-app); color: var(--c-blue); display: flex; align-items: center; justify-content: center;
  font-size: 36px; font-weight: 800; box-shadow: var(--shadow-md); flex-shrink: 0; border: 1px solid var(--border);
}
.pj-hero-info { min-width: 0; }
.pj-hero-flags { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; }
.pj-flag { font-size: 12px; font-weight: 600; color: var(--text-sub); background: var(--bg-card); border: 1px solid var(--border); padding: 3px 9px; border-radius: 20px; }
.pj-hero-name { font-size: 30px; font-weight: 800; letter-spacing: -0.5px; margin-bottom: 6px; line-height: 1.1; }
.pj-hero-sub { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 14px; color: var(--text-sub); font-weight: 600; margin-bottom: 10px; }
.pj-hero-team { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 15px; font-weight: 700; margin-bottom: 8px; }
.pj-team-name { color: var(--c-blue); }
.pj-hero-contract { display: flex; gap: 8px; flex-wrap: wrap; }
.pj-hero-actions { display: flex; flex-direction: column; gap: 8px; }

.pj-badge {
  display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700;
  padding: 5px 10px; border-radius: 8px; background: var(--bg-card); border: 1px solid var(--border); color: var(--text-main);
}
.pj-badge.green { background: var(--brand-orange-bg); color: var(--brand-orange); border-color: transparent; }
.pj-badge.amber { background: var(--brand-purple-bg); color: var(--brand-purple); border-color: transparent; }
.pj-badge.free { background: var(--brand-purple-bg); color: var(--brand-purple); }

.pj-section { margin-bottom: 2.25rem; }
.pj-section-title { font-size: 18px; font-weight: 800; margin-bottom: 1rem; letter-spacing: -0.3px; }

.pj-quickstats { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px; }
.pj-qs-card { background: linear-gradient(135deg, var(--bg-card), var(--brand-purple-bg)); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 14px; text-align: center; box-shadow: var(--shadow-sm); transition: transform 0.15s; }
.pj-qs-card:hover { transform: translateY(-2px); }
.pj-qs-n { font-size: 22px; font-weight: 800; }
.pj-qs-l { font-size: 11px; color: var(--text-sub); font-weight: 600; margin-top: 2px; text-transform: uppercase; letter-spacing: 0.3px; }

/* Timeline vertical de carrera */
.pj-timeline { position: relative; padding-left: 28px; }
.pj-timeline::before { content: ''; position: absolute; left: 13px; top: 6px; bottom: 6px; width: 2px; background: var(--border); }
.pj-tl-item { position: relative; margin-bottom: 16px; }
.pj-tl-dot {
  position: absolute; left: -28px; top: 0; width: 28px; height: 28px; border-radius: 50%;
  background: var(--bg-card); border: 2px solid var(--c-blue); display: flex; align-items: center; justify-content: center;
  overflow: hidden; box-shadow: var(--shadow-sm);
}
.pj-tl-card { background: linear-gradient(135deg, var(--bg-card), var(--brand-purple-bg)); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 12px 16px; box-shadow: var(--shadow-sm); transition: border-color 0.15s; }
.pj-tl-card:hover { border-color: var(--border-hover); }
.pj-tl-top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 4px; }
.pj-tl-team { font-weight: 700; font-size: 15px; color: var(--c-blue); cursor: pointer; }
.pj-tl-years { margin-left: auto; font-size: 12px; font-weight: 700; color: var(--text-sub); }
.pj-tl-meta { display: flex; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--text-sub); align-items: center; }

/* Etapas "Cedido" o "Two-Way": se desplazan un poco a la derecha y con una
   tarjeta más compacta/discreta, para que visualmente cuelguen del equipo
   "principal" de esa etapa en vez de leerse como un fichaje más al mismo
   nivel. Un pequeño conector horizontal une el punto de la línea de tiempo
   con la línea vertical principal, dejando claro que sigue siendo parte de
   la misma trayectoria. */
.pj-tl-item.pj-tl-loan { margin-left: 30px; }
.pj-tl-item.pj-tl-loan .pj-tl-card { padding: 8px 14px; background: linear-gradient(135deg, var(--bg-app), var(--bg-card)); }
.pj-tl-item.pj-tl-loan .pj-tl-team { font-size: 13px; }
.pj-tl-item.pj-tl-loan .pj-tl-dot::before {
  content: '';
  position: absolute;
  top: 50%;
  right: 100%;
  width: 22px;
  height: 2px;
  background: var(--border);
  transform: translateY(-50%);
}

/* Gráfico de evolución salarial (barras CSS) */
.pj-salary-bars { display: flex; align-items: flex-end; gap: 10px; overflow-x: auto; padding: 1rem; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); min-height: 200px; box-shadow: var(--shadow-sm); }
.pj-salary-col { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; min-width: 64px; height: 160px; }
.pj-salary-value { font-size: 10px; font-weight: 700; color: var(--text-sub); margin-bottom: 4px; white-space: nowrap; }
.pj-salary-bar { width: 28px; background: linear-gradient(180deg, var(--c-blue), var(--c-blue-bg)); border-radius: 6px 6px 0 0; transition: height 0.4s ease; }
.pj-salary-bar.empty { background: var(--border); }
.pj-salary-label { font-size: 10px; color: var(--text-sub); margin-top: 6px; font-weight: 600; white-space: nowrap; }

/* Movimientos oficiales */
.pj-movements { display: flex; flex-direction: column; gap: 10px; }
.pj-mov-card { display: flex; align-items: center; gap: 12px; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 12px 16px; box-shadow: var(--shadow-sm); }
.pj-mov-dot { width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 15px; flex-shrink: 0; }
.pj-mov-body { flex: 1; min-width: 0; }
.pj-mov-title { font-weight: 700; font-size: 14px; }
.pj-mov-sub { font-size: 12px; color: var(--text-sub); margin-top: 2px; }

/* Palmarés */
.pj-trophies {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pj-trophy-card {
  background: linear-gradient(135deg, var(--bg-card), var(--brand-purple-bg));
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 16px;
  text-align: left;
  box-shadow: var(--shadow-sm);
  transition: transform 0.15s;
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.pj-trophy-card:hover {
  transform: translateY(-3px);
}

.pj-trophy-icon {
  font-size: 26px;
  margin-bottom: 0;
  flex-shrink: 0;
  display: flex;
  align-items: center;
}

.pj-trophy-icon .comp-logo-lg {
  margin: 0;
}

.pj-trophy-comp {
  font-weight: 800;
  font-size: 14px;
  min-width: 130px;
  flex-shrink: 0;
}

.pj-trophy-year {
  font-size: 20px;
  font-weight: 800;
  color: var(--c-amber);
  margin: 2px 0;
}

.pj-trophy-team {
  font-size: 11px;
  color: var(--text-sub);
  font-weight: 600;
}

.pj-trophy-years {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 6px;
  margin-top: 0;
  flex: 1;
}

.pj-trophy-years .trophy-chip {
  background: var(--c-amber-bg);
  color: var(--c-amber);
}

/* Jugadores relacionados */
.pj-related { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
.pj-related-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 14px; text-align: center; cursor: pointer; box-shadow: var(--shadow-sm); transition: transform 0.15s, border-color 0.15s; }
.pj-related-card:hover { transform: translateY(-3px); border-color: var(--border-hover); }
.pj-related-avatar { width: 44px; height: 44px; margin: 0 auto 8px; border-radius: 50%; background: var(--bg-app); color: var(--brand-orange); display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 14px; border: 1px solid var(--border); }
.pj-related-name { font-weight: 700; font-size: 13px; }
.pj-related-sub { font-size: 11px; color: var(--text-sub); margin-top: 2px; }

@media (max-width: 720px) {
  .pj-hero { grid-template-columns: 1fr; text-align: center; }
  .pj-hero-photo { margin: 0 auto; }
  .pj-hero-flags, .pj-hero-sub, .pj-hero-team, .pj-hero-contract { justify-content: center; }
  .pj-hero-actions { flex-direction: row; justify-content: center; }
  .pj-page-inner { padding: 1rem 1rem 3rem; }
}

/* Botón "Compartir" de la página de jugador — visible siempre, no es edición */
.pj-share-btn {
  height: 36px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--border);
  background: var(--bg-card); color: var(--text-main); font-size: 13px; font-weight: 600;
  cursor: pointer; display: flex; align-items: center; gap: 6px; white-space: nowrap;
  transition: background-color 0.2s, border-color 0.2s;
}
.pj-share-btn:hover { background: var(--bg-app); border-color: var(--border-hover); }

/* Modal de edición de palmarés/trofeos */
.trophy-group { margin-bottom: 14px; }
.trophy-group-title { font-size: 12px; font-weight: 700; color: var(--text-sub); text-transform: uppercase; letter-spacing: 0.3px; margin-bottom: 6px; }
.trophy-group-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.trophy-chip {
  display: inline-flex; align-items: center; gap: 6px; background: var(--c-amber-bg); color: var(--c-amber);
  font-size: 12px; font-weight: 700; padding: 5px 8px 5px 10px; border-radius: 20px;
}
.trophy-chip button {
  background: none; border: none; color: inherit; cursor: pointer; font-size: 12px; opacity: 0.7;
  padding: 0; display: flex; align-items: center;
}
.trophy-chip button:hover { opacity: 1; }

/* ════════════════════════════════════════════════════════════════
   PÁGINA DEDICADA DEL EQUIPO
   ════════════════════════════════════════════════════════════════ */
.eqp-roster-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 14px; margin-top: 12px; }
.eqp-player-card {
  background: linear-gradient(135deg, var(--bg-card), var(--brand-purple-bg)); border: 1px solid var(--border); border-radius: var(--radius-md);
  padding: 14px; text-align: center; cursor: pointer; box-shadow: var(--shadow-sm);
  transition: transform 0.15s, border-color 0.15s;
}
.eqp-player-card:hover { transform: translateY(-3px); border-color: var(--border-hover); }
.eqp-player-photo {
  width: 56px; height: 56px; margin: 0 auto 8px; border-radius: 50%; overflow: hidden;
  background: var(--bg-app); color: var(--brand-orange); display: flex; align-items: center; justify-content: center;
  font-weight: 800; font-size: 16px; border: 1px solid var(--border);
}
.eqp-player-name { font-weight: 700; font-size: 13px; }
.eqp-player-meta { font-size: 11px; color: var(--text-sub); margin-top: 2px; }
.eqp-player-contract { font-size: 11px; font-weight: 600; margin-top: 6px; color: var(--text-main); }
.eqp-player-salary { font-size: 12px; font-weight: 800; color: var(--brand-orange); margin-top: 2px; }

.eqp-salary-wrap { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 1.25rem; box-shadow: var(--shadow-sm); }
.eqp-salary-grid { display: grid; grid-template-columns: 1fr 1.3fr; gap: 1.5rem; align-items: center; }
.eqp-pie-wrap { display: flex; flex-direction: column; align-items: center; gap: 14px; }
.eqp-pie { width: 150px; height: 150px; border-radius: 50%; flex-shrink: 0; box-shadow: var(--shadow-sm); }
.eqp-pie-legend { display: flex; flex-direction: column; gap: 6px; width: 100%; }
.eqp-legend-item { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: var(--text-main); }
.eqp-legend-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }

@media (max-width: 720px) {
  .eqp-salary-grid { grid-template-columns: 1fr; }
}

/* ════════════════════════════════════════════════════════════════
   PULIDO VISUAL FINAL — solo CSS (transiciones/transform con GPU,
   sin librerías ni peticiones extra, así que no afecta al rendimiento)
   ════════════════════════════════════════════════════════════════ */

/* Scroll más agradable dentro de las páginas dedicadas */
.pj-page { scroll-behavior: smooth; }
.pj-page::-webkit-scrollbar { width: 10px; }
.pj-page::-webkit-scrollbar-track { background: transparent; }
.pj-page::-webkit-scrollbar-thumb { background: var(--border); border-radius: 10px; }
.pj-page::-webkit-scrollbar-thumb:hover { background: var(--border-hover); }

/* Más aire entre bloques y cabeceras de sección más cuidadas */
.pj-page-inner { padding-top: 2rem; }
.pj-section { margin-bottom: 2.75rem; }
.pj-section-title {
  position: relative; padding-left: 12px; margin-bottom: 1.15rem;
}
.pj-section-title::before {
  content: ''; position: absolute; left: 0; top: 2px; bottom: 2px; width: 4px;
  background: var(--c-blue); border-radius: 4px;
}

/* Entrada suave de la cabecera y de cada sección al abrir la página */
.pj-hero { animation: pjRise 0.35s ease both; }
.pj-section { animation: pjRise 0.35s ease both; animation-delay: 0.05s; }
@keyframes pjRise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }

/* Tarjetas: transición más suave y consistente en todas (KPIs, trofeos, relacionados, plantilla) */
.pj-qs-card, .pj-trophy-card, .pj-related-card, .eqp-player-card, .pj-tl-card, .pj-mov-card {
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
.pj-qs-card:hover, .pj-trophy-card:hover, .pj-related-card:hover, .eqp-player-card:hover {
  box-shadow: var(--shadow-md);
}
.pj-mov-card:hover, .pj-tl-card:hover { border-color: var(--border-hover); }

/* Foto de cabecera con transición suave al cargar */
.pj-hero-photo, .eqp-player-photo, .pj-related-avatar {
  transition: transform 0.2s ease;
}
.eqp-player-card:hover .eqp-player-photo,
.pj-related-card:hover .pj-related-avatar {
  transform: scale(1.06);
}

/* Botones con feedback táctil sutil */
.pj-back, .pj-share-btn, .btn-save, .btn-cancel, .eq-action-btn {
  transition: transform 0.12s ease, background-color 0.18s ease, border-color 0.18s ease, opacity 0.18s ease;
}
.pj-back:active, .pj-share-btn:active { transform: scale(0.97); }

/* Barras de evolución salarial: transición ya existente, añadimos sombra sutil */
.pj-salary-bar { box-shadow: 0 -2px 6px rgba(0,0,0,0.08); }

/* Badges de competición con tipografía más cuidada */
.comp-badge { letter-spacing: 0.2px; font-weight: 700; }

/* Chips de trofeo con leve animación al añadir */
.trophy-chip { animation: pjPop 0.2s ease both; }
@keyframes pjPop { from { opacity: 0; transform: scale(0.85); } to { opacity: 1; transform: scale(1); } }

/* Gráfico circular del salary tracker con borde sutil para que destaque en fondos claros y oscuros */
.eqp-pie { border: 4px solid var(--bg-card); }

/* Estados vacíos más discretos y consistentes */
.pp-empty { text-align: center; padding: 1.5rem; font-style: normal; opacity: 0.75; }

/* Reduce el movimiento si el usuario lo prefiere (accesibilidad, coste cero) */
@media (prefers-reduced-motion: reduce) {
  .pj-hero, .pj-section, .trophy-chip { animation: none !important; }
  .pj-qs-card, .pj-trophy-card, .pj-related-card, .eqp-player-card, .pj-hero-photo, .eqp-player-photo, .pj-related-avatar {
    transition: none !important;
  }
}

/* Contenedor del gráfico de evolución salarial (SVG: barras + línea) */
.pj-salary-chart-scroll {
  background: linear-gradient(135deg, var(--bg-card), var(--brand-purple-bg)); border: 1px solid var(--border); border-radius: var(--radius-md);
  padding: 1rem; box-shadow: var(--shadow-sm); overflow-x: auto;
}

/* ── MAPA MUNDIAL DE EQUIPOS ── */
#mapa-map, #lgp-map {
  position: relative;
  box-shadow: var(--shadow-md);
  background: var(--bg-app);
}
#mapa-map .leaflet-container, #lgp-map .leaflet-container {
  background: var(--bg-app);
  font-family: 'Inter', system-ui, sans-serif;
}

.mapa-team-icon {
  width: 36px; height: 36px; border-radius: 50%;
  background: var(--bg-card);
  border: 2px solid var(--bg-card);
  box-shadow: 0 2px 6px rgba(0,0,0,0.25), 0 0 0 2px var(--accent);
  display: flex; align-items: center; justify-content: center; overflow: hidden;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.mapa-team-icon:hover { transform: scale(1.14); box-shadow: 0 4px 10px rgba(0,0,0,0.3), 0 0 0 2px var(--accent); z-index: 500; }
.mapa-team-icon img { width: 100%; height: 100%; object-fit: contain; padding: 4px; }
.mapa-team-icon-fallback { font-size: 11px; font-weight: 700; color: var(--accent); }

.mapa-cluster-icon {
  width: 40px; height: 40px; border-radius: 50%;
  background: linear-gradient(145deg, var(--accent), color-mix(in srgb, var(--accent) 70%, #000 30%));
  color: #fff;
  display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 13px;
  box-shadow: 0 3px 10px rgba(0,0,0,0.3), 0 0 0 5px color-mix(in srgb, var(--accent) 18%, transparent);
  border: 2px solid var(--bg-card);
}

/* Popup estilo "glass" que se adapta al tema. Se escapan bajo #mapa-map (y
   bajo #lgp-map, el mapa dentro de la página de cada Liga, que usa el mismo
   popup) para ganar en especificidad al CSS por defecto de Leaflet (que se
   carga después que style.css) — si no, el popup se quedaba con fondo
   blanco fijo de Leaflet mientras el texto sí cogía el color del tema,
   dejándolo casi invisible en modo oscuro. */
#mapa-map .leaflet-popup-content-wrapper, #lgp-map .leaflet-popup-content-wrapper {
  background: var(--bg-card) !important;
  color: var(--text-main) !important;
  border-radius: 14px !important;
  border: 1px solid var(--border);
  box-shadow: 0 10px 30px rgba(0,0,0,0.35) !important;
}
#mapa-map .leaflet-popup-tip, #lgp-map .leaflet-popup-tip { background: var(--bg-card) !important; box-shadow: none !important; }
#mapa-map .leaflet-popup-content, #lgp-map .leaflet-popup-content { margin: 14px 16px; color: var(--text-main); }
#mapa-map .leaflet-popup-close-button, #lgp-map .leaflet-popup-close-button { color: var(--text-sub) !important; }
#mapa-map .leaflet-popup-close-button:hover, #lgp-map .leaflet-popup-close-button:hover { color: var(--text-main) !important; }

.mapa-popup { min-width: 180px; text-align: center; }
.mapa-popup-logo { width: 48px; height: 48px; object-fit: contain; margin-bottom: 6px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.15)); }
.mapa-popup-name { font-weight: 700; font-size: 14.5px; color: var(--text-main); letter-spacing: -0.01em; }
.mapa-popup-lugar { font-size: 11.5px; color: var(--text-sub); margin: 3px 0 8px; }
.mapa-popup-comps { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; }

/* Controles de zoom modernizados, coherentes con el tema */
#mapa-map .leaflet-control-zoom {
  border: 1px solid var(--border) !important;
  border-radius: 10px !important;
  overflow: hidden;
  box-shadow: var(--shadow-md) !important;
}
#mapa-map .leaflet-control-zoom a {
  background: var(--bg-card) !important;
  color: var(--text-main) !important;
  border: none !important;
  width: 32px !important; height: 32px !important; line-height: 32px !important;
  font-size: 16px;
  transition: background-color 0.15s ease;
}
#mapa-map .leaflet-control-zoom a:hover { background: var(--bg-app) !important; }
#mapa-map .leaflet-control-zoom-in { border-bottom: 1px solid var(--border) !important; }
#mapa-map .leaflet-control-attribution {
  background: color-mix(in srgb, var(--bg-card) 82%, transparent) !important;
  color: var(--text-sub) !important;
  border-radius: 8px 0 0 0;
  font-size: 10.5px;
}
#mapa-map .leaflet-control-attribution a { color: var(--text-sub) !important; }

/* ── ADMIN: revisión de temporada de trofeos ── */
/* Estas dos listas del panel Admin ("Últimas etapas añadidas aquí" y
   "Temporada de los trofeos") pueden crecer mucho a medida que se usa la
   app, y antes empujaban todo el resto del panel hacia abajo, obligando a
   hacer scroll larguísimo para llegar a las siguientes secciones. Con una
   altura máxima y scroll propio se quedan como una "ventanita" fija dentro
   de su tarjeta, y el resto del Admin se puede recorrer con normalidad. */
#qa-recent-list, #admin-trophy-review-list {
  max-height: 260px;
  overflow-y: auto;
  padding-right: 4px;
}
#qa-recent-list .pp-timeline-item { margin-bottom: 6px; }
#qa-recent-list .pp-timeline-item:last-child { margin-bottom: 0; }

.admin-trophy-row {
  display: grid; grid-template-columns: 1.2fr 1fr 90px 80px 32px;
  align-items: center; gap: 10px; padding: 8px 4px; border-bottom: 1px solid var(--border);
  font-size: 13px;
}
.admin-trophy-row:last-child { border-bottom: none; }
.admin-trophy-team { font-weight: 600; color: var(--text-main); }
.admin-trophy-year-input { height: 32px; padding: 0 8px; font-size: 13px; }
.admin-trophy-season { color: var(--c-amber); font-weight: 600; font-size: 12px; white-space: nowrap; }

/* ── FICHAJES ESTRELLA: carrusel animado en Inicio ── */
.estrella-ticker-wrap {
  overflow: hidden;
  -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 24px, #000 calc(100% - 24px), transparent 100%);
  mask-image: linear-gradient(90deg, transparent 0, #000 24px, #000 calc(100% - 24px), transparent 100%);
}
.estrella-ticker-track {
  display: flex;
  gap: 14px;
  width: max-content;
  animation: estrella-scroll linear infinite;
  animation-duration: calc(var(--estrella-count, 3) * 6.5s);
}
.estrella-ticker-track:hover { animation-play-state: paused; }
@keyframes estrella-scroll {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}
.estrella-card {
  display: flex; align-items: center; gap: 14px;
  background: linear-gradient(135deg, var(--bg-card), var(--brand-purple-bg));
  border: 1px solid rgba(124, 44, 214, 0.22);
  border-radius: var(--radius-md);
  padding: 16px;
  box-shadow: var(--shadow-md);
  position: relative;
  overflow: hidden;
  cursor: pointer;
  transition: transform 0.2s;
  width: 380px;
  flex-shrink: 0;
}
.estrella-card:hover { transform: translateY(-2px); }
@media (max-width: 640px) {
  .estrella-card { width: 300px; }
}
@media (prefers-reduced-motion: reduce) {
  .estrella-ticker-track { animation: none; }
}

/* ── PARTIDOS RECIENTES: carrusel animado en Inicio (mismo mecanismo que
   el ticker de Fichajes Estrella, reutilizando .estrella-ticker-wrap/track
   para el scroll infinito) ── */
.partido-ticker-card {
  display: flex; flex-direction: column; gap: 10px;
  background: linear-gradient(135deg, var(--bg-card), var(--brand-blue-bg));
  border: 1px solid rgba(37, 99, 235, 0.22);
  border-radius: var(--radius-md);
  padding: 14px 16px;
  box-shadow: var(--shadow-md);
  cursor: pointer;
  transition: transform 0.2s;
  width: 300px;
  flex-shrink: 0;
}
.partido-ticker-card:hover { transform: translateY(-2px); }
.partido-ticker-meta {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  font-size: 11px; color: var(--text-sub);
}
.partido-ticker-row {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.partido-ticker-team {
  display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0;
  font-size: 13px; font-weight: 700; color: var(--text-main);
}
.partido-ticker-team span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.partido-ticker-score {
  font-size: 14px; font-weight: 800; color: var(--brand-blue); flex-shrink: 0;
}
@media (max-width: 640px) {
  .partido-ticker-card { width: 240px; }
}

/* ════════════════════════════════════════════════════════════════
   PIE DE PÁGINA — beta, agradecimientos, donaciones, premium, contacto
   ════════════════════════════════════════════════════════════════ */
.site-footer {
  margin-top: 2.5rem;
  padding-top: 1.75rem;
  border-top: 1px solid var(--border);
}
.site-footer-badge {
  display: inline-block;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--brand-orange);
  background: var(--brand-orange-bg);
  border: 1px solid rgba(242, 96, 12, 0.25);
  border-radius: 20px;
  padding: 7px 14px;
  margin-bottom: 1.5rem;
}
.site-footer-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 1.5rem;
  margin-bottom: 1.5rem;
}
.site-footer-col h4 {
  font-size: 12.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  color: var(--text-main);
  margin-bottom: 8px;
}
.site-footer-col p {
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--text-sub);
  margin: 0;
}
.site-footer-col a {
  color: var(--brand-blue);
  font-weight: 600;
  text-decoration: none;
}
.site-footer-col a:hover { text-decoration: underline; }
.site-footer-kofi {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  font-size: 13px;
  font-weight: 700;
  color: #fff !important;
  background: linear-gradient(135deg, #FF5E5B, #FF9166);
  border-radius: 8px;
  padding: 8px 14px;
  text-decoration: none !important;
  box-shadow: 0 3px 10px -2px rgba(255, 94, 91, 0.45);
  transition: transform 0.2s ease;
}
.site-footer-kofi:hover { transform: translateY(-1px); }
.site-footer-bottom {
  font-size: 11.5px;
  color: var(--text-sub);
  text-align: center;
  padding-top: 1.25rem;
  border-top: 1px solid var(--border);
}
@media (max-width: 640px) {
  .site-footer-grid { grid-template-columns: 1fr; gap: 1.25rem; }
}

/* ── LIGAS ── */
.comp-logo-xl { width: 108px; height: 108px; border-radius: 18px; }
.ligas-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 16px; }
.liga-card {
  background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md);
  padding: 22px 16px; text-align: center; cursor: pointer; box-shadow: var(--shadow-sm);
  transition: transform 0.15s, border-color 0.15s;
}
.liga-card:hover { transform: translateY(-3px); border-color: var(--border-hover); }
.liga-card-logo-wrap { display: flex; justify-content: center; margin-bottom: 12px; }
.liga-grid-logo { width: 64px; height: 64px; border-radius: 14px; object-fit: contain; background: var(--bg-app); border: 1px solid var(--border); flex-shrink: 0; }
.liga-grid-logo-placeholder { width: 64px; height: 64px; border-radius: 14px; font-size: 22px; }
.liga-card-name { font-weight: 800; font-size: 15px; }
.liga-card-sub { font-size: 11px; color: var(--text-sub); margin-top: 3px; }
.liga-map-team-icon {
  width: 46px; height: 46px; border-radius: 50%;
  background: var(--bg-card);
  border: 2px solid var(--bg-card);
  box-shadow: 0 2px 6px rgba(0,0,0,0.25), 0 0 0 2px var(--accent);
  display: flex; align-items: center; justify-content: center; overflow: hidden;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.liga-map-team-icon:hover { transform: scale(1.14); box-shadow: 0 4px 10px rgba(0,0,0,0.3), 0 0 0 2px var(--accent); z-index: 500; }
.liga-map-team-icon img { width: 100%; height: 100%; object-fit: contain; padding: 5px; }
.liga-map-team-icon-fallback { font-size: 13px; font-weight: 700; color: var(--accent); }

/* ── LIGAS: fundación por temporada + edición/eliminación por temporada ── */
.lgp-team-card { position: relative; }
/* Los botones de editar/quitar equipo de cada tarjeta dependían de un
   :hover que solo estaba enlazado a .rumor-card (la regla de Rumores), así
   que en las tarjetas de equipo de la ficha de Liga nunca llegaban a
   hacerse visibles en escritorio (opacity:0 permanente) — solo se veían en
   móvil, donde otra regla aparte los fuerza a opacity:1. Aquí se muestran
   siempre, sin depender del hover, para que también se vean bien en
   pantalla completa de ordenador. Para quien no es admin no cambia nada:
   esos botones ya se ocultan por completo con la regla
   "body:not(.admin-mode) .card-action-btn" de más abajo. */
.lgp-team-card .card-actions { opacity: 1; }
.lgp-foundation-warning {
  background: var(--c-red-bg); border: 1px solid var(--c-red); color: var(--c-red);
  border-radius: var(--radius-md); padding: 12px 14px; font-size: 12.5px; margin-bottom: 14px; line-height: 1.6;
}
.lgp-foundation-warning strong { font-weight: 800; }
.lgp-foundation-chip { display: inline-flex; align-items: center; gap: 4px; background: var(--bg-card); border: 1px solid var(--c-red); border-radius: 20px; padding: 3px 8px 3px 10px; margin: 3px 4px 0 0; font-weight: 700; }
.lgp-foundation-chip .card-action-btn { width: 22px; height: 22px; border-radius: 50%; }

/* ── RESULTADOS HISTÓRICOS (rondas + clasificaciones dentro de la ficha de Liga) ── */
.rh-standings-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 16px; margin-bottom: 22px;
}
/* Variante "enganchada" justo debajo de los partidos de su propio grupo
   (en vez de las clasificaciones sueltas arriba del todo de la sección). */
.rh-standings-grid-inline { margin-top: 14px; margin-bottom: 0; }
.rh-standings-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 14px; overflow: hidden; }
.rh-round { margin-bottom: 22px; }
.rh-round-title {
  font-size: 13px; font-weight: 800; letter-spacing: 0.3px; text-transform: uppercase;
  color: #fff; background: var(--brand-gradient);
  display: inline-block; padding: 5px 14px; border-radius: 20px; margin-bottom: 10px;
}
.rh-matches { display: flex; flex-direction: column; gap: 6px; }
.rh-match {
  display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px;
  background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md);
  padding: 10px 14px; font-size: 13.5px;
}
.rh-side { display: flex; min-width: 0; }
.rh-home { justify-content: flex-end; }
.rh-away { justify-content: flex-start; }

/* Chip de equipo: escudo + nombre + abreviatura de país, reutilizado en
   partidos y clasificaciones. */
.rh-team-chip {
  display: inline-flex; align-items: center; gap: 7px; min-width: 0; cursor: pointer;
  border-radius: 8px; padding: 2px 4px; transition: background 0.15s ease;
}
.rh-team-chip:hover { background: var(--bg-app); }
.rh-team-logo { flex: 0 0 auto; display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; }
.rh-team-logo img { width: 20px; height: 20px; }
.rh-team-name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rh-team-country {
  font-size: 9.5px; font-weight: 800; letter-spacing: 0.3px; color: var(--text-sub);
  background: var(--bg-app); border: 1px solid var(--border); border-radius: 5px; padding: 1px 4px; margin-left: 2px;
  white-space: nowrap;
}

.rh-vs { text-align: center; white-space: nowrap; font-weight: 800; color: var(--brand-orange); display: flex; align-items: center; gap: 6px; justify-content: center; flex-wrap: wrap; }
.rh-half { font-size: 11px; font-weight: 500; color: var(--text-sub); }
.rh-leg { font-size: 12.5px; font-weight: 700; }
.rh-leg em { font-style: normal; font-size: 10.5px; font-weight: 500; color: var(--text-sub); }
.rh-leg-sep { color: var(--border-hover); margin: 0 2px; }
/* Fecha del partido, debajo de su marcador. En partidos de un solo
   resultado (grupo por jornada, partido único) va suelta dentro de
   .rh-vs: como .rh-vs ya es flex-wrap, flex-basis:100% la manda a su
   propia línea igual que .rh-agg. En partidos con varios legs seguidos
   (ver .rh-leg-block) va pegada a SU marcador, no a todo el bloque. */
.rh-date {
  display: block; flex-basis: 100%; text-align: center;
  font-size: 10.5px; font-weight: 500; color: var(--text-sub); margin-top: 1px;
}
/* Envuelve un leg (marcador + descanso) junto con SU fecha, en columna,
   para que cuando haya varios legs en la misma línea (separados por
   rh-leg-sep) cada uno lleve su fecha debajo sin mezclarse con la de los
   demás. */
.rh-leg-block { display: inline-flex; flex-direction: column; align-items: center; }
.rh-leg-block .rh-date { flex-basis: auto; margin-top: 0; }
/* El marcador global de la eliminatoria va SIEMPRE en su propia línea,
   debajo de los resultados de ida/vuelta (flex-basis:100% fuerza el salto
   de línea dentro del contenedor flex .rh-vs, en vez de quedar pegado al
   lado del último resultado cuando hay hueco). La fecha del global (la de
   la vuelta, que es la que decide el pase) va a su derecha. */
.rh-agg {
  display: block; flex-basis: 100%; text-align: center;
  font-size: 10.5px; font-weight: 700; color: var(--brand-purple); margin-top: 3px;
}
.rh-agg-date { font-size: 10px; font-weight: 500; color: var(--text-sub); margin-left: 5px; }
/* Partido "de más" en una eliminatoria al mejor de N: se jugó (o al menos
   aparece en el JSON) después de que la serie ya estuviera matemáticamente
   decidida, así que no cuenta para el resultado de la serie. Se muestra
   atenuado y tachado para que se note a simple vista que es un dato raro,
   sin llegar a ocultarlo del todo (por si hace falta revisarlo). */
.rh-leg-extra { opacity: 0.5; text-decoration: line-through; cursor: help; }
.rh-series-warn { font-size: 11px; cursor: help; }

/* Jornadas dentro de la fase de grupos: un sub-bloque por jornada, con un
   título más discreto que el de la ronda/grupo (para que quede claro que
   está DENTRO de ese grupo, no al mismo nivel). */
.rh-jornada { margin-bottom: 14px; }
.rh-jornada-title {
  font-size: 11.5px; font-weight: 700; color: var(--text-sub);
  margin: 0 0 6px 2px; text-transform: uppercase; letter-spacing: 0.3px;
}

/* Bandera del equipo (alternativa a la abreviatura de país en móvil, ver
   media query de abajo). */
.rh-team-flag { display: none; font-size: 13px; margin-left: 3px; line-height: 1; }

/* Clasificación: la celda "Equipo" lleva el chip, así que su fila en móvil
   (donde las td se convierten en tarjetas) necesita alinear el chip a la
   izquierda en vez de heredar el text-align:right genérico de las demás
   celdas numéricas. */
.rh-standings-team-cell { justify-content: flex-start !important; text-align: left !important; }
.rh-standings-team-cell .rh-team-chip { padding-left: 0; }

/* Quién gana la eliminatoria */
.rh-team-winner .rh-team-name { font-weight: 800; color: var(--text-main); }
.rh-team-loser { opacity: 0.55; }
.rh-team-loser .rh-team-name { font-weight: 500; }
.rh-winner-badge {
  display: inline-flex; align-items: center; justify-content: center;
  width: 15px; height: 15px; border-radius: 50%; background: var(--c-green);
  color: #fff; font-size: 9px; font-weight: 900; flex: 0 0 auto;
}

/* Quién clasifica dentro de un grupo */
.rh-qualify-note { font-size: 11px; font-weight: 700; color: var(--c-green); margin: -4px 0 10px; }
/* Nota de "clasificación calculada automáticamente" (cuando el JSON no
   traía ya la tabla final del grupo): se distingue del aviso normal de
   clasificados con un tono neutro en vez de verde, para dejar claro que es
   un dato deducido, no el oficial de la fuente. */
.rh-qualify-note-auto { color: var(--text-sub); }
.rh-qualified-row { background: var(--c-green-bg); }
.rh-qualified-row .rh-standings-team-cell .rh-team-chip .rh-team-name { font-weight: 800; }
/* Columna "Pasa a" (a qué grupo/ronda siguiente va cada equipo), solo
   aparece cuando TODOS los equipos del grupo pasan de fase. */
.rh-next-round { font-size: 11.5px; font-weight: 600; color: var(--brand-purple); white-space: nowrap; }

/* Puntos a favor / en contra en la clasificación: color del +/- según sea
   positivo o negativo (el propio dato de PF/PC va sin colorear). */
.rh-diff-pos { color: var(--c-green); font-weight: 700; }
.rh-diff-neg { color: var(--c-red); font-weight: 700; }

@media (max-width: 768px) {
  .rh-match { grid-template-columns: 1fr; text-align: center; gap: 8px; padding: 14px; }
  .rh-side { justify-content: center; }
  .rh-team-name { white-space: normal; }
  .rh-vs { order: 2; }
  .rh-home { order: 1; }
  .rh-away { order: 3; }

  /* Las tarjetas de clasificación pasan de "una al lado de otra" (que se
     veían aplastadas) a apiladas y a todo el ancho disponible. */
  .rh-standings-grid { grid-template-columns: 1fr; }

  /* En móvil, la bandera del país ocupa menos y se lee más rápido que la
     abreviatura de 3 letras — así que se intercambian aquí. */
  .rh-team-country { display: none; }
  .rh-team-flag { display: inline; }

  /* PF / PC / +/- de la clasificación: solo en escritorio, ocupan
     demasiado en la vista "tarjeta" de móvil. */
  .rh-col-desktop { display: none !important; }
}
