const bcrypt = require("bcryptjs");
const express = require("express");
const prisma = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");
const { asyncRoute, reject, parseBody, parseId } = require("../utils/http");
const { ACTIVE_SHIPMENT_STATUSES, SHIPMENT_TRANSITIONS } = require("../utils/shipment");
const schemas = require("../utils/schemas");
const locationCache = require("../cache");
const { getRoute } = require("../utils/routing");

const router = express.Router();
const driverInclude = {
  user: { select: { id: true, name: true, email: true } },
  _count: { select: { shipments: true } }
};

router.use(requireAuth, requireRole("ADMIN"));

router.get("/dashboard", asyncRoute(async (_request, response) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [totalShipments, activeShipments, deliveredShipments, availableDrivers, availableVehicles, deliveredToday, delayedShipments, failedShipments] = await Promise.all([
    prisma.shipment.count(),
    prisma.shipment.count({ where: { status: { in: ACTIVE_SHIPMENT_STATUSES } } }),
    prisma.shipment.count({ where: { status: "DELIVERED" } }),
    prisma.driver.count({ where: { availability: "AVAILABLE" } }),
    prisma.vehicle.count({ where: { status: "AVAILABLE" } }),
    prisma.shipment.count({ where: { status: "DELIVERED", deliveredAt: { gte: today } } }),
    prisma.shipment.count({
      where: {
        status: { in: ACTIVE_SHIPMENT_STATUSES },
        expectedDeliveryAt: { lt: new Date() }
      }
    }),
    prisma.shipment.count({ where: { status: "FAILED" } })
  ]);
  response.json({
    totalShipments,
    activeShipments,
    deliveredShipments,
    deliveredToday,
    delayedShipments,
    failedShipments,
    availableDrivers,
    availableVehicles
  });
}));

router.get("/drivers", asyncRoute(async (_request, response) => {
  const drivers = await prisma.driver.findMany({
    include: driverInclude,
    orderBy: { createdAt: "desc" }
  });
  response.json({ drivers });
}));

router.post("/drivers", asyncRoute(async (request, response) => {
  const { name, email, password, licenseNumber, phone } = parseBody(schemas.driverCreate, request.body);
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: "DRIVER",
      driver: { create: { licenseNumber, phone } }
    },
    select: { id: true }
  });
  const driver = await prisma.driver.findUnique({
    where: { userId: user.id },
    include: driverInclude
  });
  response.status(201).json({ driver });
}));

router.patch("/drivers/:id", asyncRoute(async (request, response) => {
  const id = parseId(request.params.id, "Driver ID");
  const body = parseBody(schemas.driverUpdate, request.body);
  if (!Object.keys(body).length) reject(400, "Provide at least one driver field to update.");
  const data = {};
  const userData = {};
  if (body.licenseNumber !== undefined) data.licenseNumber = body.licenseNumber;
  if (body.phone !== undefined) data.phone = body.phone;
  if (body.availability !== undefined) {
    data.availability = body.availability;
    if (body.availability !== "ON_DELIVERY") {
      const active = await prisma.shipment.count({
        where: { driverId: id, status: { in: ACTIVE_SHIPMENT_STATUSES } }
      });
      if (active > 0) reject(409, "A driver with an active shipment cannot be taken off delivery.");
    }
  }
  if (body.name !== undefined) userData.name = body.name;
  if (body.email !== undefined) userData.email = body.email;
  const driver = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.driver.update({
      where: { id },
      data,
      include: { user: { select: { id: true } } }
    });
    if (Object.keys(userData).length) {
      await transaction.user.update({ where: { id: updated.user.id }, data: userData });
    }
    return transaction.driver.findUnique({
      where: { id },
      include: driverInclude
    });
  });
  response.json({ driver });
}));

router.delete("/drivers/:id", asyncRoute(async (request, response) => {
  const id = parseId(request.params.id, "Driver ID");
  const driver = await prisma.driver.findUnique({
    where: { id },
    select: { userId: true }
  });
  if (!driver) reject(404, "Driver not found.");
  const active = await prisma.shipment.count({
    where: { driverId: id, status: { in: ACTIVE_SHIPMENT_STATUSES } }
  });
  if (active) reject(409, "Reassign this driver's active shipments before deleting the driver.");
  await prisma.user.delete({ where: { id: driver.userId } });
  response.status(204).end();
}));

