const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const isProd = process.env.NODE_ENV === 'production';

for (const key of ['MONGODB_URI', 'JWT_SECRET']) {
  if (!process.env[key]) {
    console.error(`[config] Falta la variable de entorno ${key}. Revisa el archivo .env`);
    process.exit(1);
  }
}
if (isProd && process.env.JWT_SECRET.length < 32) {
  console.error('[config] JWT_SECRET debe tener al menos 32 caracteres en producción');
  process.exit(1);
}

module.exports = {
  isProd,
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigins: (process.env.CLIENT_ORIGIN || '')
    .split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean),
  appUrl: (process.env.APP_URL || 'http://localhost:4000').replace(/\/+$/, ''),
  serveFrontend: process.env.SERVE_FRONTEND !== 'false',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Global Chat <no-reply@example.com>',
  },
};
