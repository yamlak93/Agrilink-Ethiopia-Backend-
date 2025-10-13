const express = require("express");
const router = express.Router();
const {
  getFarmLocations,
  addFarmLocation,
  updateFarmLocation,
  deleteFarmLocation,
} = require("../controllers/farmerLocationController");

// GET /api/farmerlocations/:farmerId - Fetch farm locations
router.get("/:farmerId", getFarmLocations);

// POST /api/farmerlocations - Add new farm location
router.post("/", addFarmLocation);

// PUT /api/farmerlocations/:farmerLocationId - Update farm location
router.put("/:farmerLocationId", updateFarmLocation);

// DELETE /api/farmerlocations/:farmerLocationId - Delete farm location
router.delete("/:farmerLocationId", deleteFarmLocation);

module.exports = router;