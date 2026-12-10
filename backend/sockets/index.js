const Conversation = require('../models/Conversation');
const User = require('../models/User');
const HttpError = require('../utils/httpError');
const presence = require('./presence');
const { verifyToken } = require('../utils/token');
const { isValidId } = require('../utils/validators');
const { sendMessage, markRead, deleteMessage, markDeliveredOnConnect } = require('../services/messageService');

// Límite simple por socket: N eventos por ventana de tiempo
function makeLimiter(max, windowMs) {
  let count = 0;
  let start = Date.now();
  return () => {
    const now = Date.now();
    if (now - start > windowMs) { start = now; count = 0; }
    count += 1;
    return count <= max;
  };
}

module.exports = function setupSockets(io) {
  io.use(async (socket, next) => {
    try {
      socket.user = await verifyToken(socket.handshake.auth && socket.handshake.auth.token);
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const uid = String(socket.user._id);
    const allow = makeLimiter(30, 10000);

    const handle = (fn) => async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const result = await fn(payload && typeof payload === 'object' ? payload : {});
        reply({ ok: true, ...result });
      } catch (e) {
        if (!e.status) console.error('[socket]', e);
        reply({ ok: false, error: e.status ? e.message : 'Error interno del servidor' });
      }
    };

    socket.on('message:send', handle(async (p) => {
      if (!allow()) throw new HttpError(429, 'Estás enviando mensajes demasiado rápido');
      return { message: await sendMessage(io, uid, p) };
    }));
    socket.on('messages:read', handle(async (p) => { await markRead(io, uid, p.conversationId); return {}; }));
    socket.on('message:delete', handle(async (p) => { await deleteMessage(io, uid, p.messageId); return {}; }));

    socket.on('typing', (p) => {
      if (!p || !isValidId(String(p.conversationId))) return;
      const room = `conv:${p.conversationId}`;
      if (!socket.rooms.has(room)) return;
      socket.to(room).emit('typing', { conversationId: String(p.conversationId), userId: uid, typing: Boolean(p.typing) });
    });

    socket.on('disconnecting', () => {
      const rooms = [...socket.rooms].filter((r) => r.startsWith('conv:'));
      if (presence.remove(uid) === 0) {
        const lastSeen = new Date();
        User.updateOne({ _id: uid }, { lastSeen }).catch(() => {});
        if (rooms.length) io.to(rooms).emit('presence', { userId: uid, online: false, lastSeen });
      }
    });

    (async () => {
      socket.join(`user:${uid}`);
      const convs = await Conversation.find({ 'members.user': uid }).select('_id').lean();
      const rooms = convs.map((c) => `conv:${c._id}`);
      if (rooms.length) socket.join(rooms);
      if (socket.disconnected) return;
      if (presence.add(uid) === 1 && rooms.length) io.to(rooms).emit('presence', { userId: uid, online: true });
      await markDeliveredOnConnect(io, uid, convs.map((c) => c._id));
      socket.emit('ready');
    })().catch((e) => console.error('[socket] Error al inicializar la conexión', e));
  });
};
