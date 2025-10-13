const express = require('express');
const router = express.Router();
const productsController = require('../controllers/productsController');
const authMiddleware = require('../middleware/auth'); // Adjust path to your auth middleware

// Protected routes for admin
router.get('/total', authMiddleware, productsController.getTotalProducts);
router.get("/all", authMiddleware, productsController.getAllProducts);
router.put("/:productId", authMiddleware, productsController.updateProduct);
router.delete("/:productId", authMiddleware, productsController.deleteProduct);

module.exports = router;