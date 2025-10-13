const pool = require("../config/db");
const jwt = require("jsonwebtoken");

// deliveryController.js
exports.getPendingDeliveries = async (req, res) => {
  try {
    const token = req.headers.authorization.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id; // Adjust to match your token field (e.g., 'farmerId')

    if (!farmerId) {
      return res.status(400).json({ message: "farmerId is required." });
    }

    const [result] = await pool.execute(
      "SELECT COUNT(*) as pendingDeliveries FROM Delivery WHERE farmerId = ? AND status = 'pending'",
      [farmerId]
    );

    res.status(200).json({ pendingDeliveries: result[0].pendingDeliveries });
  } catch (err) {
    console.error(err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token." });
    }
    res
      .status(500)
      .json({ message: "Failed to fetch pending deliveries.", error: err.message });
  }
};