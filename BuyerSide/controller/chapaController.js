// BuyerSide/controller/chapaController.js
const axios = require('axios');
const db = require('../../config/db');

const CHAPA_SECRET_KEY = process.env.CHAPA_SECRET_KEY;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

const initializePayment = async (req, res) => { 
  try {
    const { productId, quantity, return_url } = req.body;
    const buyerId = req.user.id;

    if (!return_url || !return_url.startsWith(FRONTEND_URL)) {
      return res.status(400).json({ success: false, message: "Invalid return URL" });
    }

    const [productRows] = await db.query(
      "SELECT farmerId, price, quantity AS available FROM products WHERE productId = ?",
      [productId]
    );
    if (productRows.length === 0) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    const product = productRows[0];
    if (quantity > product.available) {
      return res.status(400).json({ success: false, message: "Not enough stock" });
    }

    const basePrice = product.price * quantity;
    const tax = basePrice * 0.15;
    const deliveryFee = basePrice * 0.10;
    const totalPrice = basePrice + tax + deliveryFee;

    const timestamp = Date.now();
    const orderId = `ORD${timestamp}`; // CLEAN: ORD + number
    const tx_ref = `tx${timestamp}`;

    const [buyerRows] = await db.query(
      "SELECT buyerName, email, phoneNumber FROM buyers WHERE buyerId = ?",
      [buyerId]
    );
    const buyer = buyerRows[0] || {};
    const buyerName = buyer.buyerName || "Buyer";
    const buyerPhone = buyer.phoneNumber?.toString() || "0912345678";

    const returnUrl = new URL(return_url);
    returnUrl.searchParams.append("tx_ref", tx_ref);
    returnUrl.searchParams.append("orderId", orderId);
    returnUrl.searchParams.append("productId", productId);
    returnUrl.searchParams.append("quantity", quantity);
    returnUrl.searchParams.append("status", "pending");

    const finalReturnUrl = encodeURI(returnUrl.toString());

    const cleanDesc = `Order ${orderId} qty ${quantity}`.replace(/[^a-zA-Z0-9\-_\s.]/g, ' ').trim();

    const chapaPayload = {
      amount: totalPrice.toFixed(2),
      currency: "ETB",
      email: buyer.email || undefined,
      first_name: buyerName.split(" ")[0].substring(0, 20),
      last_name: (buyerName.split(" ").slice(1).join(" ") || "Buyer").substring(0, 20),
      phone_number: buyerPhone,
      tx_ref,
      return_url: finalReturnUrl,
      customization: { title: "AgriLink", description: cleanDesc }
    };

    const response = await axios.post(
      'https://api.chapa.co/v1/transaction/initialize',
      chapaPayload,
      { headers: { Authorization: `Bearer ${CHAPA_SECRET_KEY}`, "Content-Type": "application/json" } }
    );

    res.json({
      success: true,
      checkout_url: response.data.data.checkout_url,
      tx_ref,
      orderId,
      totalPrice: totalPrice.toFixed(2)
    });

  } catch (error) {
    console.error("Chapa Init Error:", error.response?.data || error.message);
    res.status(500).json({ success: false, message: "Payment failed to start" });
  }
};