router.get("/vehicles", asyncRoute(async (_request, response) => {
  const vehicles = await prisma.vehicle.findMany({ orderBy: { createdAt: "desc" } });
  response.json({ vehicles });
}));

router.post("/vehicles", asyncRoute(async (request, response) => {
  const data = parseBody(schemas.vehicleCreate, request.body);
  const vehicle = await prisma.vehicle.create({ data });
  response.status(201).json({ vehicle });
}));

router.patch("/vehicles/:id", asyncRoute(async (request, response) => {
  const id = parseId(request.params.id, "Vehicle ID");
  const data = parseBody(schemas.vehicleUpdate, request.body);
  if (!Object.keys(data).length) reject(400, "Provide at least one vehicle field to update.");
  if (data.status && data.status !== "IN_USE") {
    const active = await prisma.shipment.count({
      where: { vehicleId: id, status: { in: ACTIVE_SHIPMENT_STATUSES } }
    });
    if (active) reject(409, "A vehicle with an active shipment cannot be taken out of use.");
  }
  const vehicle = await prisma.vehicle.update({ where: { id }, data });
  response.json({ vehicle });
}));

router.delete("/vehicles/:id", asyncRoute(async (request, response) => {
  const id = parseId(request.params.id, "Vehicle ID");
  const active = await prisma.shipment.count({
    where: { vehicleId: id, status: { in: ACTIVE_SHIPMENT_STATUSES } }
  });
  if (active) reject(409, "Reassign this vehicle's active shipment before deleting it.");
  await prisma.vehicle.delete({ where: { id } });
  response.status(204).end();
}));

router.get("/warehouses", asyncRoute(async (_request, response) => {
  const warehouses = await prisma.warehouse.findMany({ orderBy: { name: "asc" } });
  response.json({ warehouses });
}));

router.post("/warehouses", asyncRoute(async (request, response) => {
  const data = parseBody(schemas.warehouseCreate, request.body);
  const warehouse = await prisma.warehouse.create({ data });
  response.status(201).json({ warehouse });
}));

router.patch("/warehouses/:id", asyncRoute(async (request, response) => {
  const id = parseId(request.params.id, "Warehouse ID");
  const data = parseBody(schemas.warehouseUpdate, request.body);
  if (!Object.keys(data).length) reject(400, "Provide at least one warehouse field to update.");
  const warehouse = await prisma.warehouse.update({
    where: { id },
    data
  });
  response.json({ warehouse });
}));

router.delete("/warehouses/:id", asyncRoute(async (request, response) => {
  const id = parseId(request.params.id, "Warehouse ID");
  await prisma.warehouse.delete({ where: { id } });
  response.status(204).end();
}));

router.get("/shipments", asyncRoute(async (request, response) => {
  const query = parseBody(schemas.shipmentQuery, request.query);
  const where = {
    ...(query.status === "ALL" ? {} : { status: query.status }),
    ...(query.search ? {
      OR: [
        { trackingId: { contains: query.search, mode: "insensitive" } },
        { customerName: { contains: query.search, mode: "insensitive" } },
        { pickupAddress: { contains: query.search, mode: "insensitive" } },
        { dropoffAddress: { contains: query.search, mode: "insensitive" } }
      ]
    } : {})
  };
  const [total, shipments] = await Promise.all([
    prisma.shipment.count({ where }),
    prisma.shipment.findMany({
    include: {
      driver: { include: { user: { select: { name: true, email: true } } } },
      vehicle: true
    },
    orderBy: { createdAt: "desc" },
    skip: (query.page - 1) * query.pageSize,
    take: query.pageSize,
    where
    })
  ]);
  response.json({
    shipments,
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.ceil(total / query.pageSize)
  });
}));

