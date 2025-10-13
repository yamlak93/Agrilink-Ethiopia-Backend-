const pool = require('../../config/db');
const jwt = require('jsonwebtoken');

exports.getTotalOrders = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [counts] = await pool.query(`
      SELECT
        COUNT(*) as totalOrders,
        COUNT(CASE WHEN YEAR(orderDate) = YEAR(CURDATE() - INTERVAL 1 MONTH) AND MONTH(orderDate) = MONTH(CURDATE() - INTERVAL 1 MONTH) THEN 1 END) as lastMonthOrders,
        COUNT(CASE WHEN YEAR(orderDate) = YEAR(CURDATE()) AND MONTH(orderDate) = MONTH(CURDATE()) THEN 1 END) as currentMonthOrders
      FROM orders;
    `);

    const { totalOrders, lastMonthOrders, currentMonthOrders } = counts[0];

    let percentageChange = 0;
    if (lastMonthOrders > 0) {
      percentageChange = ((currentMonthOrders - lastMonthOrders) / lastMonthOrders) * 100;
    } else if (currentMonthOrders > 0) {
      percentageChange = 100;
    }

    res.status(200).json({
      totalOrders,
      percentageChange: parseFloat(percentageChange.toFixed(2))
    });
  } catch (err) {
    console.error("Get total orders error:", err.stack);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch total orders.", error: err.stack });
  }
};

exports.getAllOrders = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [orders] = await pool.query(`
      SELECT 
        o.orderId,
        od.quantity,
        o.status,
        o.orderDate,
        o.updatedAt, -- Added updatedAt
        p.productName,
        (od.quantity * p.price) AS totalPrice,
        f.farmerName,
        b.buyerName
      FROM orders o
      LEFT JOIN orderdetails od ON o.orderId = od.orderId
      LEFT JOIN products p ON od.productId = p.productId
      LEFT JOIN farmers f ON o.farmerId = f.farmersId
      LEFT JOIN buyers b ON o.buyerId = b.buyerId
      WHERE o.orderId IS NOT NULL;
    `);

    const fetchedOrders = orders.map((order) => ({
      id: order.orderId,
      productName: order.productName || "Unknown Product",
      quantity: order.quantity || 0,
      totalPrice: order.totalPrice || 0,
      buyerName: order.buyerName || "Unknown Buyer",
      farmerName: order.farmerName || "Unknown Farmer",
      status: order.status || "pending",
      orderDate: order.orderDate ? new Date(order.orderDate).toISOString().split("T")[0] : new Date().toISOString().split("T")[0],
      updatedAt: order.updatedAt ? new Date(order.updatedAt).toISOString().split("T")[0] : null, // Format updatedAt
    }));

    res.status(200).json({ orders: fetchedOrders });
  } catch (err) {
    console.error("Get all orders error:", err.stack);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch orders.", error: err.stack });
  }
};

exports.updateOrder = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { productName, quantity, totalPrice, buyerName, farmerName, status } = req.body;
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const validStatuses = ['pending', 'processing', 'in transit', 'delivered', 'cancelled'];
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ message: "Invalid status value" });
    }

    const updates = [];
    const values = [];

    if (status) {
      updates.push("o.status = ?");
      values.push(status);
    }
    if (quantity) {
      updates.push("od.quantity = ?");
      values.push(quantity);
    }
    if (productName) {
      updates.push("od.productId = (SELECT productId FROM products WHERE productName = ? LIMIT 1)");
      values.push(productName);
    }
    if (buyerName) {
      updates.push("o.buyerId = (SELECT buyerId FROM buyers WHERE buyerName = ? LIMIT 1)");
      values.push(buyerName);
    }
    if (farmerName) {
      updates.push("o.farmerId = (SELECT farmersId FROM farmers WHERE farmerName = ? LIMIT 1)");
      values.push(farmerName);
    }

    if (updates.length === 0) {
      return res.status(400).json({ message: "No updates provided" });
    }

    values.push(orderId);
    const [result] = await pool.query(
      `UPDATE orders o
       LEFT JOIN orderdetails od ON o.orderId = od.orderId
       SET ${updates.join(", ")}, o.updatedAt = CURRENT_TIMESTAMP
       WHERE o.orderId = ?`,
      values
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Order not found" });
    }

    res.status(200).json({ message: "Order updated successfully" });
  } catch (err) {
    console.error("Update order error:", err.stack);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to update order.", error: err.stack });
  };
};

exports.deleteOrder = async (req, res) => {
  try {
    const { orderId } = req.params;
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [result] = await pool.query(
      `DELETE FROM orders WHERE orderId = ?`,
      [orderId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Order not found" });
    }

    await pool.query(`DELETE FROM orderdetails WHERE orderId = ?`, [orderId]);

    res.status(200).json({ message: "Order deleted successfully" });
  } catch (err) {
    console.error("Delete order error:", err.stack);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to delete order.", error: err.stack });
  }
};