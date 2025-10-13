const express = require("express");
const router = express.Router();
const { getNotifications } = require("../controllers/notificationController"); // Adjust path if necessary
const authMiddleware = require("../middlewares/auth"); // Adjust path if necessary

// GET /api/notifications - Fetch recent order notifications for the logged-in farmer
router.get("/notifications", authMiddleware, getNotifications);

module.exports = router;