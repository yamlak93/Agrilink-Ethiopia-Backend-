const express = require("express");
const router = express.Router();
const multer = require("multer");
const {
  addProduct,
  getFarmerLocations,
  getFarmerProducts,
  updateProduct,
  deleteProduct, // Add this import
} = require("../controllers/productController");

const storage = multer.memoryStorage();
const upload = multer({ storage });

router.post("/products", upload.single("productImage"), addProduct);
router.get("/locations", getFarmerLocations);
router.get("/products", getFarmerProducts);
router.put("/products/:productId", upload.single("imageFile"), updateProduct); // Existing update route
router.delete("/products/:productId", deleteProduct); // Add this line for delete

module.exports = router;