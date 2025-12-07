// routes/buyerRoutes.js
const express = require("express");
const router = express.Router();
const authMiddleware = require("../../middlewares/auth");
const { getAllOrders, cancelOrder } = require("../controller/orderController");

router.get("/orders", authMiddleware, getAllOrders);
router.put("/orders/:orderId/cancel", authMiddleware, cancelOrder); // NEW

module.exports = router;