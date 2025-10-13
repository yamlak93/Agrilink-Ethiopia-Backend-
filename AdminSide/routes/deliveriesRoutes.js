const express = require('express');
const router = express.Router();
const deliveriesController = require('../controllers/deliveriesController');
const authMiddleware = require('../middleware/auth');

// Route to get all pending deliveries
router.get('/pending', authMiddleware, deliveriesController.getPendingDeliveries);
router.get('/allDeliveries', authMiddleware, deliveriesController.getAllDeliveries);

// Route to update the status of a delivery
router.put('/:deliveryId/status', authMiddleware, deliveriesController.updateDeliveryStatus);

module.exports = router; 