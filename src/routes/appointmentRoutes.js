const router = require('express').Router();
const controller = require('../controllers/appointmentController');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/', controller.list);
router.get('/google-status', controller.googleFeed);
router.post('/', controller.create);
router.patch('/:appointmentID/status', controller.updateStatus);

module.exports = router;
