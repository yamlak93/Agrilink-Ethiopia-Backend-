const express = require('express');
const router = express.Router();
const usersController = require('../controllers/usersController');
const authMiddleware = require('../middleware/auth'); // Adjust path to your auth middleware

// Protected routes for admin
router.get('/total-farmers', authMiddleware, usersController.getTotalFarmers);
router.get('/total-buyers', authMiddleware, usersController.getTotalBuyers);
router.get('/all-farmers', authMiddleware, usersController.getAllFarmers); // New route
router.get('/all-buyers', authMiddleware, usersController.getAllBuyers);  // New route
router.put('/:id', authMiddleware, usersController.updateUser);
router.delete('/:id', authMiddleware, usersController.deleteUser);

module.exports = router;