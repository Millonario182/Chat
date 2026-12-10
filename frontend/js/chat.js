import { state, getConv, otherMember, convTitle, upsertConversation } from './state.js';
import { api } from './api.js';
import { emitAck } from './socket.js';
import {
  $, esc, avatarHTML, toast, hueOf, uid, linkify, confirmDialog, ICONS,
  formatTime, formatListDate, formatDayLabel, formatLastSeen,
} from './ui.js';

const listEl = $('#convList');
const messagesEl = $('#messages');
const input = $('#msgInput');
const sendBtn = $('#sendBtn');
const byDate = (a, b) => new Date(a.createdAt) - new Date(b.createdAt);
const sameMsg = (a, b) => (a.id && a.id === b.id) || (a.clientId === b.clientId && a.sender.id === b.sender.id);

/* ---------- Avatares y estado ---------- */

export function convAvatarHTML(c, size = 'md') {
  if (c.type === 'group') {
    return `<span class="avatar avatar-${size} av-group av-c${hueOf(c.id)}" aria-hidden="true">${ICONS.group}</span>`;
  }
  const o = otherMember(c);
  return `<span class="av-wrap">${avatarHTML(o, size)}${o?.online ? '<i class="online-dot" title="En línea"></i>' : ''}</span>`;
}

export function msgStatus(m, c) {
  if (m.failed) return 'failed';
  if (!m.id) return 'pending';
  const others = c.members.filter((x) => x.id !== m.sender.id).map((x) => x.id);
  if (!others.length) return 'sent';
  if (others.every((id) => m.readBy.includes(id))) return 'read';
  if (others.every((id) => m.deliveredTo.includes(id))) return 'delivered';
  return 'sent';
}

const STATUS_LABEL = { pending: 'Enviando', sent: 'Enviado', delivered: 'Entregado', read: 'Leído', failed: 'No enviado' };
function statusIcon(m, c) {
  const s = msgStatus(m, c);
  const icon = s === 'read' ? ICONS.delivered : ICONS[s];
  return `<span class="tick tick-${s}" title="${STATUS_LABEL[s]}" aria-label="${STATUS_LABEL[s]}">${icon}</span>`;
}

function typingText(c) {
  const users = state.typing.get(c.id);
  if (!users || !users.size) return '';
  if (c.type === 'direct') return 'escribiendo…';
  const names = [...users.keys()].map((id) => c.members.find((m) => m.id === id)?.displayName.split(' ')[0]).filter(Boolean);
  return names.length === 1 ? `${names[0]} está escribiendo…` : 'Varias personas están escribiendo…';
}

/* ---------- Lista de conversaciones ---------- */

export function renderConvList() {
  const q = $('#convSearch').value.trim().toLowerCase();
  const convs = [...state.conversations.values()].sort((a, b) => new Date(b.lastActivity) - new Date(a.lastActivity));
  const filtered = q
    ? convs.filter((c) => convTitle(c).toLowerCase().includes(q) || (c.type === 'direct' && otherMember(c)?.username.includes(q)))
    : convs;
  $('#emptyList').hidden = convs.length > 0;

  listEl.innerHTML = filtered.map((c) => {
    const lm = c.lastMessage;
    const typing = typingText(c);
    let preview;
    if (typing) preview = `<span class="typing">${esc(typing)}</span>`;
    else if (lm) {
      const mine = lm.sender.id === state.me.id;
      const who = mine ? statusIcon(lm, c) : c.type === 'group' ? `${esc(lm.sender.displayName.split(' ')[0])}: ` : '';
      preview = who + (lm.deleted ? `<i>${ICONS.ban} Mensaje eliminado</i>` : esc(lm.content.replace(/\s+/g, ' ').slice(0, 90)));
    } else preview = c.type === 'group' ? 'Grupo creado' : 'Envía el primer mensaje';
    const unread = c.unread > 0 ? `<span class="badge" aria-label="${c.unread} sin leer">${c.unread > 99 ? '99+' : c.unread}</span>` : '';
    return `<li><button class="conv-item${c.id === state.activeId ? ' active' : ''}${c.unread ? ' has-unread' : ''}" data-id="${esc(c.id)}">
      ${convAvatarHTML(c)}
      <span class="conv-main">
        <span class="conv-top"><strong>${esc(convTitle(c))}</strong><time>${lm ? esc(formatListDate(lm.createdAt)) : ''}</time></span>
        <span class="conv-bottom"><span class="conv-preview">${preview}</span>${unread}</span>
      </span></button></li>`;
  }).join('') || (q && convs.length ? '<li class="list-empty">No hay chats que coincidan.</li>' : '');
  updateTitle();
}

