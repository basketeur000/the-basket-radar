// api/extract-boxscore.js
// Solo administradores: cada llamada gasta cuota de Gemini. Se exige el token de sesión de Firebase (cabecera Authorization)
// y se comprueba contra las reglas de Firestore (ver verifyAdmin más abajo).

// ── Comprobación de administrador (sin correos ni claves en el código) ──────────────────────────────────────────
// Se le pregunta a Firestore, con el token de sesión del propio usuario, si puede leer un documento que las reglas de
// seguridad reservan SOLO a los administradores (apremiumUsers/admin_probe): así la única fuente de verdad de quién es
// admin son las reglas de Firestore.
//   · 200 / 404 → las reglas permiten leer (404 = el documento no existe, pero el acceso está permitido) → es admin
//   · 403 → las reglas lo deniegan → no es admin   ·   401 → token no válido o caducado
// Variable de entorno opcional: FIREBASE_PROJECT_ID (por defecto el de la app; el id de un proyecto no es un secreto).
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'mercado-euroliga';
async function verifyAdmin(req) {
  const h = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  const idToken = String(h).replace(/^Bearer\s+/i, '').trim();
  if (!idToken) return { ok: false, status: 401, error: 'Falta iniciar sesión como admin' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/(default)/documents/apremiumUsers/admin_probe`, {
      headers: { Authorization: `Bearer ${idToken}` }, signal: ctrl.signal
    });
    if (r.status === 200 || r.status === 404) return { ok: true };
    if (r.status === 401) return { ok: false, status: 401, error: 'Sesión no válida o caducada: vuelve a iniciar sesión' };
    if (r.status === 403) return { ok: false, status: 403, error: 'Esta cuenta no es de administrador' };
    return { ok: false, status: 502, error: `No se pudo comprobar la sesión (Firestore respondió ${r.status})` };
  } catch (e) {
    return { ok: false, status: 502, error: 'No se pudo comprobar la sesión: ' + (e.name === 'AbortError' ? 'tiempo agotado' : e.message) };
  } finally { clearTimeout(timer); }
}
export const config = { api: { bodyParser: { sizeLimit: '10mb' } } };

const BASE_SCHEMA_PROMPT = `Eres un extractor de actas de baloncesto. Te paso una imagen o PDF de una hoja de estadísticas (acta / box score).

IMPORTANTE: vas a recibir actas de MUY distintas procedencias y formatos: FIBA Box Score, federaciones nacionales (España/FEB, Cataluña, Turquía, Lituania, Francia, Israel...), exportes tipo Genius Sports, tablas estilo NBA con "INDEX"/"PIR", etc., en español, catalán, inglés, francés, turco, lituano u otros idiomas. El ORDEN y las ETIQUETAS de las columnas cambian mucho de una acta a otra: por ejemplo, a veces "Puntos" es la segunda columna (justo tras el nombre, antes incluso que los minutos) y otras veces es la ÚLTIMA columna de toda la fila; a veces los rebotes van Ofensivo-Defensivo-Total y otras Defensivo-Ofensivo-Total. NUNCA deduzcas qué es una columna por su posición en la fila: identifica SIEMPRE cada columna leyendo el texto exacto de su cabecera. Si el acta imprime una leyenda/legend al pie explicando las abreviaturas (muy habitual: "Legend", "Leyenda", "Leyendas"), esa leyenda es la referencia definitiva para ESA acta en concreto, por encima de cualquier suposición general.

Devuelve SOLO JSON (sin texto, sin markdown), con este esquema exacto:
{
  "date": "YYYY-MM-DD",
  "hora": "HH:MM" (24h, solo si aparece impresa en el acta; si no, null),
  "sede": "nombre del pabellón" (solo si aparece impreso en el acta; si no, null),
  "homeTeam": "nombre tal cual aparece impreso",
  "awayTeam": "nombre tal cual aparece impreso",
  "homeScore": number, "awayScore": number,
  "homePlayers": [{"name":"Nombre Apellido","min":"MM:SS","pts":n,"t2c":n,"t2i":n,"t3c":n,"t3i":n,"tlc":n,"tli":n,"rebO":n,"rebD":n,"reb":n,"ast":n,"per":n,"rob":n,"tap":n,"pf":n,"fr":n,"val":n,"dnp":bool}],
  "awayPlayers": [ ... mismo formato ... ]
}

REGLAS GENERALES:
- Antes de rellenar nada, localiza la fila de cabeceras de la tabla y lee el texto exacto de cada columna (y de cada subcolumna, si una columna se divide en dos, como "M/A" o "D/I"). No copies un número en un campo solo porque "está en esa posición" en otras actas que hayas visto: cada acta puede tener un orden distinto.
- "hora" y "sede" son opcionales: solo rellénalos si el acta los imprime explícitamente (muchas actas no traen ninguno de los dos). No los inventes ni los deduzcas.
- "min" = minutos EXACTAMENTE como aparecen impresos en el acta, en formato sexagesimal "MM:SS" (ej. "23:21"). NUNCA los conviertas a decimal (mal: "23.4" o "23,4"; bien: "23:21"). Cópialos carácter a carácter tal cual estén escritos en la imagen, sin redondear ni recalcular nada. Si el acta solo trae minutos enteros sin segundos (ej. "23'" o "23"), usa "23:00". Si no hay minutado para ese jugador, usa null (no "0:00").
- Un jugador puede aparecer marcado como no jugado de formas distintas según el acta: "DNP", "NJ", "--:--", "0:00" o con la celda de minutos en blanco. En cualquiera de esos casos, dnp:true y el resto de campos numéricos en null.
- NUNCA incluyas como si fuera un jugador la fila de totales de equipo (suele ir etiquetada "Equipo/Entrenador", "Team/Coach", "Totale", "Totales", "Total" o similar, normalmente justo antes o después de la fila de sumas de la tabla): esas filas no van dentro de homePlayers/awayPlayers, son solo el total del equipo.
- Si un campo no aparece impreso en el acta, usa null (no inventes ceros).
- Usa Mayúscula inicial normal para los nombres (no TODO MAYÚSCULAS), respeta acentos.

TIROS DE CAMPO (t2c/t2i, t3c/t3i):
- "t2c"/"t2i" = tiros de 2 puntos convertidos/intentados. "t3c"/"t3i" = tiros de 3 convertidos/intentados. "tlc"/"tli" = tiros libres convertidos/intentados. Si el acta trae el formato "C/I" o "M/A" o "D/I" (ej. "4/7"), separa convertidos e intentados en esos dos campos.
- OJO: muchas actas (sobre todo formato FIBA, pero no solo) traen, ADEMÁS de las columnas separadas "2 Points"/"2 puntos" y "3 Points"/"3 puntos", una columna combinada de tiros de campo totales (2+3 puntos juntos), etiquetada como "Field Goals", "Tiros de campo", "Tirs de camp", "FG", "Tirs Tot" o similar. Esa columna combinada NO se usa nunca para rellenar t2c/t2i/t3c/t3i: ignórala por completo. "t2c"/"t2i" salen EXCLUSIVAMENTE de la columna de 2 puntos, y "t3c"/"t3i" EXCLUSIVAMENTE de la de 3 puntos.
- Caso especial: si el acta NO trae ninguna columna separada de "2 puntos" (solo el total combinado de tiros de campo y, aparte, los triples), calcula t2c = (convertidos del total de campo) − (triples convertidos) y t2i = (intentados del total de campo) − (triples intentados).
- Si una columna de "2 puntos" está etiquetada como parcial o de una zona concreta (p. ej. "2 pts Ext"/"2 puntos exteriores", que no cuenta los tiros cercanos al aro), NO la uses directamente para t2c/t2i: aplica en su lugar la resta del punto anterior (total de campo − triples).

PUNTOS vs VALORACIÓN/EFICIENCIA (pts vs val) — es el error más habitual, presta especial atención:
- "pts" = puntos anotados en el partido. Etiquetas típicas: "PTS", "Pts", "Puntos", "Ptos", "Points".
- "val" = valoración / índice de rendimiento (una métrica compuesta, casi siempre distinta de los puntos: puede ser mucho más alta, mucho más baja, o incluso negativa). Etiquetas típicas: "VAL", "EF", "EFF", "Eficiencia", "Efficiency", "PIR", "INDEX", "Eval", "IP".
- Estas dos columnas suelen ir PEGADAS entre sí, normalmente cerca del final de la fila (ej. orden "+/-, EF, PTS" o "+/-, VAL, PTS"), y son fáciles de intercambiar. Verifica columna por columna, según su cabecera exacta, cuál es cuál — nunca asumas que "la última" es PTS ni que la que está justo antes es PTS.
- Autocomprobación obligatoria antes de responder: "pts" debe coincidir con 2×t2c + 3×t3c + tlc (con margen de error de OCR). Si el número que ibas a poner en "pts" no cuadra con esa suma pero el de la columna de al lado sí, es señal de que has confundido "pts" con "val" (o viceversa): corrígelo.
- Si "val" aparece impreso, rellénalo; si no aparece ninguna columna de valoración/eficiencia en el acta, déjalo en null.

REBOTES (rebO/rebD/reb):
- El orden de las subcolumnas de rebotes cambia según el acta: puede ir Ofensivo-Defensivo-Total ("OR/DR/TOT", "Ro/Rd/Rt", "RO/RD/RT") o Defensivo-Ofensivo-Total ("D/O/T"). Lee la cabecera de cada subcolumna para saber cuál es cuál; no asumas que la primera es siempre la ofensiva.
- "reb" = rebotes totales. Si el acta solo trae el total sin desglose, deja rebO y rebD en null y rellena solo "reb".

OTRAS ESTADÍSTICAS (ast/per/rob/tap) — usa la leyenda impresa si la hay; si no, estas equivalencias orientativas en distintos idiomas:
- Asistencias -> "ast": AS, AST, Ast, Asistencias, Assists.
- Pérdidas -> "per": TO, PER, Per, PD, Pérdidas, Turnovers, Trn, BP ("Balles Perdues" en francés), KL (lituano).
- Robos/recuperaciones -> "rob": ST, STL, Rob, Robos, Recuperaciones, REC, Rec, Steals.
- Tapones a favor -> "tap": BS, TAP, Tap, Tapones, Blocks, Blk, BM (lituano), Contres (francés, cuidado: en formatos franceses "Contres" normalmente son tapones puestos, no recibidos). Si la columna de tapones/blocks se divide en dos (a favor/en contra, hechos/recibidos, "Fav/Com", o dos subcolumnas sin etiqueta clara tipo "M/R"), usa SOLO la de a favor/hechos para "tap"; la de en contra/recibidos no forma parte de este esquema, ignórala.
- Una misma sigla puede significar cosas distintas según el idioma o el acta (p. ej. "RO" es "Rebote Ofensivo" en unas actas y "Robo" en otras): fíjate en qué bloque de columnas está (dentro de la sección "Rebotes" vs. una columna suelta) y, si existe, en la leyenda impresa, para no confundirlas.
- Faltas -> "pf" (faltas personales cometidas) y "fr" (faltas recibidas/provocadas). Etiquetas típicas: sección "Fouls"/"Faltas" con dos subcolumnas, normalmente "PF"/"FD" (Personal Fouls / Fouls Drawn), "FC"/"FR" (Faltas Cometidas / Faltas Recibidas), o en francés "F"/"Fpr" (Fautes / Fautes Provoquées). La cometida siempre es la que suma faltas del propio jugador; la recibida es la que le pitan a favor. MUCHAS actas no traen este desglose (o no traen faltas en absoluto): si no aparece ninguna de las dos columnas, deja "pf" y "fr" en null, no inventes ceros. Si solo aparece una columna de faltas sin desglosar en cometidas/recibidas, esa columna suele ser "pf" (faltas cometidas); deja "fr" en null.
- FORMATO DE NOMBRE OBLIGATORIO: "name" siempre en formato "Nombre Apellido" (ej. "Facundo Campazzo"), NUNCA "APELLIDO, NOMBRE" ni "APELLIDO NOMBRE" ni todo en mayúsculas. Si el acta trae el apellido primero (ej. "Campazzo, Facundo" o "Tavares Walter"), inviértelo al orden Nombre Apellido antes de devolverlo.`;

// Si tenemos la lista de jugadores ya registrados en la base de datos, se la
// pasamos a Gemini como referencia obligatoria (ground truth): así resuelve
// abreviaturas ("W. Hernangómez"), formatos invertidos ("Campazzo, Facundo")
// o erratas de OCR contra el nombre canónico que ya usamos en la app, en vez
// de dejarlo solo en manos del matching por similitud del frontend.
function buildSchemaPrompt(knownPlayers) {
  if (!Array.isArray(knownPlayers) || knownPlayers.length === 0) return BASE_SCHEMA_PROMPT;
  return `${BASE_SCHEMA_PROMPT}
- COTEJO CON BASE DE DATOS: aquí tienes la lista de jugadores ya registrados en la base de datos, úsala como referencia obligatoria para el campo "name":
${JSON.stringify(knownPlayers)}
  Si el nombre que aparece en el acta (abreviado, invertido, con erratas de OCR, etc.) corresponde claramente a uno de esta lista, DEVUELVE el nombre EXACTO tal cual está escrito en la lista (mismos acentos y grafía). Ejemplos: "RUBIO, R." o "R. RUBIO" -> si en la lista existe "Ricky Rubio", devuelve "Ricky Rubio". Si un jugador del acta no aparece en la lista, deduce su nombre real y aplica igualmente el formato "Nombre Apellido" en Capital Case.`;
}

// gemini-2.5-flash acabó descontinuado; a día de hoy el vigente es este.
// Si vuelve a pasar, revisa en Google AI Studio qué modelo tienes disponible.
const MODEL = 'gemini-3.5-flash-lite';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function callGemini(base64, mediaType, knownPlayers) {
  const maxAttempts = 4;
  let lastError;
  const schemaPrompt = buildSchemaPrompt(knownPlayers);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: schemaPrompt },
            { inlineData: { mimeType: mediaType, data: base64 } }
          ]
        }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });

    const data = await response.json();

    // 503 (modelo saturado) y 429 (rate limit) son transitorios: merece la
    // pena reintentar con espera creciente en vez de fallar a la primera.
    // Un 404/400 (modelo mal escrito, API key inválida, etc.) no se
    // arregla reintentando, así que ahí se corta enseguida.
    const status = data.error && data.error.code;
    if (status === 503 || status === 429) {
      lastError = data.error.message;
      if (attempt < maxAttempts) { await sleep(attempt * 1500); continue; }
      throw new Error(`Modelo saturado tras ${maxAttempts} intentos: ${lastError}`);
    }
    if (data.error) throw new Error(data.error.message);

    return data;
  }
  throw new Error(lastError || 'Error desconocido llamando a Gemini');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const auth = await verifyAdmin(req);
  if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
  const { base64, mediaType, knownPlayers = [] } = req.body; // 'image/png', 'image/jpeg' o 'application/pdf'

  try {
    const data = await callGemini(base64, mediaType, knownPlayers);
    // Gemini devuelve el JSON en formato string dentro de parts[0].text
    const jsonString = data.candidates[0].content.parts[0].text;
    const parsed = JSON.parse(jsonString);
    // El prompt le pide a Gemini que devuelva "min" en "MM:SS" tal cual el
    // acta, pero en la práctica a veces lo ignora y lo sigue convirtiendo a
    // decimal por su cuenta. En vez de fiarnos solo del prompt, normalizamos
    // aquí SIEMPRE el resultado antes de mandarlo al frontend, así el
    // formato final es consistente pase lo que pase.
    parsed.homePlayers = normalizeMinutes(parsed.homePlayers);
    parsed.awayPlayers = normalizeMinutes(parsed.awayPlayers);
    return res.status(200).json(parsed);
  } catch (err) {
    return res.status(502).json({ error: err.message || 'No se pudo procesar el acta con Gemini' });
  }
}

// Fuerza el campo "min" de cada jugador a formato sexagesimal "MM:SS",
// venga como venga de Gemini:
//  - Si ya es "MM:SS" (o "M:SS"), se deja tal cual: es justo lo que queremos.
//  - Si es un número o una cadena numérica (decimal con punto o coma, o un
//    entero), se convierte a "MM:SS". OJO: si Gemini ya redondeó los
//    minutos originales del acta a decimal (p.ej. "23:21" -> "23.4"), esta
//    conversión ya no puede recuperar los segundos exactos originales
//    (23.4 min -> "23:24" en vez de "23:21") — es un apaño para que al
//    menos el FORMATO sea siempre sexagesimal, no una máquina del tiempo.
//    El objetivo real (que Gemini no convierta nunca) se persigue con el
//    prompt; esto es solo la red de seguridad.
function normalizeMinutes(players) {
  if (!Array.isArray(players)) return players;
  return players.map(p => {
    if (!p || p.min == null || p.min === '') return p;
    const raw = String(p.min).trim();
    if (/^\d{1,3}:\d{2}$/.test(raw)) return p; // ya viene bien
    const num = parseFloat(raw.replace(',', '.'));
    if (isNaN(num)) return p; // formato irreconocible: lo dejamos tal cual para no perder el dato
    let mins = Math.floor(num);
    let secs = Math.round((num - mins) * 60);
    if (secs === 60) { mins += 1; secs = 0; }
    return { ...p, min: `${mins}:${String(secs).padStart(2, '0')}` };
  });
}
