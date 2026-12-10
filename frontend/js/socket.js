import { API_URL } from './config.js';
import { getToken } from './api.js';

// Se carga el cliente que sirve el propio servidor: misma versión garantizada
export function loadSocketLib() {
  if (window.io) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${API_URL}/socket.io/socket.io.min.js`;
    s.onload = resolve;
    s.onerror = () => reject(new Error('No se pudo conectar con el servidor de mensajería'));
    document.head.appendChild(s);
  });
}

export function createSocket() {
  return window.io(API_URL, {
    auth: (cb) => cb({ token: getToken() }),
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });
}

export function emitAck(socket, event, payload, timeout = 10000) {
  return new Promise((resolve, reject) => {
    socket.timeout(timeout).emit(event, payload, (err, res) => {
      if (err) {
        const e = new Error('El servidor no respondió a tiempo');
        e.timeout = true;
        return reject(e);
      }
      if (!res || !res.ok) return reject(new Error((res && res.error) || 'Error desconocido'));
      resolve(res);
    });
  });
}