function updateTitle() {
  const total = [...state.conversations.values()].reduce((n, c) => n + (c.unread || 0), 0);
  document.title = total ? `(${total}) Global Chat` : 'Global Chat';
}

let refreshing = null;
export function refreshConversations() {
  if (refreshing) return refreshing;
  refreshing = api('/conversations').then(({ conversations }) => {
    const ids = new Set(conversations.map((c) => c.id));
    for (const id of [...state.conversations.keys()]) if (!ids.has(id)) removeConversation(id, { silent: true });
    for (const c of conversations) upsertConversation(c);
    renderConvList();
    if (state.activeId) renderHeader();
  }).finally(() => { refreshing = null; });
  return refreshing;
}

export function removeConversation(id, { silent = false } = {}) {
  const c = getConv(id);
  state.conversations.delete(id);
  state.messages.delete(id);
  if (state.activeId === id) {
    closeConversation();
    if (!silent && c) toast(`Ya no participas en “${convTitle(c)}”`);
  }
  renderConvList();
}

/* ---------- Abrir / cerrar ---------- */

export async function openConversation(id) {
  const c = getConv(id);
  if (!c) return;
  if (state.activeId !== id) {
    if (state.activeId) state.drafts.set(state.activeId, input.value);
    stopTyping();
    state.replyTo = null;
    renderReply();
    input.value = state.drafts.get(id) || '';
    autosize();
  }
  state.activeId = id;
  $('#welcome').hidden = true;
  $('#chatView').hidden = false;
  document.body.classList.add('chat-open');
  renderHeader();
  renderConvList();
  document.dispatchEvent(new CustomEvent('conversation:opened'));

  if (!state.messages.has(id)) {
    messagesEl.innerHTML = '<div class="chat-note">Cargando mensajes…</div>';
    try {
      await loadMessages(id);
    } catch (e) {
      if (state.activeId === id) messagesEl.innerHTML = `<div class="chat-note">${esc(e.message)}</div>`;
      return;
    }
  }
  if (state.activeId !== id) return;
  renderMessages({ scroll: 'bottom' });
  markRead(id);
  if (matchMedia('(pointer: fine)').matches) input.focus();
}

export function closeConversation() {
  if (state.activeId) state.drafts.set(state.activeId, input.value);
  stopTyping();
  state.activeId = null;
  $('#chatView').hidden = true;
  $('#welcome').hidden = false;
  $('#infoDrawer').hidden = true;
  document.body.classList.remove('chat-open', 'info-open');
  renderConvList();
}

async function loadMessages(id) {
  const r = await api(`/conversations/${id}/messages?limit=40`);
  r.messages.forEach((m) => state.seen.add(m.id));
  const local = (state.messages.get(id) || []).filter((m) => !m.id);
  state.messages.set(id, mergeInto(r.messages, local));
  state.hasMore.set(id, r.hasMore);
}

function mergeInto(arr, incoming) {
  for (const m of incoming) {
    const i = arr.findIndex((x) => sameMsg(x, m));
    if (i >= 0) { if (m.id || !arr[i].id) arr[i] = m; } else arr.push(m);
  }
  return arr.sort(byDate);
}

/* ---------- Cabecera ---------- */

