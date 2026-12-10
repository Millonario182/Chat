import { api, getToken, setToken, clearToken } from './api.js';
import { state, getConv, upsertConversation } from './state.js';
import { loadSocketLib, createSocket } from './socket.js';
import { $, esc, avatarHTML, toast, confirmDialog } from './ui.js';
import * as chat from './chat.js';
import { initContacts, showNewChat, showNewGroup, openPanel, closePanels, openInfo, closeInfo, renderInfo } from './contacts.js';

if (!getToken()) location.replace('login.html');
else init();

async function init() {
  try {
    const { user } = await api('/auth/me');
    state.me = user;
  } catch (e) {
    return showFatal(e.message);
  }
  renderMe();
  bindUI();
  initContacts();
  chat.initChat();
  try { await chat.refreshConversations(); } catch (e) { toast(e.message, 'error'); }
  document.body.classList.add('ready');
  try {
    await loadSocketLib();
    connect();
  } catch (e) {
    setConn('offline', `${e.message}. Reintentando…`);
    setTimeout(() => location.reload(), 15000);
  }
}

function showFatal(message) {
  document.body.innerHTML = `<div class="fatal"><img src="assets/logo.svg" alt="" width="64" height="64"><h1>No pudimos abrir Global Chat</h1><p>${esc(message)}</p><button class="btn-primary" id="retry">Reintentar</button></div>`;
  $('#retry').addEventListener('click', () => location.reload());
}

/* ---------- Conexión en tiempo real ---------- */

function setConn(status, text) {
  const el = $('#connBanner');
  el.hidden = status === 'online';
  el.className = `conn-banner ${status}`;
  el.textContent = text || '';
}

function connect() {
  const s = createSocket();
  state.socket = s;
  setConn('connecting', 'Conectando con el servidor…');

  s.on('connect', () => {
    setConn('online');
    chat.flushPending();
    chat.resync().catch(() => {});
  });
  s.on('disconnect', (reason) => {
    setConn('connecting', 'Sin conexión. Tus mensajes se enviarán al reconectar.');
    if (reason === 'io server disconnect') setTimeout(() => s.connect(), 800);
  });
  s.on('connect_error', (err) => {
    if (err.message === 'UNAUTHORIZED') {
      clearToken();
      location.replace('login.html');
      return;
    }
    setConn('connecting', 'Conectando con el servidor… Si estuvo inactivo puede tardar hasta un minuto.');
  });

  s.on('message:new', chat.receiveMessage);
  s.on('message:deleted', chat.onDeleted);
  s.on('messages:read', chat.onRead);
  s.on('messages:delivered', chat.onDelivered);
  s.on('typing', chat.onTyping);
  s.on('presence', onPresence);
  s.on('conversation:new', ({ conversation }) => {
    if (!getConv(conversation.id)) upsertConversation(conversation);
    chat.renderConvList();
  });
  s.on('conversation:updated', ({ conversation }) => {
    upsertConversation(conversation, { keepUnread: true });
    chat.renderConvList();
    if (state.activeId === conversation.id) { chat.renderHeader(); chat.renderMessages(); renderInfo(); }
  });
  s.on('conversation:removed', ({ conversationId }) => chat.removeConversation(conversationId));
  s.on('user:updated', ({ user }) => {
    for (const c of state.conversations.values()) for (const m of c.members) if (m.id === user.id) Object.assign(m, user);
    if (user.id === state.me.id) { Object.assign(state.me, user); renderMe(); }
    chat.renderConvList();
    if (state.activeId) { chat.renderHeader(); renderInfo(); }
  });

  window.addEventListener('online', () => { if (!s.connected) s.connect(); });
}

function onPresence({ userId, online, lastSeen }) {
  for (const c of state.conversations.values()) {
    for (const m of c.members) if (m.id === userId) { m.online = online; if (lastSeen) m.lastSeen = lastSeen; }
  }
  chat.renderConvList();
  if (state.activeId) { chat.renderHeader(); renderInfo(); }
}

/* ---------- Perfil ---------- */

function renderMe() {
  const me = state.me;
  $('#meAvatar').innerHTML = avatarHTML(me, 'md');
  $('#meName').textContent = me.displayName;
  $('#meUser').textContent = `@${me.username}`;
  $('#profileAvatar').innerHTML = avatarHTML(me, 'xl');
  $('#profileUsername').textContent = `@${me.username}`;
  $('#profileEmail').textContent = me.email;
}

