const pool = require('../../config/db');
const { v4: uuidv4 } = require('uuid'); 
// controller/orderController.js
// controller/orderController.js
exports.getAllOrders = async (req, res) => {
  const buyerId = req.user.id;
  try {
    const [rows] = await pool.execute(
      `SELECT 
         o.orderId,
         o.orderDate,
         o.status,           -- ← JUST SEND THIS
         o.updatedAt,
         p.productName,
         p.productId,
         od.quantity,
         p.unit,
         p.price,
         (od.quantity * p.price) AS total,
         f.farmerName,
         f.phoneNumber AS farmerPhone,
         d.deliveryAddress,
         d.deliveryDate
       FROM orders o
       JOIN orderdetails od ON o.orderId = od.orderId
       JOIN products p ON od.productId = p.productId
       LEFT JOIN farmers f ON o.farmerId = f.farmersId
       LEFT JOIN delivery d ON o.orderId = d.orderId
       WHERE o.buyerId = ?
       ORDER BY o.orderDate DESC`,
      [buyerId]
    );

    if (rows.length === 0) return res.json([]);

    const grouped = rows.reduce((acc, row) => {
      let order = acc.find(o => o.orderId === row.orderId);
      if (!order) {
        order = {
          id: row.orderId,
          orderId: row.orderId,
          orderDate: new Date(row.orderDate).toISOString().split('T')[0],
          status: row.status,  // ← FROM DB
          farmerName: row.farmerName || "Unknown",
          farmerPhone: row.farmerPhone,
          deliveryAddress: row.deliveryAddress || "Not set",
          deliveryDate: row.deliveryDate ? new Date(row.deliveryDate).toISOString().split('T')[0] : null,
          products: [],
          totalAmount: 0
        };
        acc.push(order);
      }

      order.products.push({
        productId: row.productId,
        productName: row.productName,
        quantity: row.quantity,
        unit: row.unit,
        price: row.price,
        total: row.total
      });
      order.totalAmount += row.total;

      return acc;
    }, []);

    res.json(grouped);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch orders" });
  }
};

// controller/orderController.js



// === CANCEL ORDER ===
// controller/orderController.js

// controller/orderController.js

exports.cancelOrder = async (req, res) => {
  const { orderId } = req.params;
  const { reason } = req.body;
  const buyerId = req.user.id;

  if (!reason?.trim()) {
    return res.status(400).json({ message: "Cancellation reason is required" });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    // === 1. Validate order & get status ===
    const [orderRows] = await connection.execute(
      `SELECT status FROM orders WHERE orderId = ? AND buyerId = ?`,
      [orderId, buyerId]
    );

    if (orderRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Order not found or unauthorized" });
    }

    const status = orderRows[0].status.toLowerCase();
    if (!['pending', 'processing'].includes(status)) {
      await connection.rollback();
      return res.status(400).json({ message: "Cannot cancel. Order is already shipped or delivered." });
    }

    // === 2. Get order items + calculate base amount ===
    const [details] = await connection.execute(
      `SELECT od.productId, od.quantity, p.price
       FROM orderdetails od
       JOIN products p ON od.productId = p.productId
       WHERE od.orderId = ?`,
      [orderId]
    );

    if (details.length === 0) {
      await connection.rollback();
      return res.status(400).json({ message: "No items found in order" });
    }

    let baseAmount = 0;
    const quantityUpdates = [];

    details.forEach(item => {
      const itemTotal = item.quantity * item.price;
      baseAmount += itemTotal;
      quantityUpdates.push({
        productId: item.productId,
        quantity: item.quantity
      });
    });

    // === 3. Calculate refund ===
    const tax = baseAmount * 0.15;
    const deliveryFee = baseAmount * 0.10;

    let refundAmount = baseAmount + tax;
    if (status === 'pending') {
      refundAmount += deliveryFee;
    }

    // === 4. Return quantities to products ===
    for (const { productId, quantity } of quantityUpdates) {
      await connection.execute(
        `UPDATE products SET quantity = quantity + ? WHERE productId = ?`,
        [quantity, productId]
      );
    }

    // === 5. Update order status ===
    await connection.execute(
      `UPDATE orders SET status = 'cancelled', updatedAt = NOW() WHERE orderId = ?`,
      [orderId]
    );

    // Update delivery status if exists
    await connection.execute(
      `UPDATE delivery SET status = 'rejected' WHERE orderId = ?`,
      [orderId]
    );

    // === 6. Insert refund transaction ===
    const transactionId = `TXN-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    await connection.execute(
      `INSERT INTO transactions 
       (transactionId, type, orderId, method, status, amount, reason, createdAt)
       VALUES (?, 'refund', ?, 'chapa', 'pending', ?, ?, NOW())`,
      [transactionId, orderId, refundAmount, reason]
    );

    await connection.commit();

    res.json({
      message: "Order cancelled. Refund initiated and stock restored.",
      orderId,
      transactionId,
      refundAmount: refundAmount.toFixed(2),
      restoredItems: quantityUpdates.map(u => `${u.quantity} of ${u.productId}`),
      status: "cancelled"
    });
  } catch (err) {
    if (connection) await connection.rollback();
    console.error("Cancel order error:", err);
    res.status(500).json({ message: "Failed to cancel order" });
  } finally {
    if (connection) connection.release();
  }
};