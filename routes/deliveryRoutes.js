const express = require("express");
const router = express.Router();
const {
  getPendingDeliveries,
  // Add other delivery methods (e.g., addDelivery, updateDelivery) as needed
} = require("../controllers/deliveryController");

router.get("/deliveries/pending", getPendingDeliveries);

module.exports = router;