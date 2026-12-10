const router = require('express').Router();
const auth = require('../middleware/auth');
const c = require('../controllers/userController');

router.use(auth);
router.get('/search', c.search);
router.patch('/me', c.updateMe);
router.post('/me/password', c.changePassword);
router.get('/:id', c.getUser);

module.exports = router;