export function renderHeader() {
  const c = getConv(state.activeId);
  if (!c) return;
  $('#peerAvatar').innerHTML = convAvatarHTML(c, 'sm');
  $('#peerName').textContent = convTitle(c);
  const t = typingText(c);
  let status = t;
  if (!t) {
    if (c.type === 'direct') {
      const o = otherMember(c);
      status = o?.online ? 'en línea' : formatLastSeen(o?.lastSeen);
    } else {
      status = c.members.map((m) => (m.id === state.me.id ? 'Tú' : m.displayName)).join(', ');
    }
  }
  const el = $('#peerStatus');
  el.textContent = status;
  el.classList.toggle('is-typing', Boolean(t));
  el.classList.toggle('is-online', !t && c.type === 'direct' && Boolean(otherMember(c)?.online));
}

/* ---------- Mensajes ---------- */

function messageHTML(m, c, mine, grouped) {
  const key = m.id || m.clientId;
  const showName = !mine && c.type === 'group' && !grouped;
  const reply = m.replyTo
    ? `<button class="quote" data-jump="${esc(m.replyTo.id)}"><strong>${esc(m.replyTo.senderId === state.me.id ? 'Tú' : m.replyTo.senderName)}</strong><span>${m.replyTo.deleted ? '<i>Mensaje eliminado</i>' : esc(m.replyTo.content)}</span></button>`
    : '';
  const body = m.deleted
    ? `<p class="text deleted">${ICONS.ban} ${mine ? 'Eliminaste este mensaje' : 'Se eliminó este mensaje'}</p>`
    : `<p class="text">${linkify(esc(m.content))}</p>`;
  const meta = `<span class="meta"><time datetime="${esc(m.createdAt)}">${formatTime(m.createdAt)}</time>${mine && !m.deleted ? statusIcon(m, c) : ''}</span>`;
  let actions = '';
  if (m.failed) actions = `<button data-act="retry" title="Reintentar envío" aria-label="Reintentar envío">${ICONS.retry}</button>`;
  else if (m.id && !m.deleted) {
    actions = `<button data-act="reply" title="Responder" aria-label="Responder">${ICONS.reply}</button>`
      + (mine ? `<button data-act="delete" title="Eliminar" aria-label="Eliminar mensaje">${ICONS.trash}</button>` : '');
  }
  return `<div class="msg ${mine ? 'out' : 'in'}${grouped ? ' grouped' : ''}" data-key="${esc(key)}"${m.id ? ` id="m-${esc(m.id)}"` : ''}>
    <div class="bubble">${showName ? `<span class="sender av-text-c${hueOf(m.sender.id)}">${esc(m.sender.displayName)}</span>` : ''}${reply}${body}${meta}</div>
    ${actions ? `<div class="msg-actions">${actions}</div>` : ''}</div>`;
}

export function renderMessages({ scroll = 'auto' } = {}) {
  const id = state.activeId;
  const c = getConv(id);
  if (!c) return;
  const list = state.messages.get(id) || [];
  const nearBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 140;
  const prevHeight = messagesEl.scrollHeight;
  const prevTop = messagesEl.scrollTop;

  let html = state.hasMore.get(id)
    ? '<div class="chat-note">Desliza hacia arriba para ver mensajes anteriores</div>'
    : `<div class="chat-note">${list.length ? 'Inicio de la conversación' : 'Aún no hay mensajes. Escribe el primero.'}</div>`;
  let lastDay = '';
  let lastSender = null;
  let lastTime = 0;
  for (const m of list) {
    const d = new Date(m.createdAt);
    const day = d.toDateString();
    if (day !== lastDay) {
      html += `<div class="day-sep"><span>${esc(formatDayLabel(m.createdAt))}</span></div>`;
      lastDay = day;
      lastSender = null;
    }
    const grouped = lastSender === m.sender.id && d - lastTime < 5 * 60 * 1000;
    lastSender = m.sender.id;
    lastTime = d;
    html += messageHTML(m, c, m.sender.id === state.me.id, grouped);
  }
  messagesEl.innerHTML = html;

  if (scroll === 'bottom' || (scroll === 'auto' && nearBottom)) messagesEl.scrollTop = messagesEl.scrollHeight;
  else if (scroll === 'keep') messagesEl.scrollTop = messagesEl.scrollHeight - prevHeight + prevTop;
  else messagesEl.scrollTop = prevTop;
  updateJump();
}

