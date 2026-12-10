const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const User = require('../models/User');
const HttpError = require('../utils/httpError');
const ah = require('../utils/asyncHandler');
const { cleanText, isValidId } = require('../utils/validators');
const { PUBLIC_USER_FIELDS, MSG_POPULATE, formatConversation, formatMessage } = require('../utils/format');
const svc = require('../services/conversationService');
const msgSvc = require('../services/messageService');

const io = (req) => req.app.get('io');
const isAdmin = (conv, userId) => conv.members.some((m) => String(m.user._id || m.user) === String(userId) && m.role === 'admin');

async function emitUpdated(req, convId) {
  const full = await svc.loadConversation(convId);
  io(req).to(`conv:${convId}`).emit('conversation:updated', { conversation: formatConversation(full) });
  return full;
}

exports.list = ah(async (req, res) => {
  const me = req.user._id;
  const convs = await Conversation.find({ 'members.user': me })
    .sort({ lastActivity: -1 }).limit(200)
    .populate('members.user', PUBLIC_USER_FIELDS)
    .populate({ path: 'lastMessage', populate: MSG_POPULATE });
  const out = await Promise.all(convs.map(async (c) => formatConversation(c, await svc.countUnread(c, me))));
  res.json({ conversations: out });
});

exports.getOne = ah(async (req, res) => {
  await svc.getMembership(req.params.id, req.user._id);
  const full = await svc.loadConversation(req.params.id);
  res.json({ conversation: formatConversation(full, await svc.countUnread(full, req.user._id)) });
});

exports.createDirect = ah(async (req, res) => {
  const me = String(req.user._id);
  const { userId } = req.body;
  if (!isValidId(userId)) throw new HttpError(400, 'Usuario inválido');
  if (userId === me) throw new HttpError(400, 'No puedes iniciar una conversación contigo mismo');
  if (!(await User.exists({ _id: userId }))) throw new HttpError(404, 'Usuario no encontrado');

  const directKey = [me, userId].sort().join(':');
  let conv = await Conversation.findOne({ directKey });
  let created = false;
  if (!conv) {
    try {
      conv = await Conversation.create({ type: 'direct', directKey, createdBy: me, members: [{ user: me }, { user: userId }] });
      created = true;
    } catch (e) {
      if (e.code !== 11000) throw e;
      conv = await Conversation.findOne({ directKey });
    }
  }
  svc.joinUsers(io(req), [me, userId], conv._id);
  const full = await svc.loadConversation(conv._id);
  res.status(created ? 201 : 200).json({ conversation: formatConversation(full, await svc.countUnread(full, me)) });
});

exports.createGroup = ah(async (req, res) => {
  const me = String(req.user._id);
  const name = cleanText(req.body.name, 60);
  if (!name) throw new HttpError(400, 'Escribe un nombre para el grupo', 'name');
  const raw = Array.isArray(req.body.memberIds) ? req.body.memberIds : [];
  const ids = [...new Set(raw.filter((id) => isValidId(id) && id !== me))];
  if (!ids.length) throw new HttpError(400, 'Añade al menos un participante');
  if (ids.length > 255) throw new HttpError(400, 'Un grupo admite máximo 256 participantes');
  if ((await User.countDocuments({ _id: { $in: ids } })) !== ids.length) throw new HttpError(400, 'Alguno de los participantes no existe');

  const conv = await Conversation.create({
    type: 'group', name, createdBy: me,
    members: [{ user: me, role: 'admin' }, ...ids.map((id) => ({ user: id }))],
  });
  svc.joinUsers(io(req), [me, ...ids], conv._id);
  const formatted = formatConversation(await svc.loadConversation(conv._id), 0);
  io(req).to(ids.map((id) => `user:${id}`)).emit('conversation:new', { conversation: formatted });
  res.status(201).json({ conversation: formatted });
});

exports.renameGroup = ah(async (req, res) => {
  const conv = await svc.getMembership(req.params.id, req.user._id);
  if (conv.type !== 'group') throw new HttpError(400, 'Solo los grupos tienen nombre editable');
  if (!isAdmin(conv, req.user._id)) throw new HttpError(403, 'Solo los administradores pueden cambiar el nombre');
  const name = cleanText(req.body.name, 60);
  if (!name) throw new HttpError(400, 'El nombre no puede estar vacío', 'name');
  conv.name = name;
  await conv.save();
  const full = await emitUpdated(req, conv._id);
  res.json({ conversation: formatConversation(full) });
});

