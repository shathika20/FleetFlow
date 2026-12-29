const express = require("express");
const prisma = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");
const { asyncRoute, parseBody } = require("../utils/http");
const { analyticsQuery } = require("../utils/schemas");

const router = express.Router();
router.use(requireAuth, requireRole("ADMIN"));

router.get("/", asyncRoute(async (request, response) => {
  const { days } = parseBody(analyticsQuery, request.query);
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - days + 1);
  const delivered = await prisma.shipment.findMany({
    where: { status: "DELIVERED", deliveredAt: { gte: start } },
    select: {
      id: true,
      driverId: true,
      createdAt: true,
      pickedUpAt: true,
      expectedDeliveryAt: true,
      deliveredAt: true,
      driver: { select: { user: { select: { name: true } } } }
    },
    orderBy: { deliveredAt: "asc" }
  });
  const perDay = new Map();
  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + offset);
    perDay.set(date.toISOString().slice(0, 10), 0);
  }
  const drivers = new Map();
  let totalHours = 0;
  let timedDeliveries = 0;
  let onTime = 0;
  let eligibleOnTime = 0;
  for (const shipment of delivered) {
    const deliveredAt = shipment.deliveredAt;
    if (!deliveredAt) continue;
    const dateKey = deliveredAt.toISOString().slice(0, 10);
    perDay.set(dateKey, (perDay.get(dateKey) || 0) + 1);
    const durationStart = shipment.pickedUpAt || shipment.createdAt;
    const hours = Math.max(0, (deliveredAt.getTime() - durationStart.getTime()) / 3600000);
    totalHours += hours;
    timedDeliveries += 1;
    if (shipment.expectedDeliveryAt) {
      eligibleOnTime += 1;
      if (deliveredAt <= shipment.expectedDeliveryAt) onTime += 1;
    }
    if (shipment.driverId) {
      const current = drivers.get(shipment.driverId) || {
        driverId: shipment.driverId,
        driverName: shipment.driver?.user?.name || "Driver",
        deliveries: 0,
        onTime: 0,
        eligible: 0,
        totalHours: 0
      };
      current.deliveries += 1;
      current.totalHours += hours;
      if (shipment.expectedDeliveryAt) {
        current.eligible += 1;
        if (deliveredAt <= shipment.expectedDeliveryAt) current.onTime += 1;
      }
      drivers.set(shipment.driverId, current);
    }
  }
  response.json({
    days,
    deliveryPerDay: [...perDay].map(([date, deliveries]) => ({ date, deliveries })),
    summary: {
      deliveredCount: delivered.length,
      onTimeRate: eligibleOnTime ? Math.round((onTime / eligibleOnTime) * 1000) / 10 : 0,
      averageDeliveryHours: timedDeliveries ? Math.round((totalHours / timedDeliveries) * 10) / 10 : 0
    },
    driverPerformance: [...drivers.values()]
      .map((driver) => ({
        driverId: driver.driverId,
        driverName: driver.driverName,
        deliveries: driver.deliveries,
        onTimeRate: driver.eligible ? Math.round((driver.onTime / driver.eligible) * 1000) / 10 : 0,
        averageDeliveryHours: driver.deliveries ? Math.round((driver.totalHours / driver.deliveries) * 10) / 10 : 0
      }))
      .sort((left, right) => right.deliveries - left.deliveries)
  });
}));

module.exports = router;
