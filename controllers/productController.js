const pool = require('../config/db');
const jwt = require('jsonwebtoken');

exports.addProduct = async (req, res) => {
  const { productName, category, description, price, quantity, unit, location, harvestDate } = req.body;
  const productImage = req.file;

  try {
    const token = req.headers.authorization.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;

    const productId = `PRD${Date.now()}`;
    const parsedPrice = parseInt(price);
    const parsedQuantity = parseInt(quantity);

    if (isNaN(parsedPrice) || isNaN(parsedQuantity) || parsedQuantity <= 0) {
      return res.status(400).json({ message: "Invalid price or quantity." });
    }

    const imageBuffer = productImage ? productImage.buffer : null;
    const [locationRows] = await pool.execute(
      'SELECT farmerLocationId FROM FarmerLocations WHERE farmerId = ? AND farmLocation = ?',
      [farmerId, location]
    );
    const locationId = locationRows.length > 0 ? locationRows[0].farmerLocationId : null;

    const columns = ['productId', 'farmerId', 'productName', 'category', 'description', 'price', 'quantity', 'unit', 'locationId', 'image', 'status', 'harvestDate', 'createdAt'];
    const values = [productId, farmerId, productName, category, description || '', parsedPrice, parsedQuantity, unit, locationId, imageBuffer, 'available', harvestDate || null, new Date()];

    const [result] = await pool.execute(
      `INSERT INTO Products (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      values
    );

    res.status(201).json({ message: `Product '${productName}' added successfully!` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to add product. Please try again.", error: err.message });
  }
};

exports.getFarmerLocations = async (req, res) => {
  try {
    const token = req.headers.authorization.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;

    const [locations] = await pool.execute(
      'SELECT farmerLocationId, farmLocation FROM FarmerLocations WHERE farmerId = ?',
      [farmerId]
    );

    res.status(200).json(locations);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch locations.", error: err.message });
  }
};

exports.getFarmerProducts = async (req, res) => {
  try {
    const token = req.headers.authorization.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;

    // Remove `LIMIT 3` to fetch all products for the farmer.
    // Products are still sorted by the `createdAt` timestamp in descending order.
    const [products] = await pool.execute(
      'SELECT productId, productName AS title, category, description, price, unit, locationId, quantity AS available, status, harvestDate, image, createdAt FROM Products WHERE farmerId = ? ORDER BY createdAt DESC',
      [farmerId]
    );

    const productsWithLocation = await Promise.all(products.map(async (product) => {
      if (product.locationId) {
        const [location] = await pool.execute(
          'SELECT farmLocation FROM FarmerLocations WHERE farmerLocationId = ?',
          [product.locationId]
        );
        const imageBase64 = product.image ? `data:image/jpeg;base64,${product.image.toString('base64')}` : null;
        return {
          ...product,
          location: location[0]?.farmLocation || 'Unknown',
          imageUrl: imageBase64 || "https://picsum.photos/800/600?random=1",
        };
      }
      const imageBase64 = product.image ? `data:image/jpeg;base64,${product.image.toString('base64')}` : null;
      return {
        ...product,
        location: 'Unknown',
        imageUrl: imageBase64 || "https://picsum.photos/800/600?random=1",
      };
    }));

    res.status(200).json(productsWithLocation);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch products.", error: err.message });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    const token = req.headers.authorization.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id;
    const productId = req.params.productId;

    const [result] = await pool.execute(
      'DELETE FROM Products WHERE productId = ? AND farmerId = ?',
      [productId, farmerId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Product not found or unauthorized." });
    }

    res.status(200).json({ message: "Product deleted successfully!" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to delete product.", error: err.message });
  }
};


// Revised Backend Logic for updateProduct
exports.updateProduct = async (req, res) => {
    const { productId } = req.params;
    // Note: imageUrl is no longer needed in the body since the frontend
    // doesn't send it if a new file isn't uploaded.
    const { title, price, unit, location, available, category, status, harvestDate, description } = req.body;
    const imageFile = req.file;

    try {
        const token = req.headers.authorization.split(" ")[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const farmerId = decoded.id;

        const parsedPrice = parseInt(price);
        const parsedAvailable = parseInt(available);

        if (isNaN(parsedPrice) || isNaN(parsedAvailable) || parsedAvailable < 0) {
            return res.status(400).json({ message: "Invalid price or quantity." });
        }

        // Find or use locationId based on the provided location
        const [locationRows] = await pool.execute(
            "SELECT farmerLocationId FROM FarmerLocations WHERE farmerId = ? AND farmLocation = ?",
            [farmerId, location]
        );
        const locationId = locationRows.length > 0 ? locationRows[0].farmerLocationId : null;

        // --- FIX: Build the query dynamically based on image file presence. ---
        let query = `
            UPDATE Products 
            SET productName = ?, price = ?, unit = ?, locationId = ?, quantity = ?, category = ?, status = ?, harvestDate = ?, description = ?
        `;
        const values = [title, parsedPrice, unit, locationId, parsedAvailable, category, status, harvestDate, description];

        if (imageFile) {
            // If a new image file is provided, add it to the query and values.
            query += `, image = ?`;
            values.push(imageFile.buffer);
        }

        // Add the WHERE clause and its values.
        query += ` WHERE productId = ? AND farmerId = ?`;
        values.push(productId, farmerId);

        const [result] = await pool.execute(query, values);

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Product not found or unauthorized." });
        }

        // If the update was successful and a new image was uploaded,
        // you might want to return the new image URL. You'll need
        // to handle the file upload and get a new URL from your storage system
        // for this to work. For now, we'll just return a success message.
        res.status(200).json({ message: "Product updated successfully!" });
    } catch (err) {
        console.error("Update error:", err);
        res.status(500).json({ message: "Failed to update product.", error: err.message });
    }
};