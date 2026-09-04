// api/extract-boxscore.js
export const config = { api: { bodyParser: { sizeLimit: '10mb' } } };

const BASE_SCHEMA_PROMPT = `Eres un extractor de actas de baloncesto. Te paso una imagen o PDF de una hoja de estadísticas.
Devuelve SOLO JSON (sin texto, sin markdown), con este esquema exacto:
{
  "date": "YYYY-MM-DD",
  "hora": "HH:MM" (24h, solo si aparece impresa en el acta; si no, null),
  "sede": "nombre del pabellón" (solo si aparece impreso en el acta; si no, null),
  "homeTeam": "nombre tal cual aparece impreso",
  "awayTeam": "nombre tal cual aparece impreso",
  "homeScore": number, "awayScore": number,
  "homePlayers": [{"name":"Nombre Apellido","min":"MM:SS","pts":n,"t2c":n,"t2i":n,"t3c":n,"t3i":n,"tlc":n,"tli":n,"rebO":n,"rebD":n,"reb":n,"ast":n,"per":n,"rob":n,"tap":n,"val":n,"dnp":bool}],
  "awayPlayers": [ ... mismo formato ... ]
}
Reglas:
- "hora" y "sede" son opcionales: solo rellénalos si el acta los imprime explícitamente (muchas actas no traen ninguno de los dos). No los inventes ni los deduzcas.
- "min" = minutos EXACTAMENTE como aparecen impresos en el acta, en formato sexagesimal "MM:SS" (ej. "23:21"). NUNCA los conviertas a decimal (mal: "23.4" o "23,4"; bien: "23:21"). Cópialos carácter a carácter tal cual estén escritos en la imagen, sin redondear ni recalcular nada. Si el acta solo trae minutos enteros sin segundos (ej. "23'" o "23"), usa "23:00". Si no hay minutado para ese jugador, usa null (no "0:00").
- "t2c"/"t2i" = tiros de 2 puntos convertidos/intentados. "t3c"/"t3i" = tiros de 3 convertidos/intentados. "tlc"/"tli" = tiros libres convertidos/intentados. Si el acta solo trae el formato "C/I" (ej. "4/7"), separa convertidos e intentados en esos dos campos.
- "rebO"/"rebD" = rebotes ofensivos/defensivos. "reb" = rebotes totales (si el acta solo trae el total sin desglose, deja rebO y rebD como null y rellena solo "reb").
- "per" = pérdidas (columna "PER" o "TO"). "rob" = recuperaciones/robos (columna "REC" o "ROB"). "tap" = tapones a favor (columna "TAP" "Com" o "Fav").
- "val" = valoración (columna "VAL" o "EFF"), si aparece impresa; si no, deja null.
- Si un campo no aparece impreso en el acta, usa null (no inventes ceros).
- Si un jugador no jugó (Min "--:--" o 00:00), dnp:true y el resto de campos numéricos null.
- Usa Mayúscula inicial normal para los nombres (no TODO MAYÚSCULAS), respeta acentos.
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
