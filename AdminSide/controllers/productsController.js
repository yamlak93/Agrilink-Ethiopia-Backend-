const pool = require("../../config/db");
const jwt = require("jsonwebtoken");

exports.getTotalProducts = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== "Admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const [counts] = await pool.query(`
      SELECT
        COUNT(*) as totalProducts,
        COUNT(CASE WHEN YEAR(createdAt) = YEAR(CURDATE() - INTERVAL 1 MONTH) AND MONTH(createdAt) = MONTH(CURDATE() - INTERVAL 1 MONTH) THEN 1 END) as lastMonthProducts,
        COUNT(CASE WHEN YEAR(createdAt) = YEAR(CURDATE()) AND MONTH(createdAt) = MONTH(CURDATE()) THEN 1 END) as currentMonthProducts
      FROM Products
      WHERE status = 'available';
    `);

    const { totalProducts, lastMonthProducts, currentMonthProducts } = counts[0];

    let percentageChange = 0;
    if (lastMonthProducts > 0) {
      percentageChange = ((currentMonthProducts - lastMonthProducts) / lastMonthProducts) * 100;
    } else if (currentMonthProducts > 0) {
      percentageChange = 100;
    }

    res.status(200).json({
      totalProducts,
      percentageChange: parseFloat(percentageChange.toFixed(2)),
    });
  } catch (err) {
    console.error("Get total products error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch total products.", error: err.message });
  }
};

exports.getAllProducts = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== "Admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const [rows] = await pool.query(`
      SELECT p.productId, f.farmerName, p.productName, p.category, p.description, p.price, p.quantity, 
             fl.farmLocation, p.status, p.createdAt, p.image, p.unit
      FROM Products p
      LEFT JOIN farmerlocations fl ON p.locationId = fl.farmerLocationId
      LEFT JOIN farmers f ON p.farmerId = f.farmersId
    `);

    const products = rows.map((product) => ({
      productId: product.productId,
      farmerId: product.farmerName, // Use farmerName instead of farmerId
      productName: product.productName,
      category: product.category,
      description: product.description,
      price: product.price,
      quantity: product.quantity,
      unit: product.unit,
      locationId: product.farmLocation, // Use farmLocation as region
      status: product.status,
      createdAt: product.createdAt,
      image: product.image ? Buffer.from(product.image).toString("base64") : null, // Convert BLOB to base64
    }));

    res.status(200).json({ products });
  } catch (err) {
    console.error("Get all products error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch products.", error: err.message });
  }
};

exports.updateProduct = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== "Admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const { productId } = req.params;
    const { productName, description, price, category, quantity, farmerId, locationId, status } = req.body;

    const updateFields = [];
    const values = [];
    let index = 1;

    if (productName) {
      updateFields.push("productName = ?");
      values.push(productName);
      index++;
    }
    if (description) {
      updateFields.push("description = ?");
      values.push(description);
      index++;
    }
    if (price) {
      updateFields.push("price = ?");
      values.push(parseFloat(price));
      index++;
    }
    if (category) {
      updateFields.push("category = ?");
      values.push(category);
      index++;
    }
    if (quantity) {
      updateFields.push("quantity = ?");
      values.push(parseInt(quantity, 10));
      index++;
    }
    // Do not allow updating farmerId or locationId
    if (status) {
      updateFields.push("status = ?");
      values.push(status); // Allow status update
      index++;
    }

    if (updateFields.length === 0) {
      return res.status(400).json({ message: "No fields to update" });
    }

    values.push(productId);
    const query = `UPDATE Products SET ${updateFields.join(", ")} WHERE productId = ?`;
    const [result] = await pool.query(query, values);

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.status(200).json({ message: "Product updated successfully" });
  } catch (err) {
    console.error("Update product error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to update product.", error: err.message });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== "Admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const { productId } = req.params;

    const [result] = await pool.query("DELETE FROM Products WHERE productId = ?", [productId]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.status(200).json({ message: "Product deleted successfully" });
  } catch (err) {
    console.error("Delete product error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to delete product.", error: err.message });
  }
};