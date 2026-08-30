// api/extract-boxscore.js
export const config = { api: { bodyParser: { sizeLimit: '10mb' } } };

const SCHEMA_PROMPT = `Eres un extractor de actas de baloncesto. Te paso una imagen o PDF de una hoja de estadísticas.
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
- "min" = minutos EXACTAMENTE como aparecen impresos en el acta, en formato sexagesimal "MM:SS" (ej. "23:21"). NO los conviertas a decimal ni hagas ningún cálculo con ellos, cópialos tal cual estén escritos. Si el acta solo trae minutos enteros sin segundos (ej. "23'" o "23"), usa "23:00". Si no hay minutado para ese jugador, usa null (no "0:00").
- "t2c"/"t2i" = tiros de 2 puntos convertidos/intentados. "t3c"/"t3i" = tiros de 3 convertidos/intentados. "tlc"/"tli" = tiros libres convertidos/intentados. Si el acta solo trae el formato "C/I" (ej. "4/7"), separa convertidos e intentados en esos dos campos.
- "rebO"/"rebD" = rebotes ofensivos/defensivos. "reb" = rebotes totales (si el acta solo trae el total sin desglose, deja rebO y rebD como null y rellena solo "reb").
- "per" = pérdidas (columna "PER" o "TO"). "rob" = recuperaciones/robos (columna "REC" o "ROB"). "tap" = tapones a favor (columna "TAP" "Com" o "Fav").
- "val" = valoración (columna "VAL" o "EFF"), si aparece impresa; si no, deja null.
- Si un campo no aparece impreso en el acta, usa null (no inventes ceros).
- Si un jugador no jugó (Min "--:--" o 00:00), dnp:true y el resto de campos numéricos null.
- Usa Mayúscula inicial normal para los nombres (no TODO MAYÚSCULAS), respeta acentos.`;

// gemini-2.5-flash acabó descontinuado; a día de hoy el vigente es este.
// Si vuelve a pasar, revisa en Google AI Studio qué modelo tienes disponible.
const MODEL = 'gemini-3.6-flash';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function callGemini(base64, mediaType) {
  const maxAttempts = 4;
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: SCHEMA_PROMPT },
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
  const { base64, mediaType } = req.body; // 'image/png', 'image/jpeg' o 'application/pdf'

  try {
    const data = await callGemini(base64, mediaType);
    // Gemini devuelve el JSON en formato string dentro de parts[0].text
    const jsonString = data.candidates[0].content.parts[0].text;
    return res.status(200).json(JSON.parse(jsonString));
  } catch (err) {
    return res.status(502).json({ error: err.message || 'No se pudo procesar el acta con Gemini' });
  }
}
