// backend/BuyerSide/routes/buyerRoutes.js
const express = require("express");
const router = express.Router();
const authMiddleware = require("../../middlewares/auth");
const {
  getBuyerStats,
  getRecentOrders,
  getRecommendedProducts,
} = require("../controller/buyerController");

router.get("/stats", authMiddleware, getBuyerStats);
router.get("/orders/recent", authMiddleware, getRecentOrders);
router.get("/products/recommended", authMiddleware, getRecommendedProducts);

module.exports = router;