const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Conversation = require('../models/Conversation');
const HttpError = require('../utils/httpError');
const ah = require('../utils/asyncHandler');
const { signToken } = require('../utils/token');
const { PUBLIC_USER_FIELDS, formatUser } = require('../utils/format');
const { cleanText, escapeRegex, passwordError, isValidId, AVATAR_RE, AVATAR_MAX } = require('../utils/validators');

exports.search = ah(async (req, res) => {
  const q = cleanText(req.query.q, 40).replace(/^@/, '');
  if (q.length < 2) return res.json({ users: [] });
  const rx = new RegExp(escapeRegex(q), 'i');
  const users = await User.find({ _id: { $ne: req.user._id }, $or: [{ username: rx }, { displayName: rx }] })
    .select(PUBLIC_USER_FIELDS).sort({ displayName: 1 }).limit(20).lean();
  res.json({ users: users.map(formatUser) });
});

exports.getUser = ah(async (req, res) => {
  if (!isValidId(req.params.id)) throw new HttpError(400, 'Usuario inválido');
  const user = await User.findById(req.params.id).select(PUBLIC_USER_FIELDS).lean();
  if (!user) throw new HttpError(404, 'Usuario no encontrado');
  res.json({ user: formatUser(user) });
});

exports.updateMe = ah(async (req, res) => {
  const { displayName, about, avatar } = req.body;
  if (displayName !== undefined) {
    const d = cleanText(displayName, 40);
    if (!d) throw new HttpError(400, 'El nombre no puede estar vacío', 'displayName');
    req.user.displayName = d;
  }
  if (about !== undefined) req.user.about = cleanText(about, 140);
  if (avatar !== undefined) {
    if (avatar !== '' && !(typeof avatar === 'string' && avatar.length <= AVATAR_MAX && AVATAR_RE.test(avatar))) {
      throw new HttpError(400, 'La imagen no es válida o es demasiado grande', 'avatar');
    }
    req.user.avatar = avatar;
  }
  await req.user.save();

  const convs = await Conversation.find({ 'members.user': req.user._id }).select('_id').lean();
  const rooms = [`user:${req.user._id}`, ...convs.map((c) => `conv:${c._id}`)];
  req.app.get('io').to(rooms).emit('user:updated', { user: formatUser(req.user) });
  res.json({ user: req.user.toPrivate() });
});

exports.changePassword = ah(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select('+password');
  if (typeof currentPassword !== 'string' || !(await bcrypt.compare(currentPassword, user.password))) {
    throw new HttpError(400, 'La contraseña actual no es correcta', 'currentPassword');
  }
  const pe = passwordError(newPassword);
  if (pe) throw new HttpError(400, pe, 'newPassword');
  user.password = await bcrypt.hash(newPassword, 12);
  user.tokenVersion += 1;
  await user.save();
  // Cierra las demás sesiones; este dispositivo recibe un token nuevo
  req.app.get('io').in(`user:${user._id}`).disconnectSockets(true);
  res.json({ token: signToken(user), message: 'Contraseña actualizada' });
});