router.post("/shipments", asyncRoute(async (request, response) => {
  const {
    senderName, senderPhone, customerName, customerEmail, customerPhone, weightKg,
    pickupWarehouseId, pickupAddress, pickupLatitude, pickupLongitude,
    dropoffAddress, dropoffLatitude, dropoffLongitude, expectedDeliveryAt, driverId, vehicleId
  } = parseBody(schemas.shipmentCreate, request.body);
  const shipmentData = {
    senderName, senderPhone, customerName, customerEmail, customerPhone, weightKg,
    pickupWarehouseId, pickupAddress, pickupLatitude, pickupLongitude,
    dropoffAddress, dropoffLatitude, dropoffLongitude, expectedDeliveryAt,
    driverId, vehicleId
  };
  if (shipmentData.customerEmail) {
    const customer = await prisma.user.findUnique({
      where: { email: shipmentData.customerEmail },
      select: { id: true, role: true }
    });
    if (customer && customer.role !== "CUSTOMER") {
      reject(409, "That email belongs to an account that cannot be assigned as a customer.");
    }
    shipmentData.customerUserId = customer?.id || null;
  }
  const shipment = await prisma.$transaction(async (transaction) => {
    const driver = await transaction.driver.updateMany({
      where: { id: driverId, availability: "AVAILABLE" },
      data: { availability: "ON_DELIVERY" }
    });
    if (driver.count !== 1) reject(409, "Selected driver is unavailable or does not exist.");
    const vehicleRecord = await transaction.vehicle.findUnique({
      where: { id: vehicleId },
      select: { status: true, capacityKg: true }
    });
    if (!vehicleRecord || vehicleRecord.status !== "AVAILABLE") {
      reject(409, "Selected vehicle is unavailable or does not exist.");
    }
    if (weightKg && vehicleRecord.capacityKg !== null && weightKg > vehicleRecord.capacityKg) {
      reject(409, "Shipment weight exceeds the selected vehicle's capacity.");
    }
    const vehicle = await transaction.vehicle.updateMany({
      where: { id: vehicleId, status: "AVAILABLE" },
      data: { status: "IN_USE" }
    });
    if (vehicle.count !== 1) reject(409, "Selected vehicle is unavailable or does not exist.");
    const sequence = await transaction.trackingSequence.create({ data: {} });
    const shipment = await transaction.shipment.create({
      data: { ...shipmentData, trackingId: `FF-${String(sequence.id).padStart(6, "0")}` },
      include: {
        driver: { include: { user: { select: { name: true } } } },
        vehicle: true
      }
    });
    await transaction.statusHistory.create({
      data: {
        shipmentId: shipment.id,
        changedByUserId: request.auth.sub,
        status: "ASSIGNED",
        note: "Shipment created and assigned."
      }
    });
    return shipment;
  });
  const io = request.app.get("io");
  if (io) {
    io.to(`driver:${driverId}`).emit("driver:shipment-assigned", { id: shipment.id, trackingId: shipment.trackingId });
    io.to("fleet:admin").emit("shipment:update", shipment);
  }
  response.status(201).json({ shipment });
}));

router.patch("/shipments/:id/status", asyncRoute(async (request, response) => {
  const id = parseId(request.params.id, "Shipment ID");
  const { status, failureReason } = parseBody(schemas.shipmentStatus, request.body);
  if (status === "FAILED" && !failureReason) reject(400, "Failure reason is required.");
  const shipment = await prisma.shipment.findUnique({
    where: { id },
    include: { driver: true, vehicle: true }
  });
  if (!shipment) reject(404, "Shipment not found.");
  if (!SHIPMENT_TRANSITIONS[shipment.status].includes(status)) {
    reject(409, `Cannot change shipment from ${shipment.status} to ${status}.`);
  }

  const updated = await prisma.$transaction(async (transaction) => {
    const result = await transaction.shipment.updateMany({
      where: { id: shipment.id, status: shipment.status },
      data: {
        status,
        ...(status === "PICKED_UP" ? { pickedUpAt: new Date() } : {}),
        ...(status === "DELIVERED" ? { deliveredAt: new Date() } : {}),
        ...(status === "FAILED" ? { failureReason } : {})
      }
    });
    if (result.count !== 1) reject(409, "Shipment status changed during this request. Refresh and try again.");
    await transaction.statusHistory.create({
      data: {
        shipmentId: shipment.id,
        changedByUserId: request.auth.sub,
        status,
        note: status === "FAILED" ? failureReason : null
      }
    });
    if (status === "DELIVERED" || status === "FAILED") {
      if (shipment.driverId) {
        const remainingDriverWork = await transaction.shipment.count({
          where: {
            driverId: shipment.driverId,
            id: { not: shipment.id },
            status: { in: ACTIVE_SHIPMENT_STATUSES }
          }
        });
        if (!remainingDriverWork) {
          await transaction.driver.update({ where: { id: shipment.driverId }, data: { availability: "AVAILABLE" } });
        }
      }
      if (shipment.vehicleId) {
        const remainingVehicleWork = await transaction.shipment.count({
          where: {
            vehicleId: shipment.vehicleId,
            id: { not: shipment.id },
            status: { in: ACTIVE_SHIPMENT_STATUSES }
          }
        });
        if (!remainingVehicleWork) {
          await transaction.vehicle.update({ where: { id: shipment.vehicleId }, data: { status: "AVAILABLE" } });
        }
      }
    }
    return transaction.shipment.findUnique({ where: { id: shipment.id } });
  });
  const io = request.app.get("io");
  if (io) {
    const publicUpdate = {
      trackingId: updated.trackingId,
      status: updated.status,
      failureReason: updated.failureReason,
      updatedAt: updated.updatedAt
    };
    io.to(`shipment:${updated.id}`).emit("shipment:update", publicUpdate);
    io.to("fleet:admin").emit("shipment:update", updated);
    if (shipment.driverId) io.to(`driver:${shipment.driverId}`).emit("shipment:update", updated);
  }
  response.json({ shipment: updated });
}));

