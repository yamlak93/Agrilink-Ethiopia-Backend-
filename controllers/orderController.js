const pool = require("../config/db");
const jwt = require("jsonwebtoken");

/**
 * @desc    Add a new order with multiple products
 * @route   POST /api/orders
 * @access  Private (Farmer)
 */
exports.addOrder = async (req, res) => {
  const { productId, quantity, buyerId } = req.body;

  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;

    const orderId = `ORD${Date.now()}`;
    const parsedQuantity = parseInt(quantity);

    // Input validation
    if (isNaN(parsedQuantity) || parsedQuantity <= 0) {
      return res.status(400).json({ message: "Invalid quantity." });
    }
    if (!productId || !buyerId) {
      return res.status(400).json({ message: "Product ID and buyer ID are required." });
    }

    const status = req.body.status || "pending";

    // Use async/await with pool.getConnection for better control
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Insert into orders table
      await conn.execute(
        `INSERT INTO orders (orderId, farmerId, buyerId, status) VALUES (?, ?, ?, ?)`,
        [orderId, farmerId, buyerId, status]
      );

      // Insert into orderdetails table
      await conn.execute(
        `INSERT INTO orderdetails (orderId, productId, quantity) VALUES (?, ?, ?)`,
        [orderId, productId, parsedQuantity]
      );

      await conn.commit();
      res.status(201).json({ message: `Order '${orderId}' added successfully!`, orderId });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error("Add order error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to add order. Please try again.", error: err.message });
  }
};

/**
 * @desc    Get all orders for a specific farmer
 * @route   GET /api/orders/farmer
 * @access  Private (Farmer)
 */
exports.getFarmerOrders = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;

    const [orders] = await pool.execute(
      `SELECT
        o.orderId,
        LOWER(o.status) as status,
        DATE_FORMAT(o.orderDate, '%Y-%m-%d') as date,
        DATE_FORMAT(o.updatedAt, '%Y-%m-%d') as updatedAt,
        b.buyerName,
        b.phoneNumber as buyerPhone,
        f.farmerName,
        f.phoneNumber as farmerPhone,
        od.productId,
        od.quantity,
        p.productName,
        p.price,
        d.deliveryDate as deliveryDateRaw
      FROM orders o
      LEFT JOIN orderdetails od ON o.orderId = od.orderId
      LEFT JOIN products p ON od.productId = p.productId
      LEFT JOIN buyers b ON o.buyerId = b.buyerId
      LEFT JOIN farmers f ON o.farmerId = f.farmersId
      LEFT JOIN delivery d ON o.orderId = d.orderId AND d.farmerId = o.farmerId
      WHERE o.farmerId = ?`,
      [farmerId]
    );

    const groupedOrders = orders.reduce((acc, row) => {
      // Find the existing order in the accumulator or create a new one
      const order = acc.find((o) => o.orderId === row.orderId);

      if (!order) {
        acc.push({
          orderId: row.orderId,
          status: row.status,
          date: row.date,
          updatedAt: row.updatedAt,
          buyerName: row.buyerName,
          buyerPhone: row.buyerPhone,
          farmerName: row.farmerName,
          farmerPhone: row.farmerPhone,
          products: [],
          total: 0,
        });
      }

      // Add the product details and calculate the total
      const currentOrder = acc.find((o) => o.orderId === row.orderId);
      if (row.productId && currentOrder) {
        const productTotal = row.quantity * row.price || 0;
        currentOrder.products.push({
          productId: row.productId,
          productName: row.productName,
          quantity: row.quantity,
          price: row.price,
          total: productTotal,
        });
        currentOrder.total += productTotal;
      }

      // Add delivery date if it exists
      if (row.deliveryDateRaw && currentOrder) {
        currentOrder.deliveryDate = new Date(row.deliveryDateRaw)
          .toISOString()
          .split("T")[0];
      }

      return acc;
    }, []);

    res.status(200).json(groupedOrders);
  } catch (err) {
    console.error("Get orders error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch orders.", error: err.message });
  }
};

