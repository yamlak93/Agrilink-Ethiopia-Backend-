const express = require("express");
const router = express.Router();
const reviewController = require("../controllers/reviewController");

// Middleware to verify JWT token (assumed to be implemented)
const authenticateToken = require("../middlewares/auth"); // Adjust path as needed

// Route to get reviews by productId
router.get("/reviews", authenticateToken, reviewController.getReviewsByProductId);

module.exports = router;