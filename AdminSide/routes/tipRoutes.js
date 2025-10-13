const express = require('express');
const router = express.Router();
const tipsController = require('../controllers/tipController');
const authMiddleware = require('../middleware/auth');

router.get('/allTips', authMiddleware, tipsController.getAllTips);
router.post('/create', authMiddleware, tipsController.createTip);
router.put('/:tipId', authMiddleware, tipsController.updateTip);
router.delete('/:tipId', authMiddleware, tipsController.deleteTip);

module.exports = router;