const presence = require('../sockets/presence');

const PUBLIC_USER_FIELDS = 'username displayName avatar about lastSeen';
const MSG_POPULATE = [
  { path: 'sender', select: 'displayName username' },
  { path: 'replyTo', select: 'content sender deleted', populate: { path: 'sender', select: 'displayName' } },
];

const idOf = (v) => (v && v._id ? String(v._id) : v ? String(v) : null);

function formatUser(u) {
  return {
    id: String(u._id), username: u.username, displayName: u.displayName,
    avatar: u.avatar || '', about: u.about || '', lastSeen: u.lastSeen || null,
  };
}

function formatMessage(m) {
  const s = m.sender;
  const r = m.replyTo;
  return {
    id: String(m._id),
    conversationId: idOf(m.conversation),
    sender: { id: idOf(s), displayName: (s && s.displayName) || '', username: (s && s.username) || '' },
    content: m.deleted ? '' : m.content,
    deleted: Boolean(m.deleted),
    replyTo: r && r._id ? {
      id: String(r._id),
      senderId: idOf(r.sender),
      senderName: (r.sender && r.sender.displayName) || '',
      content: r.deleted ? '' : (r.content || '').slice(0, 200),
      deleted: Boolean(r.deleted),
    } : null,
    clientId: m.clientId,
    createdAt: m.createdAt,
    deliveredTo: (m.deliveredTo || []).map(String),
    readBy: (m.readBy || []).map(String),
  };
}

function formatConversation(c, unread = 0) {
  return {
    id: String(c._id),
    type: c.type,
    name: c.name || '',
    createdBy: idOf(c.createdBy),
    members: c.members.filter((m) => m.user && m.user._id).map((m) => ({
      ...formatUser(m.user), role: m.role, online: presence.isOnline(String(m.user._id)),
    })),
    lastMessage: c.lastMessage && c.lastMessage._id ? formatMessage(c.lastMessage) : null,
    lastActivity: c.lastActivity,
    unread,
  };
}

module.exports = { PUBLIC_USER_FIELDS, MSG_POPULATE, formatUser, formatMessage, formatConversation };
