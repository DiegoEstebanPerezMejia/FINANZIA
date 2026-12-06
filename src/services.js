// Lógica de apoyo compartida por las rutas: contexto del usuario, sector, seguimiento y alertas por correo.
const db = require('./db');
const { compareBenchmarks } = require('./analysis');
const { sendMail } = require('./mail');

async function loadContext(userId) {
  const q = await db.query('SELECT answers FROM questionnaires WHERE user_id=$1 ORDER BY id DESC LIMIT 1', [userId]);
  const d = await db.query('SELECT doc_type, period, extracted FROM documents WHERE user_id=$1 ORDER BY id DESC', [userId]);
  return { answers: q.rows[0]?.answers || null, docs: d.rows };
}

async function benchmarkRows(sector) {
  let { rows } = await db.query('SELECT metric, low::float AS low, high::float AS high FROM benchmarks WHERE sector=$1', [sector || 'Otro']);
  if (!rows.length) rows = (await db.query(`SELECT metric, low::float AS low, high::float AS high FROM benchmarks WHERE sector='Otro'`)).rows;
  return rows;
}

async function sectorComparison(sector, ratios) {
  const rows = await benchmarkRows(sector);
  return { nombre: sector || 'Otro', comparacion: compareBenchmarks(ratios, rows) };
}

// Compara el análisis con el anterior y lista las acciones del plan completadas entre ambos
async function buildFollowup(userId, analysisId) {
  const cur = await db.query('SELECT id, created_at, result FROM analyses WHERE id=$1 AND user_id=$2', [analysisId, userId]);
  if (!cur.rows[0]) return null;
  const prev = await db.query(
    'SELECT id, created_at, result FROM analyses WHERE user_id=$1 AND id<$2 ORDER BY id DESC LIMIT 1',
    [userId, analysisId]
  );
  if (!prev.rows[0]) return null;
  const done = await db.query(
    `SELECT title, done_at FROM action_items
     WHERE user_id=$1 AND status='hecha' AND done_at > $2 AND done_at <= $3 ORDER BY done_at`,
    [userId, prev.rows[0].created_at, cur.rows[0].created_at]
  );
  const pend = await db.query(`SELECT COUNT(*)::int AS n FROM action_items WHERE user_id=$1 AND status='pendiente'`, [userId]);
  const ps = prev.rows[0].result.score, cs = cur.rows[0].result.score;
  const pr = prev.rows[0].result.ratios || {}, cr = cur.rows[0].result.ratios || {};
  return {
    previous_id: prev.rows[0].id,
    previous_date: prev.rows[0].created_at,
    previous_score: ps,
    score: cs,
    score_delta: cs - ps,
    flujo_delta: (cr.flujoMensual ?? 0) - (pr.flujoMensual ?? 0),
    completadas: done.rows,
    pendientes: pend.rows[0].n,
  };
}

// Envía un correo de alerta si el análisis nuevo empeoró de forma relevante. Nunca lanza.
async function sendAlertEmail({ user, result, previous, baseUrl }) {
  try {
    if (!user.email || user.alerts_enabled === false) return false;
    const triggers = [];
    const prevScore = previous?.result?.score;
    const hasCajaAlert = (r) => (r?.alertas || []).some((a) => a.titulo === 'Escenario conservador con caja negativa');
    if (result.score < 45 && (prevScore === undefined || prevScore >= 45)) triggers.push(`Tu puntaje de salud financiera es ${result.score} (${result.nivel}).`);
    if (prevScore !== undefined && prevScore - result.score >= 10) triggers.push(`Tu puntaje bajó de ${prevScore} a ${result.score} desde el análisis anterior.`);
    if (hasCajaAlert(result) && !hasCajaAlert(previous?.result)) triggers.push('En el escenario conservador, tu caja proyectada se queda en números negativos.');
    if (!triggers.length) return false;
    const riesgos = (result.alertas || []).filter((a) => a.tipo === 'riesgo').slice(0, 3).map((a) => `• ${a.titulo}: ${a.detalle}`);
    return await sendMail({
      to: user.email,
      subject: 'Finanzia: alerta sobre la salud financiera de tu empresa',
      paragraphs: [`Hola${user.company_name ? ', ' + user.company_name : ''}:`, ...triggers, ...(riesgos.length ? ['Principales riesgos detectados:', ...riesgos] : []), 'Entra a Finanzia para ver el detalle y crear un plan de acción.'],
      button: { label: 'Abrir Finanzia', url: baseUrl + '/app.html' },
    });
  } catch (e) {
    console.error('Error en alerta por correo:', e.message);
    return false;
  }
}

module.exports = { loadContext, benchmarkRows, sectorComparison, buildFollowup, sendAlertEmail };
