const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const pool = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const productRoutes = require("./routes/productRoutes");
const orderRoutes = require("./routes/orderRoutes");
const deliveryRoutes = require("./routes/deliveryRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const tipsRoutes = require("./routes/tipsRoutes");
const farmerLocationRoutes = require("./routes/farmerLocationRoutes");
const settingsRoutes = require("./routes/settingsRoutes");
const notificationRoutes = require("./routes/notificationRoutes"); // Add this line
const reviewRoutes = require("./routes/reviewRoutes");
const authRoutesAdmin = require("./AdminSide/routes/authRoutes");
const usersRoutesAdmin = require("./AdminSide/routes/usersRoutes");
const productRoutesAdmin = require("./AdminSide/routes/productsRoutes");
const orderRoutesAdmin = require("./AdminSide/routes/ordersRoutes");
const activitiesRoutesAdmin = require("./AdminSide/routes/activitiesRoutes");
const deliveriesRoutesAdmin = require("./AdminSide/routes/deliveriesRoutes");
const tipsRoutesAdmin = require("./AdminSide/routes/tipRoutes");
const analyticsRoutesAdmin = require("./AdminSide/routes/analyticsRoutes");
const paymentRoutes = require("./AdminSide/routes/paymentRoutes");
const reportRoutesAdmin = require("./AdminSide/routes/reportRoutes");
const notificationRoutesAdmin = require("./AdminSide/routes/notificationRoutes");
const buyerRoutes = require("./BuyerSide/routes/buyerRoutes");
const productsRoutesBuyer = require("./BuyerSide/routes/productsRoutes");
const chapaRoutesBuyer = require("./BuyerSide/routes/chapaRoutes");
const bankAccountRoutes = require('./AdminSide/routes/bankAccountRoutes');
const buyerOrderRoutes = require("./BuyerSide/routes/orderRoutes");
const buyerProfileRoutes = require("./BuyerSide/routes/profileRoutes");

const app = express();

app.use(cors());
app.use(morgan("dev"));
app.use(express.json());

// Routes
app.use("/api/auth", authRoutes);
app.use("/api", productRoutes);
app.use("/api", orderRoutes);
app.use("/api", deliveryRoutes);
app.use("/api", analyticsRoutes);
app.use("/api/tips", tipsRoutes);
app.use("/api/farmerlocations", farmerLocationRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api", notificationRoutes); // Add this line
app.use("/api", reviewRoutes); // Add this line
app.use("/api/admin", authRoutesAdmin); // Admin routes
app.use("/api/admin/users", usersRoutesAdmin); // Admin user management routes
app.use("/api/admin/products", productRoutesAdmin); // Admin product management routes
app.use("/api/admin/orders", orderRoutesAdmin); // Admin order management routes
app.use("/api/admin/activities", activitiesRoutesAdmin); // Admin recent activities routes
app.use("/api/admin/deliveries", deliveriesRoutesAdmin); // Admin delivery management routes
app.use("/api/admin/tips", tipsRoutesAdmin); // Admin tips management routes
app.use("/api/admin/analytics", analyticsRoutesAdmin); // Admin analytics routes
app.use("/api/admin/payments", paymentRoutes); // Admin payment routes
app.use("/api/admin/reports", reportRoutesAdmin); // Admin report routes
app.use("/api/admin/notifications", notificationRoutesAdmin); // Admin notification routes
app.use("/api/buyer", buyerRoutes); // Buyer dashboard routes
app.use("/api/buyer", productsRoutesBuyer); // Buyer products routes
app.use("/api/chapa", chapaRoutesBuyer); // Buyer Chapa payment routes
app.use('/api/admin/bank-accounts', bankAccountRoutes);
app.use("/api/buyer", buyerOrderRoutes); // Buyer order routes
app.use("/api/buyer", buyerProfileRoutes); // Buyer profile routes

const PORT = process.env.PORT || 5000;
app.listen(PORT, async () => {
  try {
    const connection = await pool.getConnection();
    console.log(`Server running on port ${PORT}`);
    connection.release(); // Release the connection after testing
  } catch (err) {
    console.error("Database connection failed:", err);
  }
});