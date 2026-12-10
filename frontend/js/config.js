// URL pública del backend (API + Socket.IO).
// - Vacío: el frontend lo sirve el mismo backend (recomendado en Render).
// - Frontend separado (Netlify, Cloudflare Pages): pon aquí la URL del backend,
//   por ejemplo 'https://global-chat-api.onrender.com'
const BACKEND_URL = '';

const isLocalFile = location.protocol === 'file:';
export const API_URL = (BACKEND_URL || (isLocalFile ? 'http://localhost:4000' : location.origin)).replace(/\/+$/, '');
