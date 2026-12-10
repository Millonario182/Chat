const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const HttpError = require('../utils/httpError');
const { isValidId } = require('../utils/validators');
const { PUBLIC_USER_FIELDS, MSG_POPULATE } = require('../utils/format');

async function getMembership(conversationId, userId) {
  if (!isValidId(String(conversationId))) throw new HttpError(400, 'Conversación inválida');
  const conv = await Conversation.findOne({ _id: conversationId, 'members.user': userId });
  if (!conv) throw new HttpError(404, 'Conversación no encontrada');
  return conv;
}

function loadConversation(id) {
  return Conversation.findById(id)
    .populate('members.user', PUBLIC_USER_FIELDS)
    .populate({ path: 'lastMessage', populate: MSG_POPULATE });
}

function countUnread(conv, userId) {
  const me = conv.members.find((m) => String(m.user._id || m.user) === String(userId));
  if (!me) return Promise.resolve(0);
  return Message.countDocuments({
    conversation: conv._id, sender: { $ne: userId }, deleted: false, createdAt: { $gt: me.lastReadAt },
  });
}

function joinUsers(io, userIds, conversationId) {
  for (const id of userIds) io.in(`user:${id}`).socketsJoin(`conv:${conversationId}`);
}

function leaveUser(io, userId, conversationId) {
  io.in(`user:${userId}`).socketsLeave(`conv:${conversationId}`);
}

module.exports = { getMembership, loadConversation, countUnread, joinUsers, leaveUser };