/**
 * @desc    Get the total number of orders for a farmer
 * @route   GET /api/orders/total
 * @access  Private (Farmer)
 */
exports.getTotalOrders = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;

    const [result] = await pool.execute(
      "SELECT COUNT(*) as totalOrders FROM orders WHERE farmerId = ?",
      [farmerId]
    );

    res.status(200).json({ totalOrders: result[0].totalOrders });
  } catch (err) {
    console.error("Get total orders error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch total orders.", error: err.message });
  }
};


/**
 * @desc    Update the status of an order
 * @route   PUT /api/orders/:orderId/status
 * @access  Private (Farmer)
 */
exports.updateOrderStatus = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      await conn.rollback();
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;
    const { orderId } = req.params;
    const { status } = req.body;

    const allowedStatuses = ["pending", "processing", "in transit", "delivered", "cancelled"];
    if (!status || !allowedStatuses.includes(status.toLowerCase())) {
      await conn.rollback();
      return res.status(400).json({ message: "Invalid status provided." });
    }

    // Update the orders table
    const [ordersUpdateResult] = await conn.execute(
      `UPDATE orders SET status = ?, updatedAt = NOW() WHERE orderId = ? AND farmerId = ?`,
      [status.toLowerCase(), orderId, farmerId]
    );

    if (ordersUpdateResult.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ message: "Order not found or unauthorized to update." });
    }

    // Check if the order exists in the delivery table before updating
    const [deliveryCheck] = await conn.execute(
      `SELECT COUNT(*) as count FROM delivery WHERE orderId = ?`,
      [orderId]
    );

    if (deliveryCheck[0].count > 0) {
      // If a delivery record exists, update its status
      await conn.execute(
        `UPDATE delivery SET status = ? WHERE orderId = ?`,
        [status.toLowerCase(), orderId]
      );
    }
    
    await conn.commit();
    res.status(200).json({ message: `Order status updated to '${status}' successfully!` });
  } catch (err) {
    await conn.rollback();
    console.error("Update order status error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to update order status.", error: err.message });
  } finally {
    conn.release();
  }
};


/**
 * @desc    Cancel an order
 * @route   PUT /api/orders/:orderId/cancel
 * @access  Private (Farmer)
 */
exports.cancelOrder = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      await conn.rollback();
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;
    const orderId = req.params.orderId;

    // Update the orders table
    const [ordersResult] = await conn.execute(
      "UPDATE orders SET status = 'cancelled' WHERE orderId = ? AND farmerId = ? AND status IN ('pending', 'processing')",
      [orderId, farmerId]
    );

    if (ordersResult.affectedRows === 0) {
      await conn.rollback();
      return res.status(400).json({ message: "Order not found, unauthorized, or not eligible for cancellation." });
    }

    // Update the delivery table
    const [deliveryResult] = await conn.execute(
      "UPDATE delivery SET status = 'cancelled' WHERE orderId = ?",
      [orderId]
    );

    await conn.commit();
    res.status(200).json({ message: "Order and corresponding delivery cancelled successfully!" });
  } catch (err) {
    await conn.rollback();
    console.error("Cancel order error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to cancel order.", error: err.message });
  } finally {
    conn.release();
  }
};

/**
 * @desc    Delete an order
 * @route   DELETE /api/orders/:orderId
 * @access  Private (Farmer)
 */
exports.deleteOrder = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;
    const orderId = req.params.orderId;

    // Use async/await with pool.getConnection for better control
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Delete from orderdetails first (to satisfy foreign key constraints)
      await conn.execute("DELETE FROM orderdetails WHERE orderId = ?", [orderId]);

      // Delete from orders table
      const [result] = await conn.execute(
        "DELETE FROM orders WHERE orderId = ? AND farmerId = ?",
        [orderId, farmerId]
      );

      if (result.affectedRows === 0) {
        await conn.rollback();
        return res.status(404).json({ message: "Order not found or unauthorized." });
      }

      await conn.commit();
      res.status(200).json({ message: "Order deleted successfully!" });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error("Delete order error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to delete order.", error: err.message });
  }
};
