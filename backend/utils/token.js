const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');

function signToken(user) {
  return jwt.sign({ sub: String(user._id), v: user.tokenVersion }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn, algorithm: 'HS256',
  });
}

async function verifyToken(token) {
  if (typeof token !== 'string' || !token) throw new Error('NO_TOKEN');
  const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.v) throw new Error('INVALID_TOKEN');
  return user;
}

module.exports = { signToken, verifyToken };
