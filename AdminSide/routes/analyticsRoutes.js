const express = require('express');
const router = express.Router();
const analyticsController = require('../controllers/analyticsController');
const authMiddleware = require('../middleware/auth'); // Adjust path to your auth middleware

// Protected routes for admin analytics
router.get('/farmers-summary', authMiddleware, analyticsController.getFarmersSummary);
router.get('/activities', authMiddleware, analyticsController.getActivityTrends);
router.get('/yield-by-crop', authMiddleware, analyticsController.getYieldByCrop);

module.exports = router;