const initializeCartPayment = async (req, res) => {
  try {
    const { cartItems, return_url } = req.body;
    const buyerId = req.user.id;

    if (!Array.isArray(cartItems) || cartItems.length === 0) {
      return res.status(400).json({ success: false, message: "Cart is empty" });
    }

    if (!return_url || !return_url.startsWith(FRONTEND_URL)) {
      return res.status(400).json({ success: false, message: "Invalid return URL" });
    }

    let totalBasePrice = 0;
    const validatedItems = [];

    for (const item of cartItems) {
      const [rows] = await db.query(
        "SELECT productId, productName, price, quantity AS available, farmerId FROM products WHERE productId = ?",
        [item.productId]
      );
      if (rows.length === 0) return res.status(404).json({ success: false, message: `Product ${item.productId} not found` });
      const p = rows[0];
      if (item.quantity > p.available) return res.status(400).json({ success: false, message: `Not enough stock for ${p.productName}` });

      totalBasePrice += p.price * item.quantity;
      validatedItems.push({ ...p, quantity: item.quantity });
    }

    const tax = totalBasePrice * 0.15;
    const deliveryFee = totalBasePrice * 0.10;
    const totalPrice = totalBasePrice + tax + deliveryFee;

    const timestamp = Date.now();
    const orderId = `ORD-${timestamp}`; // CLEAN: ORD + number
    const tx_ref = `tx-${timestamp}`;

    const [buyerRows] = await db.query(
      "SELECT buyerName, email, phoneNumber FROM buyers WHERE buyerId = ?",
      [buyerId]
    );
    const buyer = buyerRows[0] || {};
    const buyerName = buyer.buyerName || "Buyer";
    const buyerPhone = buyer.phoneNumber?.toString() || "";

    const returnUrl = new URL(return_url);
    returnUrl.searchParams.append("tx_ref", tx_ref);
    returnUrl.searchParams.append("orderId", orderId);
    returnUrl.searchParams.append("cart", "true");
    returnUrl.searchParams.append("status", "pending");

    const finalReturnUrl = returnUrl.toString();

    const cleanDesc = `Cart Order ${orderId} - ${cartItems.length} items`
      .replace(/[^a-zA-Z0-9\-_\s.]/g, ' ')
      .trim();

    const chapaPayload = {
      amount: totalPrice.toFixed(2),
      currency: "ETB",
      email: buyer.email || undefined,
      first_name: buyerName.split(" ")[0].substring(0, 20),
      last_name: (buyerName.split(" ").slice(1).join(" ") || "Buyer").substring(0, 20),
      phone_number: buyerPhone,
      tx_ref,
      return_url: finalReturnUrl,
      customization: {
        title: "AgriLink Cart",
        description: cleanDesc
      }
    };

    const response = await axios.post(
      'https://api.chapa.co/v1/transaction/initialize',
      chapaPayload,
      {
        headers: {
          Authorization: `Bearer ${CHAPA_SECRET_KEY}`,
          "Content-Type": "application/json"
        }
      }
    );

    res.json({
      success: true,
      checkout_url: response.data.data.checkout_url,
      tx_ref,
      orderId,
      totalPrice: totalPrice.toFixed(2)
    });

  } catch (error) {
    console.error("Chapa Cart Init Error:", error.response?.data || error.message);
    res.status(500).json({ success: false, message: "Cart payment failed to start" });
  }
};

