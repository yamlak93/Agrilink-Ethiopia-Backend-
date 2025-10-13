const express = require("express");
const router = express.Router();
const { getAnalytics } = require("../controllers/analyticsController");

// GET /api/analytics - Fetch sales, product, and buyer analytics for the logged-in farmer
router.get("/analytics", getAnalytics);

module.exports = router;