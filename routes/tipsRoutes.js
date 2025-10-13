const express = require("express");
const router = express.Router();
const { getFarmingTips, getAlerts, getMarketStatus, getResources } = require("../controllers/tipsController");

// GET /api/tips/farming-tips - Fetch farming tips
router.get("/farming-tips", getFarmingTips);

// GET /api/tips/alerts - Fetch alerts
router.get("/alerts", getAlerts);

// GET /api/tips/market-status - Fetch market status
router.get("/market-status", getMarketStatus);

// GET /api/tips/resources - Fetch resources
router.get("/resources", getResources);

module.exports = router;