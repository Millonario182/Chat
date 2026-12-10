const nodemailer = require('nodemailer');
const env = require('../config/env');

const transporter = env.smtp.host
  ? nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    })
  : null;

async function sendMail({ to, subject, text, html }) {
  if (!transporter) {
    if (!env.isProd) {
      console.log(`\n[mail:dev] SMTP sin configurar. Correo para ${to}\nAsunto: ${subject}\n${text}\n`);
      return;
    }
    throw new Error('SMTP no configurado');
  }
  await transporter.sendMail({ from: env.smtp.from, to, subject, text, html });
}

module.exports = { sendMail, mailConfigured: Boolean(transporter) };
