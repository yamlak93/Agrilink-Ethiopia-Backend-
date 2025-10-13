const express = require('express');
const router = express.Router();
const ordersController = require('../controllers/ordersController');
const authMiddleware = require('../middleware/auth'); 

router.get('/total', authMiddleware, ordersController.getTotalOrders);
router.get('/all', authMiddleware, ordersController.getAllOrders);
router.put('/update/:orderId', ordersController.updateOrder);
router.delete('/delete/:orderId', authMiddleware, ordersController.deleteOrder);

module.exports = router; 