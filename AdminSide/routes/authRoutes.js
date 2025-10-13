const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/forgot-password', authController.forgotPassword);
router.post('/verify-reset-code', authController.verifyResetCode);
router.post('/reset-password', authController.resetPassword);
router.get('/profile', authController.getProfile); // New endpoint
router.put('/profile', authController.updateProfile); // New endpoint
router.put('/password', authController.updatePassword); // New endpoint
router.delete('/profile', authController.deleteAccount); // New endpoint

module.exports = router;