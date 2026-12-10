import { api, getToken, setToken } from './api.js';
import { $ } from './ui.js';

function bindForm(form, { validate, submit }) {
  if (!form) return;
  const err = $('.form-error', form);
  const ok = $('.form-success', form);
  const btn = $('button[type="submit"]', form);
  const show = (msg, field) => {
    err.textContent = msg;
    err.hidden = false;
    if (field && form.elements[field]) { form.elements[field].classList.add('invalid'); form.elements[field].focus(); }
  };
  form.addEventListener('input', (e) => e.target.classList?.remove('invalid'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (ok) ok.hidden = true;
    form.querySelectorAll('.invalid').forEach((i) => i.classList.remove('invalid'));
    const data = Object.fromEntries(new FormData(form));
    const problem = validate?.(data);
    if (problem) return show(...problem);
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Un momento…';
    try {
      const msg = await submit(data);
      if (msg && ok) { ok.textContent = msg; ok.hidden = false; }
    } catch (ex) {
      show(ex.message, ex.field);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });
}

const passwordProblem = (p, field = 'password') => {
  if (p.length < 8) return ['La contraseña debe tener al menos 8 caracteres', field];
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return ['La contraseña debe combinar letras y números', field];
  return null;
};

// Si ya hay una sesión válida, ir directo a la aplicación
if ((document.getElementById('loginForm') || document.getElementById('registerForm')) && getToken()) {
  api('/auth/me', { noRedirect: true }).then(() => location.replace('index.html')).catch(() => {});
}

bindForm(document.getElementById('loginForm'), {
  validate: (d) => (!d.identifier.trim() ? ['Escribe tu correo o nombre de usuario', 'identifier'] : !d.password ? ['Escribe tu contraseña', 'password'] : null),
  submit: async (d) => {
    const { token } = await api('/auth/login', { method: 'POST', body: { identifier: d.identifier.trim(), password: d.password }, noRedirect: true });
    setToken(token);
    location.replace('index.html');
  },
});

bindForm(document.getElementById('registerForm'), {
  validate: (d) => {
    if (!d.displayName.trim()) return ['Escribe tu nombre', 'displayName'];
    if (!/^[a-z0-9_.]{3,20}$/.test(d.username.trim().toLowerCase())) return ['El usuario debe tener de 3 a 20 caracteres: minúsculas, números, punto o guion bajo', 'username'];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email.trim())) return ['Escribe un correo electrónico válido', 'email'];
    return passwordProblem(d.password) || (d.password !== d.confirm ? ['Las contraseñas no coinciden', 'confirm'] : null);
  },
  submit: async (d) => {
    const { token } = await api('/auth/register', {
      method: 'POST', noRedirect: true,
      body: { displayName: d.displayName.trim(), username: d.username.trim().toLowerCase(), email: d.email.trim(), password: d.password },
    });
    setToken(token);
    location.replace('index.html');
  },
});

bindForm(document.getElementById('forgotForm'), {
  validate: (d) => (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email.trim()) ? ['Escribe un correo electrónico válido', 'email'] : null),
  submit: async (d) => (await api('/auth/forgot-password', { method: 'POST', body: { email: d.email.trim() }, noRedirect: true })).message,
});

const resetForm = document.getElementById('resetForm');
if (resetForm) {
  const token = new URLSearchParams(location.search).get('token') || '';
  if (!/^[a-f0-9]{64}$/.test(token)) {
    const err = $('.form-error', resetForm);
    err.textContent = 'El enlace no es válido. Solicita uno nuevo desde “¿Olvidaste tu contraseña?”.';
    err.hidden = false;
    $('button[type="submit"]', resetForm).disabled = true;
  }
  bindForm(resetForm, {
    validate: (d) => passwordProblem(d.password) || (d.password !== d.confirm ? ['Las contraseñas no coinciden', 'confirm'] : null),
    submit: async (d) => {
      const { message } = await api('/auth/reset-password', { method: 'POST', body: { token, password: d.password }, noRedirect: true });
      resetForm.reset();
      setTimeout(() => location.replace('login.html'), 2500);
      return message;
    },
  });
}
