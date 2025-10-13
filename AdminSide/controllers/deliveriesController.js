const pool = require('../../config/db');
const jwt = require('jsonwebtoken');

// Fetch all pending deliveries with full details
exports.getPendingDeliveries = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [deliveries] = await pool.query(`
      SELECT 
        d.deliveryId AS id,
        o.orderId AS orderId,
        LOWER(d.status) AS status,
        DATE_FORMAT(d.deliveryDate, '%Y-%m-%d') AS deliveryDate,
        d.deliveryAddress AS deliveryAddress,
        DATE_FORMAT(o.orderDate, '%Y-%m-%d') AS requestDate,
        p.productName AS productName,
        od.quantity AS quantity,
        p.unit AS unit,
        f.farmerName AS farmerName,
        b.buyerName AS buyerName,
        GROUP_CONCAT(DISTINCT fl.farmName SEPARATOR ', ') AS farmName,
        GROUP_CONCAT(DISTINCT fl.farmLocation SEPARATOR ', ') AS farmLocation
      FROM 
        delivery d
      LEFT JOIN 
        orders o ON d.orderId = o.orderId
      LEFT JOIN 
        orderdetails od ON o.orderId = od.orderId
      LEFT JOIN 
        products p ON od.productId = p.productId
      LEFT JOIN 
        farmers f ON o.farmerId = f.farmersId
      LEFT JOIN 
        buyers b ON o.buyerId = b.buyerId
      LEFT JOIN 
        farmerlocations fl ON p.locationId = fl.farmerLocationId
      WHERE 
        d.status = 'pending'
      GROUP BY 
        d.deliveryId, o.orderId, d.status, d.deliveryDate, d.deliveryAddress, o.orderDate, 
        p.productName, od.quantity, p.unit, f.farmerName, b.buyerName;
    `);

    res.status(200).json({ deliveries });
  } catch (err) {
    console.error("Get pending deliveries error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch pending deliveries.", error: err.message });
  }
};

// Fetch all deliveries with full details
exports.getAllDeliveries = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [deliveries] = await pool.query(`
      SELECT 
        d.deliveryId AS id,
        o.orderId AS orderId,
        LOWER(d.status) AS status,
        DATE_FORMAT(d.deliveryDate, '%Y-%m-%d') AS deliveryDate,
        d.deliveryAddress AS deliveryAddress,
        DATE_FORMAT(o.orderDate, '%Y-%m-%d') AS requestDate,
        p.productName AS productName,
        od.quantity AS quantity,
        p.unit AS unit,
        f.farmerName AS farmerName,
        b.buyerName AS buyerName,
        GROUP_CONCAT(DISTINCT fl.farmName SEPARATOR ', ') AS farmName,
        GROUP_CONCAT(DISTINCT fl.farmLocation SEPARATOR ', ') AS farmLocation
      FROM 
        delivery d
      LEFT JOIN 
        orders o ON d.orderId = o.orderId
      LEFT JOIN 
        orderdetails od ON o.orderId = od.orderId
      LEFT JOIN 
        products p ON od.productId = p.productId
      LEFT JOIN 
        farmers f ON o.farmerId = f.farmersId
      LEFT JOIN 
        buyers b ON o.buyerId = b.buyerId
      LEFT JOIN 
        farmerlocations fl ON p.locationId = fl.farmerLocationId
      GROUP BY 
        d.deliveryId, o.orderId, d.status, d.deliveryDate, d.deliveryAddress, o.orderDate, 
        p.productName, od.quantity, p.unit, f.farmerName, b.buyerName;
    `);

    res.status(200).json({ deliveries });
  } catch (err) {
    console.error("Get all deliveries error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch all deliveries.", error: err.message });
  }
};

// Update the status of a delivery
exports.updateDeliveryStatus = async (req, res) => {
  try {
    const { deliveryId } = req.params;
    const { status, deliveryDate, deliveryAddress } = req.body;

    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    if (!deliveryId || !status) {
      return res.status(400).json({ message: "Delivery ID and status are required." });
    }

    // Update the delivery table
    await pool.query(
      "UPDATE delivery SET status = ?, deliveryDate = ?, deliveryAddress = ? WHERE deliveryId = ?",
      [status.toLowerCase(), deliveryDate || null, deliveryAddress || null, deliveryId]
    );

    res.status(200).json({ message: `Delivery ${deliveryId} status updated to ${status}.` });
  } catch (err) {
    console.error("Update delivery status error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to update delivery status.", error: err.message });
  }
};