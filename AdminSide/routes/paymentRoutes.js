const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const authMiddleware = require('../middleware/auth'); // Adjust path to your auth middleware

router.get('/all', authMiddleware, paymentController.getAllTransactions);
router.put('/update-status/:transactionId', authMiddleware, paymentController.updateTransactionStatus);

module.exports = router;