const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
const HttpError = require('../utils/httpError');
const presence = require('../sockets/presence');
const { isValidId } = require('../utils/validators');
const { formatMessage, MSG_POPULATE } = require('../utils/format');
const { getMembership } = require('./conversationService');

const CLIENT_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

async function findByClientId(userId, clientId) {
  const m = await Message.findOne({ sender: userId, clientId }).populate(MSG_POPULATE);
  return m ? formatMessage(m) : null;
}

async function sendMessage(io, userId, { conversationId, content, replyTo, clientId } = {}) {
  const text = typeof content === 'string' ? content.replace(/\r\n/g, '\n').trim() : '';
  if (!text) throw new HttpError(400, 'El mensaje está vacío');
  if (text.length > 4000) throw new HttpError(400, 'El mensaje supera los 4000 caracteres');
  if (typeof clientId !== 'string' || !CLIENT_ID_RE.test(clientId)) throw new HttpError(400, 'Identificador de mensaje inválido');

  const conv = await getMembership(conversationId, userId);

  // Reintento de un mensaje ya guardado: se devuelve el original (sin duplicar)
  const existing = await findByClientId(userId, clientId);
  if (existing) return existing;

  let replyId = null;
  if (replyTo) {
    if (!isValidId(String(replyTo))) throw new HttpError(400, 'Respuesta inválida');
    const ok = await Message.exists({ _id: replyTo, conversation: conv._id });
    if (!ok) throw new HttpError(400, 'El mensaje al que respondes no existe');
    replyId = replyTo;
  }

  const others = conv.members.map((m) => String(m.user)).filter((id) => id !== String(userId));
  const deliveredTo = others.filter((id) => presence.isOnline(id));

  let msg;
  try {
    msg = await Message.create({ conversation: conv._id, sender: userId, content: text, replyTo: replyId, clientId, deliveredTo });
  } catch (e) {
    if (e.code === 11000) return findByClientId(userId, clientId);
    throw e;
  }

  await Conversation.updateOne(
    { _id: conv._id, 'members.user': userId },
    { $set: { lastMessage: msg._id, lastActivity: msg.createdAt, 'members.$.lastReadAt': msg.createdAt } }
  );

  await msg.populate(MSG_POPULATE);
  const out = formatMessage(msg);
  io.to(`conv:${conv._id}`).emit('message:new', out);
  return out;
}

async function markRead(io, userId, conversationId) {
  const conv = await getMembership(conversationId, userId);
  const now = new Date();
  await Conversation.updateOne({ _id: conv._id, 'members.user': userId }, { $set: { 'members.$.lastReadAt': now } });
  const result = await Message.updateMany(
    { conversation: conv._id, sender: { $ne: userId }, readBy: { $ne: userId }, createdAt: { $lte: now } },
    { $addToSet: { readBy: userId, deliveredTo: userId } }
  );
  // Se emite siempre: los otros dispositivos del usuario limpian su contador
  io.to(`conv:${conv._id}`).emit('messages:read', {
    conversationId: String(conv._id), userId: String(userId), at: now, changed: result.modifiedCount,
  });
}

async function deleteMessage(io, userId, messageId) {
  if (!isValidId(String(messageId))) throw new HttpError(400, 'Mensaje inválido');
  const msg = await Message.findById(messageId);
  if (!msg) throw new HttpError(404, 'Mensaje no encontrado');
  if (String(msg.sender) !== String(userId)) throw new HttpError(403, 'Solo puedes eliminar tus propios mensajes');
  await getMembership(msg.conversation, userId);
  if (!msg.deleted) {
    msg.deleted = true;
    msg.content = '';
    await msg.save();
  }
  io.to(`conv:${msg.conversation}`).emit('message:deleted', { id: String(msg._id), conversationId: String(msg.conversation) });
}

// Al conectarse, todo lo que el usuario aún no había recibido pasa a "entregado"
async function markDeliveredOnConnect(io, userId, conversationIds) {
  if (!conversationIds.length) return;
  const filter = { conversation: { $in: conversationIds }, sender: { $ne: userId }, deliveredTo: { $ne: userId } };
  const affected = await Message.distinct('conversation', filter);
  if (!affected.length) return;
  await Message.updateMany(filter, { $addToSet: { deliveredTo: userId } });
  for (const cid of affected) {
    io.to(`conv:${cid}`).emit('messages:delivered', { conversationId: String(cid), userId: String(userId) });
  }
}

module.exports = { sendMessage, markRead, deleteMessage, markDeliveredOnConnect };
