const db = require("../config/db"); // Assume db.js exports a MySQL connection pool

// Fetch reviews for a specific product
exports.getReviewsByProductId = async (req, res) => {
  try {
    const { productId } = req.query;
    if (!productId) {
      return res.status(400).json({ message: "productId is required" });
    }

    // Updated Query: Use a JOIN to get the buyer's name
    const [reviews] = await db.query(
      `SELECT ur.reviewId, ur.userId, b.buyerName, ur.productId, ur.stars, ur.reviewText, ur.createdAt
       FROM userreviews ur
       JOIN buyers b ON ur.userId = b.buyerId
       WHERE ur.productId = ?`,
      [productId]
    );

    if (reviews.length === 0) {
      return res.status(200).json([]);
    }

    res.status(200).json(reviews);
  } catch (error) {
    console.error("Error fetching reviews:", error);
    res.status(500).json({ message: "Server error while fetching reviews" });
  }
};