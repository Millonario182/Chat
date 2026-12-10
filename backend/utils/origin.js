const env = require('../config/env');

const LOCAL_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

// Permite: mismo host que el backend, orígenes de CLIENT_ORIGIN y localhost en desarrollo
function originAllowed(origin, host) {
  if (!origin) return true;
  const clean = origin.replace(/\/+$/, '');
  if (env.clientOrigins.includes(clean)) return true;
  if (!env.isProd && LOCAL_RE.test(clean)) return true;
  try { return new URL(clean).host === host; } catch { return false; }
}

module.exports = { originAllowed };
