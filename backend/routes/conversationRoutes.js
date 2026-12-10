const router = require('express').Router();
const auth = require('../middleware/auth');
const c = require('../controllers/conversationController');

router.use(auth);
router.get('/', c.list);
router.post('/direct', c.createDirect);
router.post('/group', c.createGroup);
router.delete('/messages/:messageId', c.deleteMessage);
router.get('/:id', c.getOne);
router.patch('/:id', c.renameGroup);
router.post('/:id/members', c.addMembers);
router.delete('/:id/members/:userId', c.removeMember);
router.get('/:id/messages', c.getMessages);
router.post('/:id/messages', c.sendMessage);
router.post('/:id/read', c.markRead);

module.exports = router;
