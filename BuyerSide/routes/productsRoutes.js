// backend/routes/buyerProductsRoutes.js
const express = require("express");
const router = express.Router();
const {
  getAllProducts,
  getProductById,
  addReview,
  getReviews,
  deleteReview,
} = require("../controller/productsController");

// GET /api/buyer/products
router.get("/products", getAllProducts);

// GET /api/buyer/products/:productId
router.get("/products/:productId", getProductById);

// POST /api/buyer/products/review
router.post("/products/review", addReview);

// GET /api/buyer/products/:productId/reviews
router.get("/products/:productId/reviews", getReviews);

// DELETE /api/buyer/products/review/:reviewId
router.delete("/products/review/:reviewId", deleteReview);


module.exports = router;