// api/extract-boxscore.js
export const config = { api: { bodyParser: { sizeLimit: '10mb' } } };

const SCHEMA_PROMPT = `Eres un extractor de actas de baloncesto. Te paso una imagen o PDF de una hoja de estadísticas.
Devuelve SOLO JSON (sin texto, sin markdown), con este esquema exacto:
{
  "date": "YYYY-MM-DD",
  "homeTeam": "nombre tal cual aparece impreso",
  "awayTeam": "nombre tal cual aparece impreso",
  "homeScore": number, "awayScore": number,
  "homePlayers": [{"name":"Nombre Apellido","pts":n,"reb":n,"ast":n,"rob":n,"tap":n,"val":n,"min":decimal,"dnp":bool}],
  "awayPlayers": [ ... mismo formato ... ]
}
Reglas: "rob" = columna REC (recuperaciones). "tap" = tapones a favor (columna TAP "Com"). "reb" = rebotes totales.
"min" = minutos en decimal (23:21 -> 23.4). Si un jugador no jugó (Min "--:--" o 00:00), dnp:true y el resto de campos null.
Usa Mayúscula inicial normal para los nombres (no TODO MAYÚSCULAS), respeta acentos.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { base64, mediaType } = req.body; // 'image/png', 'image/jpeg' o 'application/pdf'
  
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: SCHEMA_PROMPT },
            { inlineData: { mimeType: mediaType, data: base64 } }
          ]
        }],
        generationConfig: {
          responseMimeType: "application/json"
        }
      })
    });

    const data = await response.json();
    
    if (data.error) {
      return res.status(502).json({ error: data.error.message });
    }

    // Gemini devuelve el JSON en formato string dentro de parts[0].text
    const jsonString = data.candidates[0].content.parts[0].text;
    
    return res.status(200).json(JSON.parse(jsonString));
  } catch (err) {
    return res.status(502).json({ error: 'No se pudo procesar el acta con Gemini', raw: err.message });
  }
}
