// routes/bankAccountRoutes.js
const express = require('express');
const router = express.Router();
const { getBankAccounts, toggleVerification } = require('../controllers/BankAccountController');
const authMiddleware = require('../middleware/auth');

// Protect all routes
router.use(authMiddleware);

// GET /api/bank-accounts
router.get('/', getBankAccounts);

// PATCH /api/bank-accounts/toggle/:id
router.patch('/toggle/:id', toggleVerification);

module.exports = router;