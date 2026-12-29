const express = require("express");
const prisma = require("../db");
const locationCache = require("../cache");
const { requireAuth, requireRole } = require("../middleware/auth");
const { asyncRoute, reject, parseBody, parseId } = require("../utils/http");
const { ACTIVE_SHIPMENT_STATUSES, SHIPMENT_TRANSITIONS } = require("../utils/shipment");
const { location, shipmentStatus } = require("../utils/schemas");
const { getRoute } = require("../utils/routing");

const router = express.Router();
router.use(requireAuth, requireRole("DRIVER"));

router.get("/shipments", asyncRoute(async (request, response) => {
  const driver = await prisma.driver.findUnique({
    where: { userId: request.auth.sub },
    select: { id: true }
  });
  if (!driver) reject(404, "Driver profile not found.");
  const shipments = await prisma.shipment.findMany({
    where: { driverId: driver.id, status: { in: ACTIVE_SHIPMENT_STATUSES } },
    select: {
      id: true,
      trackingId: true,
      status: true,
      senderName: true,
      customerName: true,
      customerPhone: true,
      pickupAddress: true,
      pickupLatitude: true,
      pickupLongitude: true,
      dropoffAddress: true,
      dropoffLatitude: true,
      dropoffLongitude: true,
      expectedDeliveryAt: true,
      failureReason: true,
      statusHistory: { orderBy: { occurredAt: "asc" }, select: { status: true, note: true, occurredAt: true } }
    },
    orderBy: { expectedDeliveryAt: "asc" }
  });
  const withRoutes = await Promise.all(shipments.map(async (shipment) => {
    try {
      const route = await getRoute(
        { latitude: shipment.pickupLatitude, longitude: shipment.pickupLongitude },
        { latitude: shipment.dropoffLatitude, longitude: shipment.dropoffLongitude }
      );
      return { ...shipment, route, routeError: null };
    } catch (error) {
      console.error(`Unable to retrieve route for ${shipment.trackingId}: ${error.message}`);
      return { ...shipment, route: null, routeError: "Route provider is unavailable." };
    }
  }));
  response.json({ shipments: withRoutes });
}));

router.patch("/shipments/:id/status", asyncRoute(async (request, response) => {
  const id = parseId(request.params.id, "Shipment ID");
  const { status, failureReason } = parseBody(shipmentStatus, request.body);
  if (status === "FAILED" && !failureReason) reject(400, "Failure reason is required.");
  const driver = await prisma.driver.findUnique({
    where: { userId: request.auth.sub },
    select: { id: true }
  });
  if (!driver) reject(404, "Driver profile not found.");
  const shipment = await prisma.shipment.findFirst({ where: { id, driverId: driver.id } });
  if (!shipment) reject(404, "Assigned shipment not found.");
  if (!SHIPMENT_TRANSITIONS[shipment.status].includes(status)) {
    reject(409, `Cannot change shipment from ${shipment.status} to ${status}.`);
  }
  const updated = await prisma.$transaction(async (transaction) => {
    const changed = await transaction.shipment.updateMany({
      where: { id, driverId: driver.id, status: shipment.status },
      data: {
        status,
        ...(status === "PICKED_UP" ? { pickedUpAt: new Date() } : {}),
        ...(status === "DELIVERED" ? { deliveredAt: new Date() } : {}),
        ...(status === "FAILED" ? { failureReason } : {})
      }
    });
    if (changed.count !== 1) reject(409, "Shipment status changed during this request. Refresh and try again.");
    await transaction.statusHistory.create({
      data: { shipmentId: id, changedByUserId: request.auth.sub, status, note: status === "FAILED" ? failureReason : null }
    });
    if (status === "DELIVERED" || status === "FAILED") {
      const otherActive = await transaction.shipment.count({
        where: { driverId: driver.id, id: { not: id }, status: { in: ACTIVE_SHIPMENT_STATUSES } }
      });
      if (!otherActive) {
        await transaction.driver.update({ where: { id: driver.id }, data: { availability: "AVAILABLE" } });
      }
      if (shipment.vehicleId) {
        const otherVehicleWork = await transaction.shipment.count({
          where: { vehicleId: shipment.vehicleId, id: { not: id }, status: { in: ACTIVE_SHIPMENT_STATUSES } }
        });
        if (!otherVehicleWork) {
          await transaction.vehicle.update({ where: { id: shipment.vehicleId }, data: { status: "AVAILABLE" } });
        }
      }
    }
    return transaction.shipment.findUnique({
      where: { id },
      select: { id: true, trackingId: true, status: true, failureReason: true, updatedAt: true }
    });
  });
  const io = request.app.get("io");
  if (io) {
    io.to(`shipment:${id}`).emit("shipment:update", updated);
    io.to("fleet:admin").emit("shipment:update", updated);
  }
  response.json({ shipment: updated });
}));

router.post("/location", asyncRoute(async (request, response) => {
  const { latitude, longitude } = parseBody(location, request.body);
  const driver = await prisma.driver.findUnique({
    where: { userId: request.auth.sub },
    select: { id: true }
  });
  if (!driver) reject(404, "Driver profile not found.");
  const activeShipments = await prisma.shipment.findMany({
    where: { driverId: driver.id, status: { in: ACTIVE_SHIPMENT_STATUSES } },
    select: { id: true, trackingId: true }
  });
  if (!activeShipments.length) reject(409, "There are no active deliveries to share a location for.");
  const recordedAt = new Date();
  const currentLocation = { driverId: driver.id, latitude, longitude, recordedAt: recordedAt.toISOString() };
  await Promise.all([
    locationCache.set(`driver-location:${driver.id}`, JSON.stringify(currentLocation)),
    prisma.locationLog.createMany({
      data: activeShipments.map(({ id }) => ({ driverId: driver.id, shipmentId: id, latitude, longitude, recordedAt }))
    })
  ]);
  const io = request.app.get("io");
  if (io) {
    for (const shipment of activeShipments) {
      io.to(`shipment:${shipment.id}`).emit("driver:location", {
        latitude,
        longitude,
        recordedAt: currentLocation.recordedAt,
        trackingId: shipment.trackingId
      });
    }
    io.to("fleet:admin").emit("driver:location", currentLocation);
  }
  response.json({ location: currentLocation });
}));

module.exports = router;
