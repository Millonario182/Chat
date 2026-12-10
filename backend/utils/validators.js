const mongoose = require('mongoose');

const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const AVATAR_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const AVATAR_MAX = 250000;

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  // Quita caracteres de control (salvo saltos de línea y tabuladores)
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

function passwordError(p) {
  if (typeof p !== 'string' || p.length < 8) return 'La contraseña debe tener al menos 8 caracteres';
  if (p.length > 72) return 'La contraseña no puede superar 72 caracteres';
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'La contraseña debe combinar letras y números';
  return null;
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isValidId = (id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id) && mongoose.Types.ObjectId.isValid(id);

module.exports = { USERNAME_RE, EMAIL_RE, AVATAR_RE, AVATAR_MAX, cleanText, passwordError, escapeRegex, isValidId };
