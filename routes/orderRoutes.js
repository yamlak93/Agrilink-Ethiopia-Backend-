const express = require("express");
const router = express.Router();
const multer = require("multer");
const {
  addOrder,
  getFarmerOrders,
  getTotalOrders,
  updateOrderStatus,
  cancelOrder,
  deleteOrder,
} = require("../controllers/orderController");

const storage = multer.memoryStorage();
const upload = multer({ storage }); 

const authMiddleware = require("../middlewares/auth");

// Routes
router.post("/orders", upload.none(), addOrder);
router.get("/orders", getFarmerOrders);
router.get("/orders/total", getTotalOrders);
router.put("/orders/:orderId/cancel",authMiddleware, cancelOrder);
router.delete("/orders/:orderId", deleteOrder);
router.patch("/orders/:orderId/status", updateOrderStatus);

module.exports = router;