// Envío de correos con Resend (https://resend.com) mediante su API HTTP: no requiere dependencias.
// Variables: RESEND_API_KEY y MAIL_FROM (p. ej. "Finanzia <avisos@tudominio.com>", dominio verificado en Resend).

const mailEnabled = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function wrapHtml(title, paragraphs, button) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 12px;line-height:1.5">${escHtml(p)}</p>`).join('');
  const btn = button
    ? `<p style="margin:20px 0"><a href="${escHtml(button.url)}" style="background:#0f6b5c;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">${escHtml(button.label)}</a></p>`
    : '';
  return `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;max-width:560px;margin:auto;color:#1b2430">
    <h2 style="color:#0a4f44;margin:0 0 16px">Finanzia</h2><h3 style="margin:0 0 12px">${escHtml(title)}</h3>${body}${btn}
    <p style="font-size:12px;color:#64707f;margin-top:24px">Este es un mensaje automático de Finanzia.</p></div>`;
}

// Devuelve true si el correo se envió, false si no (sin configurar o error). Nunca lanza.
async function sendMail({ to, subject, paragraphs, button }) {
  if (!mailEnabled()) return false;
  const text = paragraphs.join('\n\n') + (button ? `\n\n${button.label}: ${button.url}` : '');
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, text, html: wrapHtml(subject, paragraphs, button) }),
    });
    if (!res.ok) {
      console.error('Error al enviar correo:', res.status, (await res.text()).slice(0, 200));
      return false;
    }
    return true;
  } catch (e) {
    console.error('Fallo al enviar correo:', e.message);
    return false;
  }
}

module.exports = { sendMail, mailEnabled };
