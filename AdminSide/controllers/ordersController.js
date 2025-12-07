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

// backend/controllers/orderController.js
exports.getAllOrders = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "No token" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') return res.status(403).json({ message: "Access denied" });

    const [orders] = await pool.query(`
      SELECT 
        o.orderId,
        o.status,
        o.orderDate,
        o.updatedAt,
        b.buyerName,
        f.farmerName,
        t.status AS transactionStatus,
        GROUP_CONCAT(
          CONCAT(p.productName, ' (', od.quantity, ' ', p.unit, ')')
          SEPARATOR ' | '
        ) AS products,
        SUM(od.quantity * p.price) AS totalPrice
      FROM orders o
      LEFT JOIN orderdetails od ON o.orderId = od.orderId
      LEFT JOIN products p ON od.productId = p.productId
      LEFT JOIN farmers f ON o.farmerId = f.farmersId
      LEFT JOIN buyers b ON o.buyerId = b.buyerId
      LEFT JOIN transactions t ON o.orderId = t.orderId
      GROUP BY o.orderId, o.status, o.orderDate, o.updatedAt, b.buyerName, f.farmerName, t.status
      ORDER BY o.orderDate DESC
    `);

    const formatted = orders.map(order => ({
      id: order.orderId,
      products: order.products || "No items",
      totalPrice: parseFloat(order.totalPrice || 0),
      buyerName: order.buyerName || "Unknown",
      farmerName: order.farmerName || "Unknown",
      status: order.status || "pending",
      transactionStatus: order.transactionStatus || "pending",
      orderDate: order.orderDate ? new Date(order.orderDate).toISOString().split("T")[0] : "",
      updatedAt: order.updatedAt ? new Date(order.updatedAt).toISOString().split("T")[0] : null,
    }));

    res.json({ orders: formatted });
  } catch (err) {
    console.error("Get all orders error:", err);
    res.status(500).json({ message: "Server error" });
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

    const validStatuses = ['pending', 'processing', 'in transit', 'delivered', 'cancelled', 'accepted', 'rejected'];
    if (status && !validStatuses.includes(status.toLowerCase())) {
      return res.status(400).json({ message: "Invalid status value" });
    }

    const updates = [];
    const values = [];

    if (status) {
      updates.push("o.status = ?");
      values.push(status.toLowerCase());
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

    // Start a transaction to ensure atomic updates
    await pool.query('START TRANSACTION');

    try {
      // Update orders and orderdetails tables
      values.push(orderId);
      const [orderResult] = await pool.query(
        `UPDATE orders o
         LEFT JOIN orderdetails od ON o.orderId = od.orderId
         SET ${updates.join(", ")}, o.updatedAt = CURRENT_TIMESTAMP
         WHERE o.orderId = ?`,
        values
      );

      if (orderResult.affectedRows === 0) {
        await pool.query('ROLLBACK');
        console.warn(`Order not found for orderId ${orderId}, rolling back transaction`);
        return res.status(404).json({ message: "Order not found" });
      }

      // Log order update success
      console.log(`Updated order for orderId ${orderId}${status ? ` to status ${status.toLowerCase()}` : ''}`);

      // If status is provided, update the delivery table status
      if (status) {
        const normalizedStatus = status.toLowerCase();
        console.log(`Processing delivery update for orderId ${orderId} with order status ${normalizedStatus}`);

        // Determine the corresponding delivery status
        let deliveryStatus;
        if (normalizedStatus === 'processing') {
          deliveryStatus = 'accepted';
        } else if (normalizedStatus === 'cancelled') {
          deliveryStatus = 'rejected';
        } else {
          deliveryStatus = normalizedStatus; // Direct mapping for 'pending', 'in transit', 'delivered'
        }

        console.log(`Determined deliveryStatus for order status ${normalizedStatus}: ${deliveryStatus}`);

        // Check if a delivery record exists
        const [deliveryExists] = await pool.query(
          `SELECT COUNT(*) as count, status as currentStatus FROM delivery WHERE orderId = ?`,
          [orderId]
        );

        if (deliveryExists[0].count === 0) {
          console.log(`No delivery record found for orderId ${orderId}, skipping delivery update`);
        } else {
          console.log(`Delivery exists for orderId ${orderId}, current status: ${deliveryExists[0].currentStatus}`);

          // Update delivery table: only update deliveryDate for 'delivered'
          let deliveryQuery, deliveryParams;
          if (deliveryStatus === 'delivered') {
            deliveryQuery = `UPDATE delivery SET status = ?, deliveryDate = CURRENT_TIMESTAMP WHERE orderId = ?`;
            deliveryParams = [deliveryStatus, orderId];
          } else {
            deliveryQuery = `UPDATE delivery SET status = ? WHERE orderId = ?`;
            deliveryParams = [deliveryStatus, orderId];
          }

          const [deliveryResult] = await pool.query(deliveryQuery, deliveryParams);

          if (deliveryResult.affectedRows === 0) {
            await pool.query('ROLLBACK');
            console.error(`Failed to update delivery status for orderId ${orderId} to ${deliveryStatus}, rolling back transaction`);
            return res.status(500).json({ message: `Failed to update delivery status to ${deliveryStatus}` });
          }

          console.log(`Successfully updated delivery status for orderId ${orderId} to ${deliveryStatus}`);
        }
      }

      // Commit the transaction
      await pool.query('COMMIT');
      res.status(200).json({ message: `Order ${orderId} and related delivery updated successfully` });
    } catch (innerErr) {
      // Rollback on error
      await pool.query('ROLLBACK');
      console.error("Inner error during order update:", innerErr);
      throw innerErr;
    }
  } catch (err) {
    console.error("Update order error:", err.stack);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to update order.", error: err.stack });
  }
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