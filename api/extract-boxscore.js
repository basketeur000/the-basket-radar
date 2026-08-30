// api/extract-boxscore.js
export const config = { api: { bodyParser: { sizeLimit: '10mb' } } };

const SCHEMA_PROMPT = `Eres un extractor de actas de baloncesto. Te paso una imagen de una hoja de estadísticas.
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
  const { base64, mediaType } = req.body; 
  
  const contentBlock = mediaType === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: mediaType, data: base64 } }
    : { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } };

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      model: 'claude-3-5-sonnet-20240620',
      max_tokens: 4000,
      messages: [{ role: 'user', content: [contentBlock, { type: 'text', text: SCHEMA_PROMPT }] }]
    })
  });

  const data = await r.json();
  const text = (data.content || []).map(b => b.text || '').join('').replace(/```json|```/g, '').trim();
  
  try {
    return res.status(200).json(JSON.parse(text));
  } catch {
    return res.status(502).json({ error: 'No se pudo parsear la respuesta', raw: text });
  }
}
