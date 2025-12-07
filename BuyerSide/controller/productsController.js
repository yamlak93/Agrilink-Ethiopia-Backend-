// backend/controllers/productsController.js
const pool = require("../../config/db");
const jwt = require("jsonwebtoken");
const { v4: uuidv4 } = require("uuid");
exports.getAllProducts = async (req, res) => {
  try {
    // SAFELY extract token
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "No token provided" });
    }

    const token = authHeader.split(" ")[1];
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ message: "Invalid or expired token" });
    }

    if (decoded.role !== "Buyer") {
      return res.status(403).json({ message: "Access denied: Buyer only" });
    }

    const { category, search, minPrice, maxPrice, sortBy } = req.query;
    
    let query = `
      SELECT p.productId, f.farmerName, f.farmersId, p.productName, p.category, p.description, 
             p.price, p.quantity, fl.farmLocation, p.status, p.createdAt, p.image, p.unit
      FROM Products p
      LEFT JOIN farmerlocations fl ON p.locationId = fl.farmerLocationId
      LEFT JOIN farmers f ON p.farmerId = f.farmersId
      WHERE p.status = 'available' AND p.quantity > 0
    `;
    
    const params = [];
    
    if (category) {
      query += ' AND p.category = ?';
      params.push(category);
    }
    
    if (search) {
      query += ' AND (p.productName LIKE ? OR p.description LIKE ? OR p.category LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    
    if (minPrice) {
      query += ' AND p.price >= ?';
      params.push(parseFloat(minPrice));
    }
    
    if (maxPrice) {
      query += ' AND p.price <= ?';
      params.push(parseFloat(maxPrice));
    }
    
    // Sorting
    if (sortBy === 'price_asc') query += ' ORDER BY p.price ASC';
    else if (sortBy === 'price_desc') query += ' ORDER BY p.price DESC';
    else query += ' ORDER BY p.createdAt DESC';

    const [rows] = await pool.query(query, params);

    const products = rows.map(p => ({
      productId: p.productId,
      farmerId: p.farmersId,
      farmerName: p.farmerName || "Unknown Farmer",
      productName: p.productName,
      category: p.category,
      description: p.description || "No description",
      price: p.price,
      priceInBirr: `${p.price.toFixed(2)} ETB`,
      quantity: p.quantity,
      unit: p.unit,
      location: p.farmLocation || "Unknown",
      status: p.status,
      createdAt: p.createdAt,
      imageUrl: p.image ? `data:image/jpeg;base64,${p.image.toString('base64')}` : null
    }));

    res.status(200).json({ products });

  } catch (err) {
    console.error("getAllProducts error:", err);
    res.status(500).json({ 
      message: "Server error", 
      error: process.env.NODE_ENV === 'development' ? err.message : undefined 
    });
  }
};
exports.getProductById = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "No token provided" });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== "Buyer") {
      return res.status(403).json({ message: "Access denied" });
    }

    const { productId } = req.params;

    const [rows] = await pool.query(
      `SELECT 
         p.productId, p.productName, p.category, p.description, p.price, p.quantity, p.unit,
         p.image, fl.farmLocation AS location, f.farmerName, f.farmersId AS farmerId
       FROM Products p
       LEFT JOIN farmerlocations fl ON p.locationId = fl.farmerLocationId
       LEFT JOIN farmers f ON p.farmerId = f.farmersId
       WHERE p.productId = ? AND p.status = 'available' AND p.quantity > 0`,
      [productId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Product not found" });
    }

    const product = rows[0];
    res.json({
      productId: product.productId,
      productName: product.productName,
      category: product.category,
      description: product.description,
      price: product.price,
      quantity: product.quantity,
      unit: product.unit,
      location: product.location,
      farmerName: product.farmerName,
      farmerId: product.farmerId,
      image: product.image ? Buffer.from(product.image).toString("base64") : null,
    });
  } catch (err) {
    console.error("getProductById error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Server error" });
  }
};
exports.addReview = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({ message: "No token" });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== "Buyer") {
      return res.status(403).json({ message: "Access denied" });
    }

    const { productId, stars, reviewText } = req.body;
    const userId = decoded.id;
    const reviewId = uuidv4();

    if (!productId || !stars || !reviewText?.trim()) {
      return res.status(400).json({ message: "Missing fields" });
    }

    await pool.query(
      `INSERT INTO userreviews (reviewId, userId, productId, stars, reviewText)
       VALUES (?, ?, ?, ?, ?)`,
      [reviewId, userId, productId, stars, reviewText.trim()]
    );

    res.status(201).json({ message: "Review added" });
  } catch (err) {
    console.error("addReview error:", err);
    res.status(500).json({ message: "Server error" });
  }
};

// === GET REVIEWS FOR PRODUCT ===
// backend/controllers/productsController.js
exports.getReviews = async (req, res) => {
  try {
    const { productId } = req.params;

    const [rows] = await pool.query(
      `SELECT 
         r.reviewId, r.stars, r.reviewText, r.createdAt, r.userId,
         b.buyerName
       FROM userreviews r
       LEFT JOIN buyers b ON r.userId = b.buyerId
       WHERE r.productId = ?
       ORDER BY r.createdAt DESC`,
      [productId]
    );

    res.json({ reviews: rows }); // userId included
  } catch (err) {
    console.error("getReviews error:", err);
    res.status(500).json({ message: "Server error" });
  }
};

exports.deleteReview = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({ message: "No token" });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== "Buyer") {
      return res.status(403).json({ message: "Access denied" });
    }

    const { reviewId } = req.params;
    const userId = decoded.id;

    // Check if review exists and belongs to user
    const [rows] = await pool.query(
      `SELECT reviewId FROM userreviews WHERE reviewId = ? AND userId = ?`,
      [reviewId, userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Review not found or not yours" });
    }

    await pool.query(`DELETE FROM userreviews WHERE reviewId = ?`, [reviewId]);

    res.json({ message: "Review deleted" });
  } catch (err) {
    console.error("deleteReview error:", err);
    res.status(500).json({ message: "Server error" });
  }
};