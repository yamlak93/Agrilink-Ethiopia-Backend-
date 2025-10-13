const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const authMiddleware = require('../middleware/auth');

router.get('/overview', authMiddleware, reportController.getOverviewReport);
router.get('/users', authMiddleware, reportController.getUserReport);
router.get('/products', authMiddleware, reportController.getProductReport);
router.get('/orders', authMiddleware, reportController.getOrderReport);
router.get('/delivery', authMiddleware, reportController.getDeliveryReport);
router.get('/financial', authMiddleware, reportController.getFinancialReport);

module.exports = router;