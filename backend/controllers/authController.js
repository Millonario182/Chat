const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const User = require('../models/User');
const HttpError = require('../utils/httpError');
const ah = require('../utils/asyncHandler');
const { signToken } = require('../utils/token');
const { sendMail } = require('../utils/mailer');
const { USERNAME_RE, EMAIL_RE, cleanText, passwordError } = require('../utils/validators');

const ROUNDS = 12;
const DUMMY_HASH = bcrypt.hashSync('global-chat-dummy-password', ROUNDS);
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

exports.register = ah(async (req, res) => {
  const username = cleanText(req.body.username, 40).toLowerCase().replace(/^@/, '');
  const displayName = cleanText(req.body.displayName, 40);
  const email = cleanText(req.body.email, 120).toLowerCase();
  const { password } = req.body;

  if (!displayName) throw new HttpError(400, 'Escribe tu nombre', 'displayName');
  if (!USERNAME_RE.test(username)) throw new HttpError(400, 'El usuario debe tener de 3 a 20 caracteres: minúsculas, números, punto o guion bajo', 'username');
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Escribe un correo electrónico válido', 'email');
  const pe = passwordError(password);
  if (pe) throw new HttpError(400, pe, 'password');

  const exists = await User.findOne({ $or: [{ username }, { email }] }).select('username').lean();
  if (exists) {
    throw exists.username === username
      ? new HttpError(409, 'Ese nombre de usuario ya está en uso', 'username')
      : new HttpError(409, 'Ya existe una cuenta con ese correo', 'email');
  }

  let user;
  try {
    user = await User.create({ username, displayName, email, password: await bcrypt.hash(password, ROUNDS) });
  } catch (e) {
    if (e.code === 11000) throw new HttpError(409, 'El usuario o el correo ya están registrados');
    throw e;
  }
  res.status(201).json({ token: signToken(user), user: user.toPrivate() });
});

exports.login = ah(async (req, res) => {
  const identifier = cleanText(req.body.identifier, 120).toLowerCase().replace(/^@/, '');
  const { password } = req.body;
  if (!identifier || typeof password !== 'string' || !password) throw new HttpError(400, 'Completa todos los campos');

  const user = await User.findOne(identifier.includes('@') ? { email: identifier } : { username: identifier }).select('+password');
  const ok = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Usuario o contraseña incorrectos');
  res.json({ token: signToken(user), user: user.toPrivate() });
});

exports.me = (req, res) => res.json({ user: req.user.toPrivate() });

exports.logoutAll = ah(async (req, res) => {
  req.user.tokenVersion += 1;
  await req.user.save();
  req.app.get('io').in(`user:${req.user._id}`).disconnectSockets(true);
  res.json({ message: 'Se cerró la sesión en todos los dispositivos' });
});

exports.forgotPassword = ah(async (req, res) => {
  const email = cleanText(req.body.email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Escribe un correo electrónico válido', 'email');

  const user = await User.findOne({ email });
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    user.resetTokenHash = sha256(token);
    user.resetTokenExpires = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
    const link = `${env.appUrl}/reset.html?token=${token}`;
    try {
      await sendMail({
        to: user.email,
        subject: 'Restablece tu contraseña de Global Chat',
        text: `Hola ${user.displayName}:\n\nPara crear una contraseña nueva abre este enlace (vence en 30 minutos):\n${link}\n\nSi no lo solicitaste, ignora este correo.`,
        html: `<p>Hola ${user.displayName.replace(/[<>&]/g, '')}:</p><p>Para crear una contraseña nueva abre este enlace (vence en 30 minutos):</p><p><a href="${link}">Restablecer contraseña</a></p><p>Si no lo solicitaste, ignora este correo.</p>`,
      });
    } catch (e) {
      console.error('[mail] No se pudo enviar el correo de recuperación:', e.message);
    }
  }
  // Misma respuesta exista o no la cuenta (evita revelar correos registrados)
  res.json({ message: 'Si el correo está registrado, recibirás un enlace para restablecer la contraseña.' });
});

exports.resetPassword = ah(async (req, res) => {
  const { token, password } = req.body;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, 'El enlace no es válido o ya venció');
  const pe = passwordError(password);
  if (pe) throw new HttpError(400, pe, 'password');

  const user = await User.findOne({ resetTokenHash: sha256(token), resetTokenExpires: { $gt: new Date() } });
  if (!user) throw new HttpError(400, 'El enlace no es válido o ya venció. Solicita uno nuevo');

  user.password = await bcrypt.hash(password, ROUNDS);
  user.resetTokenHash = undefined;
  user.resetTokenExpires = undefined;
  user.tokenVersion += 1;
  await user.save();
  req.app.get('io').in(`user:${user._id}`).disconnectSockets(true);
  res.json({ message: 'Contraseña actualizada. Ya puedes iniciar sesión' });
});
