const pool = require("../config/db");
const jwt = require("jsonwebtoken");

exports.getAnalytics = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "No token" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;

    // Fetch monthly sales data
    const [sales] = await pool.execute(
      `SELECT DATE_FORMAT(o.orderDate, '%b') as month, SUM(od.quantity * p.price) as monthlySales 
       FROM orders o 
       JOIN orderdetails od ON o.orderId = od.orderId 
       JOIN products p ON od.productId = p.productId 
       WHERE o.farmerId = ? AND LOWER(o.status) IN ('delivered', 'completed') 
       GROUP BY DATE_FORMAT(o.orderDate, '%m-%Y')`,
      [farmerId]
    );

    const salesData = {
      labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      datasets: [
        {
          label: "Total Sales (ETB)",
          data: Array(12).fill(0),
          borderColor: "rgba(75,192,192,1)",
          backgroundColor: "rgba(75,192,192,0.2)",
          fill: true,
          tension: 0.4,
        },
      ],
    };
    sales.forEach((s) => {
      const monthIndex = new Date(`2025-${s.month}`).getMonth();
      salesData.datasets[0].data[monthIndex] = s.monthlySales || 0;
    });

    // Fetch overall sales metrics
    const [metrics] = await pool.execute(
      `SELECT 
        SUM(od.quantity * p.price) as totalRevenue,
        SUM(od.quantity) as productsSold,
        AVG(od.quantity * p.price) as averageOrderValue,
        (SELECT COUNT(DISTINCT buyerId) / COUNT(*) * 100 
         FROM orders 
         WHERE farmerId = ? AND LOWER(status) IN ('delivered', 'completed')) as repeatBuyersPercentage
       FROM orders o 
       JOIN orderdetails od ON o.orderId = od.orderId 
       JOIN products p ON od.productId = p.productId 
       WHERE o.farmerId = ? AND LOWER(o.status) IN ('delivered', 'completed')`,
      [farmerId, farmerId]
    );

    // Fetch product analytics
    const [products] = await pool.execute(
      `SELECT p.productName, SUM(od.quantity * p.price) as totalSales 
       FROM products p 
       JOIN orderdetails od ON p.productId = od.productId 
       JOIN orders o ON od.orderId = o.orderId 
       WHERE o.farmerId = ? AND LOWER(o.status) IN ('delivered', 'completed') 
       GROUP BY p.productId, p.productName 
       ORDER BY totalSales DESC 
       LIMIT 5`,
      [farmerId]
    );

    const productAnalytics = {
      labels: products.map((p) => p.productName).length ? products.map((p) => p.productName) : ["No Data"],
      data: products.map((p) => p.totalSales || 0).length ? products.map((p) => p.totalSales || 0) : [0],
    };

    // Fetch buyers analytics (top 5 addresses from delivery table)
    const [buyers] = await pool.execute(
      `SELECT d.deliveryAddress as buyerLocation, COUNT(DISTINCT o.buyerId) as buyerCount 
       FROM orders o 
       JOIN delivery d ON o.orderId = d.orderId 
       WHERE o.farmerId = ? AND LOWER(o.status) IN ('delivered', 'completed') 
       GROUP BY d.deliveryAddress 
       ORDER BY buyerCount DESC 
       LIMIT 5`,
      [farmerId]
    );

    const [allBuyers] = await pool.execute(
      `SELECT d.deliveryAddress as buyerLocation, COUNT(DISTINCT o.buyerId) as buyerCount 
       FROM orders o 
       JOIN delivery d ON o.orderId = d.orderId 
       WHERE o.farmerId = ? AND LOWER(o.status) IN ('delivered', 'completed') 
       GROUP BY d.deliveryAddress`,
      [farmerId]
    );

    const totalBuyers = allBuyers.reduce((sum, b) => sum + (b.buyerCount || 0), 0);
    const buyersAnalytics = {
      labels: [],
      data: [],
    };

    // Add top 5 addresses
    buyers.forEach((b) => {
      if (b.buyerLocation && b.buyerLocation !== null) {
        buyersAnalytics.labels.push(b.buyerLocation);
        buyersAnalytics.data.push(b.buyerCount || 0);
      }
    });

    // Calculate "Others" from remaining buyers
    const top5Total = buyers.reduce((sum, b) => sum + (b.buyerCount || 0), 0);
    const othersCount = totalBuyers - top5Total;
    if (othersCount > 0) {
      buyersAnalytics.labels.push("Others");
      buyersAnalytics.data.push(othersCount);
    }

    if (buyersAnalytics.labels.length === 0) {
      buyersAnalytics.labels = ["No Data"];
      buyersAnalytics.data = [0];
    }

    res.status(200).json({
      salesAnalytics: {
        totalRevenue: metrics[0].totalRevenue || 0,
        productsSold: metrics[0].productsSold || 0,
        averageOrderValue: metrics[0].averageOrderValue || 0,
        repeatBuyersPercentage: metrics[0].repeatBuyersPercentage || 0,
        salesData,
      },
      productAnalytics,
      buyersAnalytics,
    });
  } catch (err) {
    console.error("Analytics error:", err);
    res.status(500).json({ message: "Failed to fetch analytics", error: err.message });
  }
};