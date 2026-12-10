export const state = {
  me: null,
  socket: null,
  conversations: new Map(), // id -> conversación
  messages: new Map(),      // id de conversación -> mensajes ordenados
  hasMore: new Map(),
  pending: new Map(),       // clientId -> mensaje aún no confirmado por el servidor
  seen: new Set(),          // ids de mensajes ya contabilizados
  drafts: new Map(),
  typing: new Map(),        // id de conversación -> Map(userId -> timeout)
  activeId: null,
  replyTo: null,
  loadingOlder: false,
};

export const getConv = (id) => state.conversations.get(id);

export function otherMember(c) {
  return c.members.find((m) => m.id !== state.me.id) || c.members[0];
}

export function convTitle(c) {
  if (c.type === 'group') return c.name || 'Grupo';
  return otherMember(c)?.displayName || 'Usuario';
}

export const myRole = (c) => c.members.find((m) => m.id === state.me.id)?.role;

export function upsertConversation(conv, { keepUnread = false } = {}) {
  const prev = state.conversations.get(conv.id);
  if (prev) {
    if (keepUnread) conv.unread = prev.unread;
    if (prev.lastMessage && (!conv.lastMessage || new Date(prev.lastMessage.createdAt) > new Date(conv.lastMessage.createdAt))) {
      conv.lastMessage = prev.lastMessage;
      conv.lastActivity = prev.lastActivity;
    }
  }
  state.conversations.set(conv.id, conv);
  return conv;
}
