// routes/settingsRoutes.js
const express = require('express');
const router = express.Router();
const settingsController = require('../controllers/settingsController');
const authMiddleware = require('../middlewares/auth');

router.get('/farmers/:id', authMiddleware, settingsController.getFarmerProfile);
router.put('/farmers/:id', authMiddleware, settingsController.updateFarmerProfile);
router.put('/farmers/:id/password', authMiddleware, settingsController.changePassword);

router.get('/farmers/:id/bank', authMiddleware, settingsController.getBankDetails);
router.post('/farmers/:id/bank', authMiddleware, settingsController.addBankDetail);
router.put('/farmers/:id/bank/:bankId', authMiddleware, settingsController.updateBankDetail);

router.delete('/farmers/:id', authMiddleware, settingsController.deleteFarmer);

module.exports = router;