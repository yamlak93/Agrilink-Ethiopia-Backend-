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

// Routes
router.post("/orders", upload.none(), addOrder);
router.get("/orders", getFarmerOrders);
router.get("/orders/total", getTotalOrders);
router.patch("/orders/:orderId/cancel", cancelOrder); // Note: Changed from PATCH to align with intent (though originally PATCH)
router.delete("/orders/:orderId", deleteOrder);
router.patch("/orders/:orderId/status", updateOrderStatus);

module.exports = router;