const verifyPayment = async (req, res) => {
  const query = req.method === "GET" ? req.query : req.body;
  const { tx_ref, orderId, productId, quantity, deliveryAddress } = query;

  console.log("[VERIFY] Request:", { tx_ref, orderId, productId, quantity, deliveryAddress });

  if (!tx_ref || !orderId || !productId || !quantity || !deliveryAddress) {
    return res.status(400).json({ success: false, message: "Missing required fields" });
  }

  const buyerId = req.user?.id;
  if (!buyerId) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  try {
    const chapaRes = await axios.get(
      `https://api.chapa.co/v1/transaction/verify/${tx_ref}`,
      { headers: { Authorization: `Bearer ${CHAPA_SECRET_KEY}` } }
    );

    if (chapaRes.data.data.status !== "success") {
      console.log("[VERIFY] Chapa payment failed:", chapaRes.data);
      return res.json({ success: false, message: "Payment not successful on Chapa" });
    }

    const paidAmount = parseFloat(chapaRes.data.data.amount);
    console.log("[VERIFY] Chapa confirmed payment:", { tx_ref, amount: paidAmount });

    const [existing] = await db.query("SELECT 1 FROM orders WHERE orderId = ?", [orderId]);
    if (existing.length > 0) {
      console.log("[VERIFY] Order already processed:", orderId);
      return res.json({ success: true, message: "Already processed", orderId, amount: paidAmount.toFixed(2) });
    }

    await db.query("START TRANSACTION");

    const qty = parseInt(quantity);
    if (isNaN(qty) || qty <= 0) throw new Error("Invalid quantity");

    const [productRows] = await db.query(
      `SELECT price, farmerId, quantity AS available 
       FROM products 
       WHERE productId = ? FOR UPDATE`,
      [productId]
    );

    if (productRows.length === 0) {
      await db.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    const product = productRows[0];
    if (qty > product.available) {
      await db.query("ROLLBACK");
      return res.status(400).json({ success: false, message: "Not enough stock" });
    }

    const basePrice = product.price * qty;
    const tax = basePrice * 0.15;
    const deliveryFee = basePrice * 0.10;
    const total = basePrice + tax + deliveryFee;

    if (Math.abs(total - paidAmount) > 0.01) {
      console.warn("[VERIFY] Amount mismatch:", { expected: total, paid: paidAmount });
    }

    const transactionId = `TXN-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const deliveryId = `DEL-${Date.now()}`;

    await db.query(
      `INSERT INTO orders (orderId, buyerId, farmerId, status, orderDate, updatedAt)
       VALUES (?, ?, ?, 'pending', NOW(), NOW())`,
      [orderId, buyerId, product.farmerId]
    );

    await db.query(
      `INSERT INTO orderdetails (orderId, productId, quantity)
       VALUES (?, ?, ?)`,
      [orderId, productId, qty]
    );

    await db.query(
      `INSERT INTO transactions (transactionId, type, orderId, method, status, refId, amount, reason, createdAt)
       VALUES (?, 'payment', ?, 'chapa', 'completed', ?, ?, 'Chapa payment', NOW())`,
      [transactionId, orderId, tx_ref, total]
    );

    await db.query(
      `INSERT INTO delivery (deliveryId, orderId, farmerId, status, deliveryAddress, deliveryDate)
       VALUES (?, ?, ?, 'pending', ?, DATE_ADD(NOW(), INTERVAL 2 DAY))`,
      [deliveryId, orderId, product.farmerId, deliveryAddress]
    );

    await db.query(
      `UPDATE products SET quantity = quantity - ? WHERE productId = ?`,
      [qty, productId]
    );

    await db.query("COMMIT");

    console.log("[VERIFY] ORDER SAVED SUCCESSFULLY:", {
      orderId,
      buyerId,
      farmerId: product.farmerId,
      total: total.toFixed(2)
    });

    return res.json({
      success: true,
      orderId,
      amount: total.toFixed(2),
      message: "Order created successfully"
    });

  } catch (error) {
    await db.query("ROLLBACK");
    console.error("[VERIFY] FAILED:", error.message);
    return res.status(500).json({
      success: false,
      message: "Payment verified but order failed to save",
      error: error.message
    });
  }
};

const verifyCartPayment = async (req, res) => {
  const { tx_ref, orderId, cartItems, deliveryAddress } = req.body;

  console.log("[VERIFY-CART] Request:", { tx_ref, orderId, itemCount: cartItems?.length, deliveryAddress });

  if (!tx_ref || !orderId || !cartItems || !Array.isArray(cartItems) || cartItems.length === 0 || !deliveryAddress) {
    return res.status(400).json({ success: false, message: "Missing required fields" });
  }

  const buyerId = req.user?.id;
  if (!buyerId) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  try {
    const chapaRes = await axios.get(
      `https://api.chapa.co/v1/transaction/verify/${tx_ref}`,
      { headers: { Authorization: `Bearer ${CHAPA_SECRET_KEY}` } }
    );

    if (chapaRes.data.data.status !== "success") {
      console.log("[VERIFY-CART] Chapa payment failed:", chapaRes.data);
      return res.json({ success: false, message: "Payment not successful on Chapa" });
    }

    const paidAmount = parseFloat(chapaRes.data.data.amount);
    console.log("[VERIFY-CART] Chapa confirmed payment:", { tx_ref, amount: paidAmount });

    // Check if ANY sub-order exists: ORD123...-1, ORD123...-2, etc.
    const [existing] = await db.query("SELECT 1 FROM orders WHERE orderId LIKE CONCAT(?, '-%')", [orderId]);
    if (existing.length > 0) {
      console.log("[VERIFY-CART] Cart already processed:", orderId);
      return res.json({ success: true, message: "Already processed", orderId, amount: paidAmount.toFixed(2) });
    }

    await db.query("START TRANSACTION");

    const farmerGroups = new Map();
    let totalBasePrice = 0;

    for (const item of cartItems) {
      const qty = parseInt(item.quantity);
      if (isNaN(qty) || qty <= 0) throw new Error(`Invalid quantity for product ${item.productId}`);

      const [productRows] = await db.query(
        `SELECT price, farmerId, quantity AS available 
         FROM products 
         WHERE productId = ? FOR UPDATE`,
        [item.productId]
      );

      if (productRows.length === 0) throw new Error(`Product ${item.productId} not found`);

      const product = productRows[0];
      if (qty > product.available) throw new Error(`Not enough stock for product ${item.productId}`);

      if (!farmerGroups.has(product.farmerId)) {
        farmerGroups.set(product.farmerId, { items: [], subtotal: 0 });
      }

      const group = farmerGroups.get(product.farmerId);
      group.items.push({ productId: item.productId, qty, price: product.price });
      group.subtotal += product.price * qty;
      totalBasePrice += product.price * qty;
    }

    const tax = totalBasePrice * 0.15;
    const deliveryFee = totalBasePrice * 0.10;
    const total = totalBasePrice + tax + deliveryFee;

    if (Math.abs(total - paidAmount) > 0.01) {
      console.warn("[VERIFY-CART] Amount mismatch:", { expected: total, paid: paidAmount });
    }

    const groupsArray = Array.from(farmerGroups.entries());
    let index = 1;

    for (const [farmerId, group] of groupsArray) {
      const portion = group.subtotal / totalBasePrice;
      const group_tax = tax * portion;
      const group_delivery = deliveryFee * portion;
      const group_total = group.subtotal + group_tax + group_delivery;

      // CLEAN SUB-ORDER ID: ORD123...-1, ORD123...-2
      const subOrderId = `${orderId}-${index}`;

      await db.query(
        `INSERT INTO orders (orderId, buyerId, farmerId, status, orderDate, updatedAt)
         VALUES (?, ?, ?, 'pending', NOW(), NOW())`,
        [subOrderId, buyerId, farmerId]
      );

      for (const item of group.items) {
        await db.query(
          `INSERT INTO orderdetails (orderId, productId, quantity)
           VALUES (?, ?, ?)`,
          [subOrderId, item.productId, item.qty]
        );

        await db.query(
          `UPDATE products SET quantity = quantity - ? WHERE productId = ?`,
          [item.qty, item.productId]
        );
      }

      const transactionId = `TXN-${Date.now()}-${index}`;
      await db.query(
        `INSERT INTO transactions (transactionId, type, orderId, method, status, refId, amount, reason, createdAt)
         VALUES (?, 'payment', ?, 'chapa', 'completed', ?, ?, 'Chapa cart payment', NOW())`,
        [transactionId, subOrderId, tx_ref, group_total]
      );

      const deliveryId = `DEL-${Date.now()}-${index}`;
      await db.query(
        `INSERT INTO delivery (deliveryId, orderId, farmerId, status, deliveryAddress, deliveryDate)
         VALUES (?, ?, ?, 'pending', ?, DATE_ADD(NOW(), INTERVAL 2 DAY))`,
        [deliveryId, subOrderId, farmerId, deliveryAddress]
      );

      index++;
    }

    await db.query("COMMIT");

    console.log("[VERIFY-CART] CART ORDERS SAVED SUCCESSFULLY:", { orderId, total: total.toFixed(2) });

    return res.json({
      success: true,
      orderId, // CLEAN: ORD1763116548402
      amount: total.toFixed(2),
      message: "Cart orders created successfully"
    });

  } catch (error) {
    await db.query("ROLLBACK");
    console.error("[VERIFY-CART] FAILED:", error.message);
    return res.status(500).json({
      success: false,
      message: "Payment verified but cart orders failed to save",
      error: error.message
    });
  }
};

