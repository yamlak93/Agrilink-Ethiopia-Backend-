const express = require("express");
const router = express.Router();
const authMiddleware = require("../middlewares/auth"); // Adjust path if necessary
const {
  getFarmer,
  updateFarmer,
  updatePassword,
  deleteFarmer,
} = require("../controllers/settingsController"); // Adjusted path to settingsController

// GET /api/farmers/:farmerId - Fetch farmer profile
router.get("/farmers/:farmerId", authMiddleware, getFarmer);

// PUT /api/farmers/:farmerId - Update farmer profile
router.put("/farmers/:farmerId", authMiddleware, updateFarmer);

// PUT /api/farmers/:farmerId/password - Update password
router.put("/farmers/:farmerId/password", authMiddleware, updatePassword);

// DELETE /api/farmers/:farmerId - Delete farmer account
router.delete("/farmers/:farmerId", authMiddleware, deleteFarmer);

module.exports = router;