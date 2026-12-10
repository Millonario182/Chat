import { state, getConv, otherMember, myRole, upsertConversation } from './state.js';
import { api } from './api.js';
import { $, esc, avatarHTML, toast, debounce, formatLastSeen, confirmDialog } from './ui.js';
import { openConversation, renderConvList, removeConversation, convAvatarHTML } from './chat.js';

const userCache = new Map();

export function openPanel(name) {
  closePanels();
  const p = $(`#${name}Panel`);
  p.hidden = false;
  setTimeout(() => p.querySelector('input:not([type="file"])')?.focus(), 50);
}

export function closePanels() {
  document.querySelectorAll('.panel').forEach((p) => { p.hidden = true; });
}

async function searchUsers(q) {
  const { users } = await api(`/users/search?q=${encodeURIComponent(q)}`);
  users.forEach((u) => userCache.set(u.id, u));
  return users;
}

function userItem(u, { selected = false, extra = '' } = {}) {
  return `<li><button class="user-item${selected ? ' selected' : ''}" data-id="${esc(u.id)}" aria-pressed="${selected}">
    ${avatarHTML(u)}<span class="user-text"><strong>${esc(u.displayName)}</strong><small>@${esc(u.username)}${u.about ? ` · ${esc(u.about)}` : ''}</small></span>${extra}</button></li>`;
}

// Búsqueda con antirrebote y descarte de respuestas obsoletas
function bindSearch(inputEl, hintEl, onResults, defaultHint) {
  const run = debounce(async () => {
    const q = inputEl.value.trim();
    if (q.length < 2) { hintEl.textContent = defaultHint; hintEl.hidden = false; onResults(null); return; }
    hintEl.textContent = 'Buscando…';
    hintEl.hidden = false;
    try {
      const users = await searchUsers(q);
      if (inputEl.value.trim() !== q) return;
      hintEl.hidden = users.length > 0;
      hintEl.textContent = 'No encontramos a nadie con ese nombre o usuario.';
      onResults(users);
    } catch (e) {
      hintEl.textContent = e.message;
    }
  }, 300);
  inputEl.addEventListener('input', run);
}

async function startDirect(userId) {
  try {
    const { conversation } = await api('/conversations/direct', { method: 'POST', body: { userId } });
    upsertConversation(conversation);
    closePanels();
    renderConvList();
    openConversation(conversation.id);
  } catch (e) {
    toast(e.message, 'error');
  }
}

/* ---------- Nueva conversación ---------- */

const CHAT_HINT = 'Escribe al menos 2 letras para buscar en toda la plataforma.';

export function showNewChat() {
  openPanel('newChat');
  $('#userSearch').value = '';
  $('#userResults').innerHTML = '';
  $('#userSearchHint').textContent = CHAT_HINT;
  $('#userSearchHint').hidden = false;
  renderRecent(true);
}

function renderRecent(show) {
  const contacts = [...state.conversations.values()]
    .filter((c) => c.type === 'direct')
    .sort((a, b) => new Date(b.lastActivity) - new Date(a.lastActivity))
    .map(otherMember).filter((u) => u && u.id !== state.me.id);
  $('#recentTitle').hidden = !show || !contacts.length;
  $('#recentContacts').hidden = !show;
  $('#recentContacts').innerHTML = contacts.map((u) => userItem(u)).join('');
}

/* ---------- Nuevo grupo ---------- */

const selected = new Map();
let lastGroupResults = [];

function renderGroupState() {
  $('#groupChips').innerHTML = [...selected.values()].map((u) => `<button class="chip" data-id="${esc(u.id)}" title="Quitar">${avatarHTML(u, 'xs')}<span>${esc(u.displayName)}</span><span aria-hidden="true">×</span></button>`).join('');
  $('#groupUserResults').innerHTML = lastGroupResults.map((u) => userItem(u, { selected: selected.has(u.id), extra: '<span class="check" aria-hidden="true"></span>' })).join('');
  $('#createGroupBtn').disabled = !selected.size || !$('#groupName').value.trim();
  $('#createGroupBtn').textContent = selected.size ? `Crear grupo con ${selected.size + 1} personas` : 'Crear grupo';
}

export function showNewGroup() {
  selected.clear();
  lastGroupResults = [];
  $('#groupName').value = '';
  $('#groupUserSearch').value = '';
  renderGroupState();
  openPanel('newGroup');
}

/* ---------- Panel de información ---------- */

export function openInfo() {
  if (!state.activeId) return;
  $('#infoDrawer').hidden = false;
  document.body.classList.add('info-open');
  renderInfo();
}

export function closeInfo() {
  $('#infoDrawer').hidden = true;
  document.body.classList.remove('info-open');
}