const getReceipt = async (req, res) => {
  const mainOrderId = req.params.orderId;
  const buyerId = req.user?.id;

  console.log("[RECEIPT] Request:", { mainOrderId, buyerId });

  if (!mainOrderId) {
    return res.status(400).json({ success: false, message: "Order ID required" });
  }

  try {
    const [orderRows] = await db.query(
      `SELECT 
         o.orderId, o.buyerId, o.farmerId, o.orderDate, o.status,
         b.buyerName, b.email, b.phoneNumber,
         f.farmerName
       FROM orders o
       JOIN buyers b ON o.buyerId = b.buyerId
       JOIN farmers f ON o.farmerId = f.farmersId
       WHERE (o.orderId = ? OR o.orderId LIKE CONCAT(?,'-%')) AND o.buyerId = ?`,
      [mainOrderId, mainOrderId, buyerId]
    );

    if (orderRows.length === 0) {
      return res.status(404).json({ success: false, message: "Order not found or unauthorized" });
    }

    const orderIds = orderRows.map((o) => o.orderId);

    const [detailsRows] = await db.query(
      `SELECT od.productId, od.quantity, p.productName, p.price, p.unit, od.orderId
       FROM orderdetails od
       JOIN products p ON od.productId = p.productId
       WHERE od.orderId IN (?)`,
      [orderIds]
    );

    if (detailsRows.length === 0) {
      return res.status(404).json({ success: false, message: "No items in order" });
    }

    const [txnRows] = await db.query(
      `SELECT transactionId, refId, amount FROM transactions 
       WHERE orderId IN (?) AND type = 'payment'`,
      [orderIds]
    );

    let totalBasePrice = 0;
    const products = detailsRows.map((item) => {
      const itemTotal = item.price * item.quantity;
      totalBasePrice += itemTotal;
      const farmerName = orderRows.find((o) => o.orderId === item.orderId)?.farmerName;
      return {
        productId: item.productId,
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: item.price,
        unit: item.unit,
        farmerName,
      };
    });

    const tax = totalBasePrice * 0.15;
    const deliveryFee = totalBasePrice * 0.10;
    const total = totalBasePrice + tax + deliveryFee;

    const receipt = {
      orderId: mainOrderId, // CLEAN: ORD1763116548402
      transactionId: txnRows[0]?.refId || "N/A",
      date: new Date(orderRows[0].orderDate).toLocaleString("en-ET", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      buyer: {
        name: orderRows[0].buyerName,
        email: orderRows[0].email || "N/A",
        phone: orderRows[0].phoneNumber?.toString() || "N/A",
      },
      farmer: orderRows.length > 1 ? "Multiple Farmers" : orderRows[0].farmerName,
    };

    if (products.length === 1) {
      receipt.product = products[0];
    } else {
      receipt.products = products;
    }

    receipt.breakdown = {
      basePrice: totalBasePrice.toFixed(2),
      tax: tax.toFixed(2),
      deliveryFee: deliveryFee.toFixed(2),
      total: total.toFixed(2),
    };

    console.log("[RECEIPT] SUCCESS:", receipt.orderId);
    res.json({ success: true, receipt });
  } catch (error) {
    console.error("[RECEIPT] ERROR:", error.message);
    res.status(500).json({ success: false, message: "Failed to generate receipt" });
  }
};

module.exports = { initializePayment, verifyPayment, getReceipt, initializeCartPayment, verifyCartPayment };