function updateJump() {
  $('#jumpBtn').hidden = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 300;
}

async function loadOlder() {
  const id = state.activeId;
  if (!id || state.loadingOlder || !state.hasMore.get(id)) return;
  const arr = state.messages.get(id);
  const oldest = arr?.find((m) => m.id);
  if (!oldest) return;
  state.loadingOlder = true;
  try {
    const r = await api(`/conversations/${id}/messages?before=${encodeURIComponent(oldest.createdAt)}&limit=40`);
    r.messages.forEach((m) => state.seen.add(m.id));
    mergeInto(arr, r.messages);
    state.hasMore.set(id, r.hasMore);
    if (state.activeId === id) renderMessages({ scroll: 'keep' });
  } catch (e) {
    toast(e.message, 'error');
  } finally {
    state.loadingOlder = false;
  }
}

/* ---------- Lectura ---------- */

export function markRead(id) {
  const c = getConv(id);
  if (!c || document.visibilityState !== 'visible') return;
  const had = c.unread > 0;
  c.unread = 0;
  renderConvList();
  const arr = state.messages.get(id) || [];
  const needs = had || arr.some((m) => m.id && m.sender.id !== state.me.id && !m.readBy.includes(state.me.id));
  if (!needs || !state.socket?.connected) return;
  emitAck(state.socket, 'messages:read', { conversationId: id }).catch(() => {});
}

/* ---------- Envío con cola de reintentos ---------- */

function send() {
  const text = input.value.replace(/\r\n/g, '\n').trim();
  const c = getConv(state.activeId);
  if (!text || !c) return;
  if (text.length > 4000) return toast('El mensaje supera los 4000 caracteres', 'error');
  const r = state.replyTo;
  const clientId = uid();
  const local = {
    id: null, clientId, conversationId: c.id,
    sender: { id: state.me.id, displayName: state.me.displayName, username: state.me.username },
    content: text, deleted: false,
    replyTo: r ? { id: r.id, senderId: r.sender.id, senderName: r.sender.displayName, content: r.content.slice(0, 200), deleted: false } : null,
    createdAt: new Date().toISOString(), deliveredTo: [], readBy: [],
  };
  if (!state.messages.has(c.id)) state.messages.set(c.id, []);
  state.messages.get(c.id).push(local);
  state.pending.set(clientId, { conversationId: c.id, content: text, replyTo: r ? r.id : null, clientId });

  input.value = '';
  autosize();
  state.drafts.delete(c.id);
  state.replyTo = null;
  renderReply();
  stopTyping();
  c.lastMessage = local;
  c.lastActivity = local.createdAt;
  renderMessages({ scroll: 'bottom' });
  renderConvList();
  trySend(clientId);
}

async function trySend(clientId) {
  const p = state.pending.get(clientId);
  if (!p || p.inFlight || !state.socket?.connected) return;
  p.inFlight = true;
  try {
    const { message } = await emitAck(state.socket, 'message:send', {
      conversationId: p.conversationId, content: p.content, replyTo: p.replyTo, clientId,
    });
    receiveMessage(message);
  } catch (e) {
    p.inFlight = false;
    if (e.timeout) setTimeout(() => trySend(clientId), 3000); // el servidor descarta duplicados
    else if (state.socket.connected) markFailed(p, e.message);
  }
}

function markFailed(p, reason) {
  const m = (state.messages.get(p.conversationId) || []).find((x) => x.clientId === p.clientId && !x.id);
  if (m) m.failed = true;
  state.pending.delete(p.clientId);
  failed.set(p.clientId, p);
  toast(`No se envió el mensaje: ${reason}`, 'error');
  if (state.activeId === p.conversationId) renderMessages();
}
const failed = new Map();

export function flushPending() {
  for (const clientId of state.pending.keys()) trySend(clientId);
}

/* ---------- Eventos que llegan del servidor ---------- */