export function renderInfo() {
  if ($('#infoDrawer').hidden) return;
  const c = getConv(state.activeId);
  if (!c) return closeInfo();
  const body = $('#infoBody');

  if (c.type === 'direct') {
    const u = otherMember(c);
    $('#infoTitle').textContent = 'Información del contacto';
    body.innerHTML = `<div class="info-hero">${avatarHTML(u, 'xl')}<h3>${esc(u.displayName)}</h3><p class="muted">@${esc(u.username)}</p><p class="muted small">${u.online ? 'en línea' : esc(formatLastSeen(u.lastSeen))}</p></div>
      <div class="info-section"><h4>Estado</h4><p>${esc(u.about || 'Sin estado')}</p></div>`;
    return;
  }

  const admin = myRole(c) === 'admin';
  const members = [...c.members].sort((a, b) => (a.id === state.me.id ? -1 : b.id === state.me.id ? 1 : a.displayName.localeCompare(b.displayName)));
  $('#infoTitle').textContent = 'Información del grupo';
  body.innerHTML = `
    <div class="info-hero">${convAvatarHTML(c, 'xl')}
      ${admin ? `<form id="renameForm" class="rename"><input name="name" maxlength="60" value="${esc(c.name)}" aria-label="Nombre del grupo"><button class="btn-ghost small">Guardar</button></form>` : `<h3>${esc(c.name)}</h3>`}
      <p class="muted">Grupo con ${c.members.length} participantes</p></div>
    ${admin ? `<div class="info-section"><h4>Añadir participantes</h4>
      <label class="search-box"><input id="addMemberSearch" type="search" placeholder="Buscar por nombre o @usuario" autocomplete="off"></label>
      <p class="panel-hint" id="addMemberHint" hidden></p><ul class="user-list" id="addMemberResults"></ul></div>` : ''}
    <div class="info-section"><h4>Participantes</h4><ul class="user-list">${members.map((m) => `<li><div class="user-item static">${avatarHTML(m)}
      <span class="user-text"><strong>${m.id === state.me.id ? 'Tú' : esc(m.displayName)}</strong><small>@${esc(m.username)}${m.online ? ' · en línea' : ''}</small></span>
      ${m.role === 'admin' ? '<span class="role">Admin</span>' : ''}
      ${admin && m.id !== state.me.id ? `<button class="icon-btn small danger" data-remove="${esc(m.id)}" title="Quitar del grupo" aria-label="Quitar a ${esc(m.displayName)}">×</button>` : ''}
      </div></li>`).join('')}</ul></div>
    <div class="info-section"><button class="btn-danger full" id="leaveGroup">Salir del grupo</button></div>`;

  $('#renameForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim();
    if (!name) return toast('El nombre no puede estar vacío', 'error');
    try { await api(`/conversations/${c.id}`, { method: 'PATCH', body: { name } }); toast('Nombre actualizado'); } catch (err) { toast(err.message, 'error'); }
  });

  const addInput = $('#addMemberSearch');
  if (addInput) {
    bindSearch(addInput, $('#addMemberHint'), (users) => {
      const ids = new Set(getConv(c.id)?.members.map((m) => m.id));
      $('#addMemberResults').innerHTML = (users || []).filter((u) => !ids.has(u.id)).map((u) => userItem(u, { extra: '<span class="add-label">Añadir</span>' })).join('');
    }, 'Escribe al menos 2 letras.');
    $('#addMemberResults').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-id]');
      if (!b) return;
      b.disabled = true;
      try { await api(`/conversations/${c.id}/members`, { method: 'POST', body: { userIds: [b.dataset.id] } }); toast('Participante añadido'); } catch (err) { b.disabled = false; toast(err.message, 'error'); }
    });
  }

  body.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const m = c.members.find((x) => x.id === b.dataset.remove);
    if (!(await confirmDialog(`¿Quitar a ${m?.displayName || 'este participante'} del grupo?`, { confirmText: 'Quitar', danger: true }))) return;
    try { await api(`/conversations/${c.id}/members/${b.dataset.remove}`, { method: 'DELETE' }); } catch (err) { toast(err.message, 'error'); }
  }));

  $('#leaveGroup').addEventListener('click', async () => {
    if (!(await confirmDialog(`¿Salir de “${c.name}”? Dejarás de recibir sus mensajes.`, { confirmText: 'Salir', danger: true }))) return;
    try {
      await api(`/conversations/${c.id}/members/${state.me.id}`, { method: 'DELETE' });
      closeInfo();
      removeConversation(c.id, { silent: true });
      toast('Saliste del grupo');
    } catch (err) { toast(err.message, 'error'); }
  });
}

/* ---------- Inicialización ---------- */

export function initContacts() {
  document.querySelectorAll('.panel [data-close]').forEach((b) => b.addEventListener('click', closePanels));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePanels(); closeInfo(); } });

  bindSearch($('#userSearch'), $('#userSearchHint'), (users) => {
    $('#userResults').innerHTML = (users || []).map((u) => userItem(u)).join('');
    renderRecent(!users);
  }, CHAT_HINT);
  const pick = (e) => { const b = e.target.closest('[data-id]'); if (b) startDirect(b.dataset.id); };
  $('#userResults').addEventListener('click', pick);
  $('#recentContacts').addEventListener('click', pick);

  bindSearch($('#groupUserSearch'), $('#groupHint'), (users) => { lastGroupResults = users || []; renderGroupState(); }, 'Busca personas por nombre o @usuario.');
  $('#groupName').addEventListener('input', renderGroupState);
  $('#groupUserResults').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    const u = userCache.get(b.dataset.id);
    if (selected.has(u.id)) selected.delete(u.id); else selected.set(u.id, u);
    renderGroupState();
  });
  $('#groupChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (b) { selected.delete(b.dataset.id); renderGroupState(); }
  });
  $('#createGroupBtn').addEventListener('click', async () => {
    const btn = $('#createGroupBtn');
    btn.disabled = true;
    try {
      const { conversation } = await api('/conversations/group', { method: 'POST', body: { name: $('#groupName').value.trim(), memberIds: [...selected.keys()] } });
      upsertConversation(conversation);
      closePanels();
      renderConvList();
      openConversation(conversation.id);
    } catch (e) {
      toast(e.message, 'error');
      btn.disabled = false;
    }
  });

  $('#closeInfo').addEventListener('click', closeInfo);
}
