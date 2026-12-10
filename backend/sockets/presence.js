// Presencia en memoria: número de sockets abiertos por usuario.
// Válido para una sola instancia del servidor (ver README para escalar).
const counts = new Map();

module.exports = {
  add(userId) { const n = (counts.get(userId) || 0) + 1; counts.set(userId, n); return n; },
  remove(userId) {
    const n = Math.max((counts.get(userId) || 1) - 1, 0);
    if (n === 0) counts.delete(userId); else counts.set(userId, n);
    return n;
  },
  isOnline: (userId) => counts.has(String(userId)),
};
