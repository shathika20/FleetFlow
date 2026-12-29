const express = require("express");
const prisma = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");
const { asyncRoute } = require("../utils/http");

const router = express.Router();
router.use(requireAuth, requireRole("CUSTOMER"));

router.get("/shipments", asyncRoute(async (request, response) => {
  const shipments = await prisma.shipment.findMany({
    where: { customerUserId: request.auth.sub },
    select: {
      id: true,
      trackingId: true,
      status: true,
      senderName: true,
      customerName: true,
      pickupAddress: true,
      dropoffAddress: true,
      expectedDeliveryAt: true,
      deliveredAt: true,
      createdAt: true,
      failureReason: true
    },
    orderBy: { createdAt: "desc" }
  });
  response.json({ shipments });
}));

module.exports = router;
