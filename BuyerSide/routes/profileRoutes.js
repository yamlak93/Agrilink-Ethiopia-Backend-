// backend/BuyerSide/routes/buyerRoutes.js
const express = require("express");
const router = express.Router();
const authMiddleware = require("../../middlewares/auth");
const {
  getBuyerProfile,
  updateBuyerProfile,
  deleteBuyerAccount,
  changeBuyerPassword
} = require("../controller/profileController");

router.get("/profile", authMiddleware, getBuyerProfile);
router.put("/update-profile", authMiddleware, updateBuyerProfile);
router.delete("/delete-account", authMiddleware, deleteBuyerAccount);
router.put("/password", authMiddleware, changeBuyerPassword);

module.exports = router;