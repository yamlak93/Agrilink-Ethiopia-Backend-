// BuyerSide/routes/chapaRoutes.js
const express = require('express');
const router = express.Router();
const { initializePayment, verifyPayment, getReceipt, initializeCartPayment, verifyCartPayment } = require('../controller/chapaController');
const authMiddleware = require('../../middlewares/auth');

router.post('/initialize', authMiddleware, initializePayment);
router.get('/verify', authMiddleware, verifyPayment);
router.post('/verify', authMiddleware, verifyPayment);
router.get('/receipt/:orderId', authMiddleware, getReceipt);
router.post('/initialize-cart', authMiddleware, initializeCartPayment);
router.post('/verify-cart', authMiddleware, verifyCartPayment);

module.exports = router;