exports.addMembers = ah(async (req, res) => {
  const conv = await svc.getMembership(req.params.id, req.user._id);
  if (conv.type !== 'group') throw new HttpError(400, 'Solo se pueden añadir participantes a grupos');
  if (!isAdmin(conv, req.user._id)) throw new HttpError(403, 'Solo los administradores pueden añadir participantes');
  const current = new Set(conv.members.map((m) => String(m.user)));
  const raw = Array.isArray(req.body.userIds) ? req.body.userIds : [];
  const ids = [...new Set(raw.filter((id) => isValidId(id) && !current.has(id)))];
  if (!ids.length) throw new HttpError(400, 'No hay participantes nuevos para añadir');
  if (current.size + ids.length > 256) throw new HttpError(400, 'Un grupo admite máximo 256 participantes');
  if ((await User.countDocuments({ _id: { $in: ids } })) !== ids.length) throw new HttpError(400, 'Alguno de los usuarios no existe');

  // lastReadAt = ahora: los nuevos no heredan como "no leído" el historial previo
  conv.members.push(...ids.map((id) => ({ user: id, lastReadAt: new Date() })));
  await conv.save();
  svc.joinUsers(io(req), ids, conv._id);
  const full = await emitUpdated(req, conv._id);
  io(req).to(ids.map((id) => `user:${id}`)).emit('conversation:new', { conversation: formatConversation(full, 0) });
  res.json({ conversation: formatConversation(full) });
});

exports.removeMember = ah(async (req, res) => {
  const me = String(req.user._id);
  const target = req.params.userId;
  const conv = await svc.getMembership(req.params.id, me);
  if (conv.type !== 'group') throw new HttpError(400, 'Las conversaciones individuales no tienen participantes editables');
  if (target !== me && !isAdmin(conv, me)) throw new HttpError(403, 'Solo los administradores pueden eliminar participantes');
  if (!conv.members.some((m) => String(m.user) === target)) throw new HttpError(404, 'Ese usuario no está en el grupo');

  conv.members = conv.members.filter((m) => String(m.user) !== target);
  svc.leaveUser(io(req), target, conv._id);
  io(req).to(`user:${target}`).emit('conversation:removed', { conversationId: String(conv._id) });

  if (!conv.members.length) {
    await Message.deleteMany({ conversation: conv._id });
    await conv.deleteOne();
    return res.json({ removed: true });
  }
  // Si se fue el último administrador, se promueve al participante más antiguo
  if (!conv.members.some((m) => m.role === 'admin')) {
    conv.members.sort((a, b) => a.joinedAt - b.joinedAt)[0].role = 'admin';
  }
  await conv.save();
  await emitUpdated(req, conv._id);
  res.json({ removed: true });
});

exports.getMessages = ah(async (req, res) => {
  const conv = await svc.getMembership(req.params.id, req.user._id);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 50);
  const q = { conversation: conv._id };
  let sort = { createdAt: -1 };
  const after = req.query.after && new Date(req.query.after);
  const before = req.query.before && new Date(req.query.before);
  if (after) {
    if (Number.isNaN(after.getTime())) throw new HttpError(400, 'Fecha inválida');
    q.createdAt = { $gt: after };
    sort = { createdAt: 1 };
  } else if (before) {
    if (Number.isNaN(before.getTime())) throw new HttpError(400, 'Fecha inválida');
    q.createdAt = { $lt: before };
  }
  const docs = await Message.find(q).sort(sort).limit(limit + 1).populate(MSG_POPULATE);
  const hasMore = docs.length > limit;
  const page = docs.slice(0, limit);
  if (!after) page.reverse();
  res.json({ messages: page.map(formatMessage), hasMore });
});

// Alternativas REST a los eventos de Socket.IO (útiles para integraciones y pruebas)
exports.sendMessage = ah(async (req, res) => {
  const message = await msgSvc.sendMessage(io(req), req.user._id, { ...req.body, conversationId: req.params.id });
  res.status(201).json({ message });
});

exports.markRead = ah(async (req, res) => {
  await msgSvc.markRead(io(req), req.user._id, req.params.id);
  res.json({ ok: true });
});

exports.deleteMessage = ah(async (req, res) => {
  await msgSvc.deleteMessage(io(req), req.user._id, req.params.messageId);
  res.json({ ok: true });
});