export function receiveMessage(msg) {
  const c = getConv(msg.conversationId);
  if (!c) { refreshConversations().catch(() => {}); return; }
  const mine = msg.sender.id === state.me.id;
  const isNew = !state.seen.has(msg.id);
  state.seen.add(msg.id);
  if (mine) state.pending.delete(msg.clientId);

  const arr = state.messages.get(c.id);
  if (arr) mergeInto(arr, [msg]);

  const lm = c.lastMessage;
  if (!lm || sameMsg(lm, msg) || new Date(msg.createdAt) >= new Date(lm.createdAt)) {
    c.lastMessage = msg;
    c.lastActivity = msg.createdAt;
  }

  if (isNew && !mine) {
    state.typing.get(c.id)?.delete(msg.sender.id);
    if (state.activeId === c.id && document.visibilityState === 'visible') markRead(c.id);
    else {
      c.unread = (c.unread || 0) + 1;
      notify(c, msg);
    }
  }
  if (state.activeId === c.id && arr) {
    renderMessages({ scroll: mine ? 'bottom' : 'auto' });
    renderHeader();
  }
  renderConvList();
}

export function onDeleted({ id, conversationId }) {
  const c = getConv(conversationId);
  if (!c) return;
  for (const m of state.messages.get(conversationId) || []) {
    if (m.id === id) { m.deleted = true; m.content = ''; }
    if (m.replyTo?.id === id) { m.replyTo.deleted = true; m.replyTo.content = ''; }
  }
  if (c.lastMessage?.id === id) { c.lastMessage.deleted = true; c.lastMessage.content = ''; }
  if (state.replyTo?.id === id) { state.replyTo = null; renderReply(); }
  if (state.activeId === conversationId) renderMessages();
  renderConvList();
}

export function onRead({ conversationId, userId, at }) {
  const c = getConv(conversationId);
  if (!c) return;
  if (userId === state.me.id) { c.unread = 0; renderConvList(); return; }
  const limit = new Date(at);
  const update = (m) => {
    if (m && m.id && m.sender.id !== userId && new Date(m.createdAt) <= limit) {
      if (!m.readBy.includes(userId)) m.readBy.push(userId);
      if (!m.deliveredTo.includes(userId)) m.deliveredTo.push(userId);
    }
  };
  (state.messages.get(conversationId) || []).forEach(update);
  update(c.lastMessage);
  if (state.activeId === conversationId) renderMessages();
  renderConvList();
}

export function onDelivered({ conversationId, userId }) {
  const c = getConv(conversationId);
  if (!c) return;
  const update = (m) => { if (m && m.id && m.sender.id !== userId && !m.deliveredTo.includes(userId)) m.deliveredTo.push(userId); };
  (state.messages.get(conversationId) || []).forEach(update);
  update(c.lastMessage);
  if (state.activeId === conversationId) renderMessages();
  renderConvList();
}

export function onTyping({ conversationId, userId, typing }) {
  if (userId === state.me.id || !getConv(conversationId)) return;
  if (!state.typing.has(conversationId)) state.typing.set(conversationId, new Map());
  const users = state.typing.get(conversationId);
  clearTimeout(users.get(userId));
  if (typing) users.set(userId, setTimeout(() => { users.delete(userId); refreshTyping(conversationId); }, 6000));
  else users.delete(userId);
  refreshTyping(conversationId);
}

function refreshTyping(conversationId) {
  if (state.activeId === conversationId) renderHeader();
  renderConvList();
}

function notify(c, msg) {
  if (document.visibilityState === 'visible' || !('Notification' in window) || Notification.permission !== 'granted') return;
  const body = (c.type === 'group' ? `${msg.sender.displayName}: ` : '') + msg.content.slice(0, 120);
  const n = new Notification(convTitle(c), { body, tag: c.id, icon: 'assets/logo.svg' });
  n.onclick = () => { window.focus(); openConversation(c.id); n.close(); };
}

/* ---------- Resincronización tras reconexión ---------- */

