// controllers/BankAccountController.js
const db = require('../../config/db');
const axios = require('axios');

// GET ALL FARMER BANK ACCOUNTS + JOIN farmer + Chapa bank name
exports.getBankAccounts = async (req, res) => {
  try {
    // 1. Fetch all bank accounts with farmer details
    const [accounts] = await db.query(`
      SELECT 
        fbd.*,
        f.farmerName,
        f.phoneNumber,
        f.location
      FROM farmer_bank_details fbd
      JOIN farmers f ON fbd.farmer_id = f.farmersId
      ORDER BY fbd.created_at DESC
    `);

    if (!accounts.length) {
      return res.json({ success: true, accounts: [] });
    }

    // 2. Fetch Chapa banks once
    const chapaBanks = await fetchChapaBanks();

    // 3. Map bank name
    const formatted = accounts.map(acc => {
      const bank = chapaBanks.find(b => b.id === acc.chapa_bank_id);
      return {
        id: acc.id,
        farmer_id: acc.farmer_id,
        farmer_name: acc.farmerName,
        phone: `+251 ${acc.phoneNumber}`,
        location: acc.location,
        chapa_bank_id: acc.chapa_bank_id,
        bank_name: bank?.name || "Unknown Bank",
        account_number: acc.account_number,
        account_name: acc.account_name,
        is_verified: acc.is_verified,
        created_at: acc.created_at,
        updated_at: acc.updated_at,
      };
    });

    res.json({ success: true, accounts: formatted });
  } catch (error) {
    console.error("Get bank accounts error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch bank accounts" });
  }
};

// TOGGLE VERIFICATION
exports.toggleVerification = async (req, res) => {
  const { id } = req.params;
  const adminId = req.user.id; // from auth middleware

  try {
    const [account] = await db.query(
      "SELECT id, is_verified FROM farmer_bank_details WHERE id = ?",
      [id]
    );

    if (!account.length) {
      return res.status(404).json({ success: false, message: "Account not found" });
    }

    const newStatus = account[0].is_verified === 1 ? 0 : 1;

    await db.query(
      "UPDATE farmer_bank_details SET is_verified = ?, updated_at = NOW() WHERE id = ?",
      [newStatus, id]
    );

    res.json({ success: true, message: "Verification status updated", is_verified: newStatus });
  } catch (error) {
    console.error("Toggle verification error:", error);
    res.status(500).json({ success: false, message: "Failed to update verification" });
  }
};

// HELPER: Fetch Chapa banks
const fetchChapaBanks = async () => {
  try {
    const response = await axios.get('https://api.chapa.co/v1/banks', {
      headers: {
        Authorization: `Bearer ${process.env.CHAPA_SECRET_KEY}`
      }
    });
    return response.data.data || [];
  } catch (error) {
    console.error("Chapa API error:", error.response?.data || error.message);
    return [];
  }
};