function fillProfileForm() {
  const f = $('#profileForm');
  f.elements.displayName.value = state.me.displayName;
  f.elements.about.value = state.me.about || '';
  $('.form-error', f).hidden = true;
  $('#removeAvatar').hidden = !state.me.avatar;
}

async function resizeImage(file, size = 192) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Usa una imagen JPG, PNG o WebP');
  if (file.size > 10 * 1024 * 1024) throw new Error('La imagen supera 10 MB');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('No se pudo leer la imagen'));
      i.src = url;
    });
    const side = Math.min(img.width, img.height);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function saveProfile(body) {
  const { user } = await api('/users/me', { method: 'PATCH', body });
  state.me = user;
  renderMe();
  fillProfileForm();
}

/* ---------- Interfaz ---------- */

function bindUI() {
  $('#convList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (b) chat.openConversation(b.dataset.id);
  });
  $('#convSearch').addEventListener('input', chat.renderConvList);

  $('#newChatBtn').addEventListener('click', showNewChat);
  $('#emptyNewChat').addEventListener('click', showNewChat);
  $('#welcomeNewChat').addEventListener('click', showNewChat);
  $('#newGroupBtn').addEventListener('click', showNewGroup);
  $('#meBtn').addEventListener('click', () => { fillProfileForm(); openPanel('profile'); });
  $('#backBtn').addEventListener('click', chat.closeConversation);
  $('#peerBtn').addEventListener('click', () => ($('#infoDrawer').hidden ? openInfo() : closeInfo()));
  document.addEventListener('conversation:opened', () => { if (!$('#infoDrawer').hidden) renderInfo(); });

  // Menú principal
  const menu = $('#mainMenu');
  const menuBtn = $('#menuBtn');
  const toggleMenu = (open) => { menu.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open)); };
  menuBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(menu.hidden); });
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) toggleMenu(false); });
  menu.addEventListener('click', async (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    toggleMenu(false);
    if (action === 'profile') { fillProfileForm(); openPanel('profile'); }
    if (action === 'notifications') {
      if (!('Notification' in window)) return toast('Este navegador no admite notificaciones', 'error');
      const p = await Notification.requestPermission();
      toast(p === 'granted' ? 'Notificaciones activadas' : 'El navegador bloqueó las notificaciones. Puedes permitirlas en la configuración del sitio', p === 'granted' ? 'info' : 'error');
    }
    if (action === 'logout') logout();
    if (action === 'logout-all') {
      if (!(await confirmDialog('Se cerrará tu sesión en todos los dispositivos, incluido este.', { confirmText: 'Cerrar sesiones', danger: true }))) return;
      try { await api('/auth/logout-all', { method: 'POST' }); } catch (err) { return toast(err.message, 'error'); }
      logout();
    }
  });

  // Perfil
  $('#avatarInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { await saveProfile({ avatar: await resizeImage(file) }); toast('Foto actualizada'); } catch (err) { toast(err.message, 'error'); }
  });
  $('#removeAvatar').addEventListener('click', async () => {
    try { await saveProfile({ avatar: '' }); toast('Foto eliminada'); } catch (err) { toast(err.message, 'error'); }
  });
  $('#profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const err = $('.form-error', f);
    err.hidden = true;
    const displayName = f.elements.displayName.value.trim();
    if (!displayName) { err.textContent = 'El nombre no puede estar vacío'; err.hidden = false; return; }
    try { await saveProfile({ displayName, about: f.elements.about.value.trim() }); toast('Perfil guardado'); } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  });
  $('#passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const err = $('.form-error', f);
    err.hidden = true;
    const { currentPassword, newPassword } = Object.fromEntries(new FormData(f));
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      err.textContent = 'La contraseña nueva necesita 8 caracteres o más, con letras y números';
      err.hidden = false;
      return;
    }
    try {
      const { token } = await api('/users/me/password', { method: 'POST', body: { currentPassword, newPassword }, noRedirect: true });
      setToken(token);
      f.reset();
      toast('Contraseña actualizada. Se cerraron tus otras sesiones');
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.activeId) chat.markRead(state.activeId);
  });

  // En móvil, el botón "atrás" del sistema vuelve a la lista
  window.addEventListener('popstate', () => { if (state.activeId) chat.closeConversation(); });
  document.addEventListener('conversation:opened', () => {
    if (matchMedia('(max-width: 820px)').matches && history.state?.chat !== true) history.pushState({ chat: true }, '');
  });
}

function logout() {
  state.socket?.disconnect();
  clearToken();
  location.replace('login.html');
}

export { closePanels };