export async function resync() {
  await refreshConversations();
  for (const id of [...state.messages.keys()]) if (id !== state.activeId) state.messages.delete(id);
  const id = state.activeId;
  const arr = id && state.messages.get(id);
  if (arr) {
    const r = await api(`/conversations/${id}/messages?limit=50`);
    r.messages.forEach((m) => state.seen.add(m.id));
    const lastKnown = [...arr].reverse().find((m) => m.id);
    const gap = r.hasMore && lastKnown && r.messages.length && new Date(r.messages[0].createdAt) > new Date(lastKnown.createdAt);
    if (gap) {
      state.messages.set(id, mergeInto(r.messages, arr.filter((m) => !m.id)));
      state.hasMore.set(id, true);
    } else mergeInto(arr, r.messages);
    if (state.activeId === id) { renderMessages(); markRead(id); }
  }
}

/* ---------- Respuesta, escritura y acciones ---------- */

function renderReply() {
  const r = state.replyTo;
  $('#replyBar').hidden = !r;
  if (!r) return;
  $('#replyName').textContent = r.sender.id === state.me.id ? 'Tú' : r.sender.displayName;
  $('#replyText').textContent = r.content;
}

function autosize() {
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 168)}px`;
  sendBtn.disabled = !input.value.trim();
}

let typingSent = null;
let typingTimer = null;
function startTyping() {
  if (!state.socket?.connected || !state.activeId) return;
  if (typingSent !== state.activeId) {
    typingSent = state.activeId;
    state.socket.emit('typing', { conversationId: typingSent, typing: true });
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping, 2500);
}
function stopTyping() {
  clearTimeout(typingTimer);
  if (typingSent && state.socket?.connected) state.socket.emit('typing', { conversationId: typingSent, typing: false });
  typingSent = null;
}

function findMessage(key) {
  return (state.messages.get(state.activeId) || []).find((m) => (m.id || m.clientId) === key);
}

export function initChat() {
  input.addEventListener('input', () => { autosize(); if (input.value.trim()) startTyping(); });
  input.addEventListener('keydown', (e) => {
    const touch = matchMedia('(pointer: coarse)').matches;
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch) {
      e.preventDefault();
      send();
    }
    if (e.key === 'Escape' && state.replyTo) { state.replyTo = null; renderReply(); }
  });
  sendBtn.addEventListener('click', () => { send(); input.focus(); });
  $('#cancelReply').addEventListener('click', () => { state.replyTo = null; renderReply(); input.focus(); });

  messagesEl.addEventListener('scroll', () => {
    updateJump();
    if (messagesEl.scrollTop < 80) loadOlder();
  });
  $('#jumpBtn').addEventListener('click', () => messagesEl.scrollTo({ top: messagesEl.scrollHeight, behavior: 'smooth' }));

  messagesEl.addEventListener('click', async (e) => {
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      const el = document.getElementById(`m-${jump.dataset.jump}`);
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400); }
      else toast('Ese mensaje es más antiguo; desliza hacia arriba para cargarlo');
      return;
    }
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const m = findMessage(btn.closest('.msg').dataset.key);
    if (!m) return;
    if (btn.dataset.act === 'reply') {
      state.replyTo = m;
      renderReply();
      input.focus();
    } else if (btn.dataset.act === 'delete') {
      if (!(await confirmDialog('¿Eliminar este mensaje para todos?', { confirmText: 'Eliminar', danger: true }))) return;
      if (!state.socket?.connected) return toast('Sin conexión. Inténtalo cuando vuelva Internet', 'error');
      emitAck(state.socket, 'message:delete', { messageId: m.id }).catch((err) => toast(err.message, 'error'));
    } else if (btn.dataset.act === 'retry') {
      const p = failed.get(m.clientId);
      if (!p) return;
      failed.delete(m.clientId);
      m.failed = false;
      state.pending.set(m.clientId, { conversationId: p.conversationId, content: p.content, replyTo: p.replyTo, clientId: p.clientId });
      renderMessages();
      trySend(m.clientId);
    }
  });
}