router.delete("/shipments/:id", asyncRoute(async (request, response) => {
  const id = parseId(request.params.id, "Shipment ID");
  const shipment = await prisma.shipment.findUnique({ where: { id } });
  if (!shipment) reject(404, "Shipment not found.");
  await prisma.$transaction(async (transaction) => {
    await transaction.shipment.delete({ where: { id: shipment.id } });
    if (ACTIVE_SHIPMENT_STATUSES.includes(shipment.status)) {
      if (shipment.driverId) {
        const remaining = await transaction.shipment.count({
          where: { driverId: shipment.driverId, id: { not: shipment.id }, status: { in: ACTIVE_SHIPMENT_STATUSES } }
        });
        if (!remaining) await transaction.driver.update({ where: { id: shipment.driverId }, data: { availability: "AVAILABLE" } });
      }
      if (shipment.vehicleId) {
        const remaining = await transaction.shipment.count({
          where: { vehicleId: shipment.vehicleId, id: { not: shipment.id }, status: { in: ACTIVE_SHIPMENT_STATUSES } }
        });
        if (!remaining) await transaction.vehicle.update({ where: { id: shipment.vehicleId }, data: { status: "AVAILABLE" } });
      }
    }
  });
  response.status(204).end();
}));

router.get("/live-locations", asyncRoute(async (_request, response) => {
  const shipments = await prisma.shipment.findMany({
    where: { status: { in: ACTIVE_SHIPMENT_STATUSES }, driverId: { not: null } },
    include: { driver: { include: { user: { select: { name: true } } } } },
    orderBy: { updatedAt: "desc" }
  });
  const byDriver = new Map();
  for (const shipment of shipments) {
    if (!byDriver.has(shipment.driverId)) byDriver.set(shipment.driverId, shipment);
  }
  const drivers = await Promise.all([...byDriver.values()].map(async (shipment) => {
    const rawLocation = await locationCache.get(`driver-location:${shipment.driverId}`);
    let location = null;
    let route = null;
    let routeError = null;
    if (rawLocation) {
      try {
        location = JSON.parse(rawLocation);
      } catch (error) {
        console.error(`Invalid cached location for driver ${shipment.driverId}: ${error.message}`);
      }
    }
    try {
      route = await getRoute(
        { latitude: shipment.pickupLatitude, longitude: shipment.pickupLongitude },
        { latitude: shipment.dropoffLatitude, longitude: shipment.dropoffLongitude }
      );
    } catch (error) {
      routeError = "Route provider is unavailable.";
      console.error(`Unable to retrieve route for ${shipment.trackingId}: ${error.message}`);
    }
    return {
      driverId: shipment.driverId,
      driverName: shipment.driver.user.name,
      location,
      route,
      routeError,
      shipment: {
        trackingId: shipment.trackingId,
        status: shipment.status,
        pickup: { latitude: shipment.pickupLatitude, longitude: shipment.pickupLongitude },
        dropoff: { latitude: shipment.dropoffLatitude, longitude: shipment.dropoffLongitude }
      }
    };
  }));
  response.json({ drivers });
}));

module.exports = router;
