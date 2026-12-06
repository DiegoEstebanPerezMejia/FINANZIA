// Mi cuenta (correo y alertas) y recuperación de contraseña por correo
const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { requireAuth } = require('../auth');
const { wrap, isEmail, baseUrl } = require('../util');
const { sendMail, mailEnabled } = require('../mail');

const router = express.Router();
const forgotLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: 'Demasiadas solicitudes. Intenta de nuevo más tarde.' },
});
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Demasiados intentos. Intenta de nuevo más tarde.' },
});

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

router.get(
  '/account',
  requireAuth,
  wrap(async (req, res) => {
    const { rows } = await db.query(
      'SELECT username, role, company_name, email, alerts_enabled FROM users WHERE id=$1',
      [req.user.id]
    );
    res.json({ ...rows[0], mail_enabled: mailEnabled() });
  })
);

router.patch(
  '/account',
  requireAuth,
  wrap(async (req, res) => {
    const { email, alerts_enabled, company_name } = req.body || {};
    if (email !== undefined) {
      const e = String(email).trim();
      if (e && !isEmail(e)) return res.status(400).json({ error: 'Escribe un correo válido' });
      if (e) {
        const dup = await db.query('SELECT 1 FROM users WHERE lower(email)=lower($1) AND id<>$2', [e, req.user.id]);
        if (dup.rows.length) return res.status(409).json({ error: 'Ese correo ya está registrado en otra cuenta' });
      }
      await db.query('UPDATE users SET email=$1 WHERE id=$2', [e || null, req.user.id]);
    }
    if (typeof alerts_enabled === 'boolean')
      await db.query('UPDATE users SET alerts_enabled=$1 WHERE id=$2', [alerts_enabled, req.user.id]);
    if (company_name !== undefined) {
      const c = String(company_name).trim().slice(0, 120);
      if (!c) return res.status(400).json({ error: 'El nombre de la empresa no puede quedar vacío' });
      await db.query('UPDATE users SET company_name=$1 WHERE id=$2', [c, req.user.id]);
    }
    res.json({ ok: true });
  })
);

// Solicitar enlace de recuperación. La respuesta es la misma exista o no el correo.
router.post(
  '/forgot',
  forgotLimiter,
  wrap(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!isEmail(email)) return res.status(400).json({ error: 'Escribe un correo válido' });
    if (!mailEnabled())
      return res.status(503).json({ error: 'El envío de correos no está configurado. Contacta al administrador para restablecer tu contraseña.' });
    const { rows } = await db.query('SELECT id FROM users WHERE lower(email)=$1 AND active', [email]);
    if (rows[0]) {
      const token = crypto.randomBytes(32).toString('hex');
      await db.query('UPDATE password_resets SET used=TRUE WHERE user_id=$1 AND used=FALSE', [rows[0].id]);
      await db.query(
        `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1,$2, NOW() + INTERVAL '60 minutes')`,
        [rows[0].id, sha256(token)]
      );
      await sendMail({
        to: email,
        subject: 'Finanzia: restablece tu contraseña',
        paragraphs: ['Recibimos una solicitud para restablecer tu contraseña.', 'El enlace es válido por 60 minutos. Si no fuiste tú, ignora este mensaje: tu contraseña no cambiará.'],
        button: { label: 'Restablecer contraseña', url: `${baseUrl(req)}/reset.html?token=${token}` },
      });
    }
    res.json({ ok: true, message: 'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña.' });
  })
);

router.post(
  '/reset',
  resetLimiter,
  wrap(async (req, res) => {
    const { token, password } = req.body || {};
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ error: 'Enlace inválido' });
    if (!password || String(password).length < 8) return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres' });
    const { rows } = await db.query(
      `SELECT r.id, r.user_id FROM password_resets r JOIN users u ON u.id = r.user_id
       WHERE r.token_hash=$1 AND NOT r.used AND r.expires_at > NOW() AND u.active`,
      [sha256(token)]
    );
    if (!rows[0]) return res.status(400).json({ error: 'El enlace es inválido o ya expiró. Solicita uno nuevo.' });
    await db.query('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(String(password), 12), rows[0].user_id]);
    await db.query('UPDATE password_resets SET used=TRUE WHERE user_id=$1', [rows[0].user_id]);
    res.json({ ok: true });
  })
);

module.exports = router;
