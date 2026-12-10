const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const auth = require('../middleware/auth');
const c = require('../controllers/authController');

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo' },
});

router.post('/register', limiter, c.register);
router.post('/login', limiter, c.login);
router.post('/forgot-password', limiter, c.forgotPassword);
router.post('/reset-password', limiter, c.resetPassword);
router.get('/me', auth, c.me);
router.post('/logout-all', auth, c.logoutAll);

module.exports = router;
