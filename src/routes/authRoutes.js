const router = require('express').Router();
const controller = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

router.post('/register', controller.register);
router.post('/login', controller.login);
router.get('/google/config', controller.googleConfig);
router.post('/google', controller.googleLogin);
router.post('/logout', controller.logout);
router.get('/status', authenticate, controller.status);

module.exports = router;
