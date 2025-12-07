// src/routes/NotificationRoutes.js
const express = require("express");
const router = express.Router();
const NotificationController = require("../controllers/notificationController");
const authMiddleware = require("../middleware/auth");

// Get all notifications (fetches and inserts if needed)
router.get("/all", authMiddleware, NotificationController.getAllAdminNotifications);

// Mark specific notification as read
router.patch("/:id/read", authMiddleware, NotificationController.markAsRead);

module.exports = router;