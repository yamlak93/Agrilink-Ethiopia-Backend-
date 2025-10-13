const pool = require("../config/db");

exports.getNotifications = async (req, res) => {
  try {
    const farmerId = req.user.id; // Assuming auth middleware sets req.user.id

    // Fetch all orders within the last 24 hours
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
    const [orders] = await pool.execute(
      `SELECT orderId, buyerId, orderDate, status 
       FROM orders 
       WHERE farmerId = ? 
       AND orderDate >= ? 
       ORDER BY orderDate DESC`,
      [farmerId, twentyFourHoursAgo]
    );

    // Fetch all tips within the last 24 hours
    const [tips] = await pool.execute(
      `SELECT tipId, title, content, postedAt 
       FROM tips 
       WHERE postedAt >= ? 
       ORDER BY postedAt DESC`,
      [twentyFourHoursAgo]
    );

    // Fetch all market trends within the last 24 hours
    const [marketTrends] = await pool.execute(
      `SELECT marketStatusId, productName, price, unit, date 
       FROM marketstatus 
       WHERE date >= ? 
       ORDER BY date DESC`,
      [twentyFourHoursAgo]
    );

    // Fetch products with quantity = 0 for the farmer
    const [products] = await pool.execute(
      `SELECT productId, productName, quantity, createdAt 
       FROM products 
       WHERE farmerId = ? 
       AND quantity = 0 
       ORDER BY createdAt DESC`,
      [farmerId]
    );

    // Format as notifications
    const notifications = [
      ...orders.map((order) => ({
        id: order.orderId,
        type: "order",
        title: "New order received!",
        message: `A buyer (ID: ${order.buyerId}) has placed an order (ID: ${order.orderId}). Status: ${order.status}.`,
        timestamp: order.orderDate.toISOString(),
        isRead: false,
      })),
      ...tips.map((tip) => ({
        id: tip.tipId,
        type: "tip",
        title: `New Tip: ${tip.title}`,
        message: tip.content || "Check out the latest farming tip!",
        timestamp: tip.postedAt.toISOString(),
        isRead: false,
      })),
      ...marketTrends.map((trend) => ({
        id: trend.marketStatusId,
        type: "marketTrend",
        title: `Market Update: ${trend.productName}`,
        message: `New price for ${trend.productName}: ${trend.price} ${trend.unit} as of ${trend.date}.`,
        timestamp: new Date(trend.date).toISOString(),
        isRead: false,
      })),
      ...products.map((product) => ({
        id: product.productId,
        type: "product",
        title: `Low Stock Alert: ${product.productName}`,
        message: `Your product '${product.productName}' (ID: ${product.productId}) has a quantity of 0.`,
        timestamp: product.createdAt.toISOString(),
        isRead: false,
      })),
    ];

    res.status(200).json(notifications);
  } catch (err) {
    console.error("Error fetching notifications:", err);
    res.status(500).json({ message: "Failed to fetch notifications", error: err.message });
  }
};