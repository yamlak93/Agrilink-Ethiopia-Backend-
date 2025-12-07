// backend/controllers/buyerController.js
const pool = require('../../config/db');

exports.getBuyerStats = async (req, res) => {
  const buyerId = req.user.id; // From authMiddleware
  console.log("GET /api/buyer/stats → buyerId:", buyerId);

  try {
    // 1. Total Orders
    const [totalOrders] = await pool.execute(
      `SELECT COUNT(*) as count FROM orders WHERE buyerId = ?`,
      [buyerId]
    );

    // 2. Pending Deliveries (in_transit)
    const [pending] = await pool.execute(
      `SELECT COUNT(*) as count 
       FROM delivery d 
       JOIN orders o ON d.orderId = o.orderId 
       WHERE o.buyerId = ? AND d.status = 'in transit'`,
      [buyerId]
    );

    // 3. Completed Deliveries (delivered)
    const [completed] = await pool.execute(
      `SELECT COUNT(*) as count 
       FROM delivery d 
       JOIN orders o ON d.orderId = o.orderId 
       WHERE o.buyerId = ? AND d.status = 'delivered'`,
      [buyerId]
    );

    const result = {
      totalOrders: totalOrders[0].count,
      pendingDeliveries: pending[0].count,
      completedDeliveries: completed[0].count,
    };

    console.log("Stats sent to frontend:", result);
    res.json(result);
  } catch (err) {
    console.error("DB Error in getBuyerStats:", err);
    res.status(500).json({ message: "Failed to fetch stats" });
  }
};

exports.getRecentOrders = async (req, res) => {
  const buyerId = req.user.id;
  try {
    const [orders] = await pool.execute(
      `SELECT 
         o.orderId,
         o.orderDate,
         o.status,
         p.productName,
         od.quantity,
         p.unit,
         p.price,
         (od.quantity * p.price) as total
       FROM orders o
       JOIN orderdetails od ON o.orderId = od.orderId
       JOIN products p ON od.productId = p.productId
       WHERE o.buyerId = ?
       ORDER BY o.orderDate DESC
       LIMIT 5`,
      [buyerId]
    );

    res.json(orders);
  } catch (err) {
    console.error("Error:", err);
    res.status(500).json({ message: "Failed to fetch orders" });
  }
};

// 5 MOST RECENT PRODUCTS
exports.getRecommendedProducts = async (req, res) => {
  try {
    const [products] = await pool.execute(
      `SELECT 
         p.productId,
         p.productName,
         p.price,
         p.unit,
         p.image,
         COALESCE(fl.farmLocation, 'Unknown') as location
       FROM products p
       LEFT JOIN FarmerLocations fl ON p.locationId = fl.farmerLocationId
       WHERE p.status = 'available'
       ORDER BY p.createdAt DESC
       LIMIT 5`
    );

    const withImage = products.map(p => ({
      ...p,
      imageUrl: p.image ? `data:image/jpeg;base64,${p.image.toString('base64')}` : null
    }));

    res.json(withImage);
  } catch (err) {
    console.error("Error:", err);
    res.status(500).json({ message: "Failed to fetch products" });
  }
};