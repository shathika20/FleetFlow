const express = require("express");
const prisma = require("../db");
const locationCache = require("../cache");
const { asyncRoute, reject } = require("../utils/http");
const { getRoute } = require("../utils/routing");
const { trackingId: trackingIdSchema } = require("../utils/schemas");

const router = express.Router();

router.get("/:trackingId", asyncRoute(async (request, response) => {
  const parsedTrackingId = trackingIdSchema.safeParse(request.params.trackingId);
  if (!parsedTrackingId.success) reject(400, parsedTrackingId.error.issues[0].message);
  const trackingId = parsedTrackingId.data;
  const shipment = await prisma.shipment.findUnique({
    where: { trackingId },
    select: {
      id: true,
      trackingId: true,
      status: true,
      pickupAddress: true,
      pickupLatitude: true,
      pickupLongitude: true,
      dropoffAddress: true,
      dropoffLatitude: true,
      dropoffLongitude: true,
      expectedDeliveryAt: true,
      deliveredAt: true,
      failureReason: true,
      driverId: true,
      statusHistory: {
        orderBy: { occurredAt: "asc" },
        select: { status: true, note: true, occurredAt: true }
      }
    }
  });
  if (!shipment) reject(404, "Shipment not found. Check the tracking ID and try again.");
  let route = null;
  let routeError = null;
  try {
    route = await getRoute(
      { latitude: shipment.pickupLatitude, longitude: shipment.pickupLongitude },
      { latitude: shipment.dropoffLatitude, longitude: shipment.dropoffLongitude }
    );
  } catch (error) {
    routeError = "Route provider is unavailable. Shipment status is still current.";
    console.error(`Unable to retrieve route for ${trackingId}: ${error.message}`);
  }
  let location = null;
  if (shipment.driverId) {
    const rawLocation = await locationCache.get(`driver-location:${shipment.driverId}`);
    if (rawLocation) {
      try {
        location = JSON.parse(rawLocation);
      } catch (error) {
        console.error(`Invalid cached location for shipment ${trackingId}: ${error.message}`);
      }
    }
    if (!location) {
      const log = await prisma.locationLog.findFirst({
        where: { shipmentId: shipment.id },
        orderBy: { recordedAt: "desc" },
        select: { latitude: true, longitude: true, recordedAt: true, driverId: true }
      });
      location = log ? {
        latitude: log.latitude,
        longitude: log.longitude,
        recordedAt: log.recordedAt
      } : null;
    }
    if (location) {
      location = {
        latitude: location.latitude,
        longitude: location.longitude,
        recordedAt: location.recordedAt
      };
    }
  }
  response.json({
    shipment: {
      trackingId: shipment.trackingId,
      status: shipment.status,
      pickup: { address: shipment.pickupAddress, latitude: shipment.pickupLatitude, longitude: shipment.pickupLongitude },
      dropoff: { address: shipment.dropoffAddress, latitude: shipment.dropoffLatitude, longitude: shipment.dropoffLongitude },
      expectedDeliveryAt: shipment.expectedDeliveryAt,
      deliveredAt: shipment.deliveredAt,
      failureReason: shipment.failureReason,
      timeline: shipment.statusHistory
    },
    location,
    route,
    routeError
  });
}));

module.exports = router;
