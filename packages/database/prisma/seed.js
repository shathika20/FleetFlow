require("dotenv").config();

const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const password = process.env.SEED_DEMO_PASSWORD || "FleetFlowDemo!2026";
const adminEmail = process.env.SEED_ADMIN_EMAIL || "admin@fleetflow.local";
const activeStatuses = ["ASSIGNED", "PICKED_UP", "IN_TRANSIT"];
const statuses = [
  "ASSIGNED", "PICKED_UP", "IN_TRANSIT",
  "DELIVERED", "DELIVERED", "DELIVERED", "DELIVERED", "DELIVERED",
  "DELIVERED", "DELIVERED", "DELIVERED",
  "FAILED", "FAILED", "FAILED", "FAILED", "FAILED", "FAILED", "FAILED",
  "DELIVERED", "FAILED"
];
const locations = [
  { latitude: 37.7749, longitude: -122.4194 },
  { latitude: 37.8044, longitude: -122.2711 },
  { latitude: 37.6879, longitude: -122.4702 },
  { latitude: 37.8715, longitude: -122.273 },
  { latitude: 37.4419, longitude: -122.143 }
];

async function ensureUser({ name, email, role, passwordHash }) {
  return prisma.user.upsert({
    where: { email },
    update: { name, role, ...(passwordHash ? { passwordHash } : {}) },
    create: { name, email, role, passwordHash }
  });
}

async function main() {
  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await ensureUser({ name: "FleetFlow Admin", email: adminEmail.toLowerCase(), role: "ADMIN", passwordHash });
  const customers = await Promise.all([
    ensureUser({ name: "Maya Chen", email: "maya@fleetflow.local", role: "CUSTOMER", passwordHash }),
    ensureUser({ name: "Noah Williams", email: "noah@fleetflow.local", role: "CUSTOMER", passwordHash })
  ]);
  const driverNames = ["Jordan Lee", "Sam Rivera", "Alex Morgan", "Taylor Brooks", "Riley Patel"];
  const drivers = [];
  for (let index = 0; index < driverNames.length; index += 1) {
    const user = await ensureUser({
      name: driverNames[index],
      email: `driver${index + 1}@fleetflow.local`,
      role: "DRIVER",
      passwordHash
    });
    const driver = await prisma.driver.upsert({
      where: { userId: user.id },
      update: { licenseNumber: `FF-LIC-${index + 1}001`, phone: `+1415555010${index}` },
      create: {
        userId: user.id,
        licenseNumber: `FF-LIC-${index + 1}001`,
        phone: `+1415555010${index}`
      }
    });
    drivers.push(driver);
  }

  const vehicleSpecs = [
    ["VAN-204", "Ford", "Transit", 1200],
    ["TRK-118", "Mercedes-Benz", "Sprinter", 1800],
    ["VAN-090", "Ram", "ProMaster", 1400],
    ["TRK-207", "Chevrolet", "Express", 1600],
    ["VAN-315", "Ford", "E-Transit", 1000]
  ];
  const vehicles = [];
  for (const [registration, make, model, capacityKg] of vehicleSpecs) {
    vehicles.push(await prisma.vehicle.upsert({
      where: { registration },
      update: { make, model, capacityKg },
      create: { registration, make, model, capacityKg }
    }));
  }

  const warehouseSpecs = [
    ["Oakland Central Warehouse", "1200 7th Street, Oakland, CA", 37.8044, -122.2711],
    ["San Francisco North Warehouse", "800 Marina Boulevard, San Francisco, CA", 37.8041, -122.4366],
    ["South Bay Distribution Hub", "1700 Embarcadero Road, Palo Alto, CA", 37.4419, -122.143]
  ];
  const warehouses = [];
  for (const [name, address, latitude, longitude] of warehouseSpecs) {
    const existing = await prisma.warehouse.findFirst({ where: { name } });
    warehouses.push(existing
      ? await prisma.warehouse.update({ where: { id: existing.id }, data: { address, latitude, longitude } })
      : await prisma.warehouse.create({ data: { name, address, latitude, longitude } }));
  }

  const now = new Date();
  const shipmentRecords = [];
  for (let index = 0; index < 20; index += 1) {
    const status = statuses[index];
    const customer = customers[index % customers.length];
    const driver = drivers[index % drivers.length];
    const vehicle = vehicles[index % vehicles.length];
    const pickup = locations[index % locations.length];
    const dropoff = locations[(index + 1) % locations.length];
    const createdAt = new Date(now.getTime() - (20 - index) * 86400000);
    const expectedDeliveryAt = new Date(createdAt.getTime() + 2 * 86400000);
    const deliveredAt = status === "DELIVERED"
      ? new Date(expectedDeliveryAt.getTime() - (index % 2 ? 2 : -1) * 3600000)
      : null;
    const trackingId = `FF-${String(900001 + index).padStart(6, "0")}`;
    const shipment = await prisma.shipment.upsert({
      where: { trackingId },
      update: {
        status,
        senderName: "FleetFlow Demo Sender",
        senderPhone: "+14155550100",
        customerName: customer.name,
        customerEmail: customer.email,
        customerPhone: "+14155550111",
        weightKg: 8 + index,
        customerUserId: customer.id,
        driverId: driver.id,
        vehicleId: vehicle.id,
        pickupWarehouseId: warehouses[index % warehouses.length].id,
        pickupAddress: `${120 + index} Demo Street, Oakland, CA`,
        pickupLatitude: pickup.latitude,
        pickupLongitude: pickup.longitude,
        dropoffAddress: `${40 + index} Delivery Avenue, San Francisco, CA`,
        dropoffLatitude: dropoff.latitude,
        dropoffLongitude: dropoff.longitude,
        expectedDeliveryAt,
        pickedUpAt: ["PICKED_UP", "IN_TRANSIT", "DELIVERED"].includes(status) ? new Date(createdAt.getTime() + 3600000) : null,
        deliveredAt,
        failureReason: status === "FAILED" ? "Recipient unavailable at delivery address." : null
      },
      create: {
        trackingId,
        status,
        senderName: "FleetFlow Demo Sender",
        senderPhone: "+14155550100",
        customerName: customer.name,
        customerEmail: customer.email,
        customerPhone: "+14155550111",
        weightKg: 8 + index,
        customerUserId: customer.id,
        driverId: driver.id,
        vehicleId: vehicle.id,
        pickupWarehouseId: warehouses[index % warehouses.length].id,
        pickupAddress: `${120 + index} Demo Street, Oakland, CA`,
        pickupLatitude: pickup.latitude,
        pickupLongitude: pickup.longitude,
        dropoffAddress: `${40 + index} Delivery Avenue, San Francisco, CA`,
        dropoffLatitude: dropoff.latitude,
        dropoffLongitude: dropoff.longitude,
        expectedDeliveryAt,
        pickedUpAt: ["PICKED_UP", "IN_TRANSIT", "DELIVERED"].includes(status) ? new Date(createdAt.getTime() + 3600000) : null,
        deliveredAt,
        failureReason: status === "FAILED" ? "Recipient unavailable at delivery address." : null,
        createdAt
      }
    });
    await prisma.statusHistory.deleteMany({ where: { shipmentId: shipment.id } });
    const historyStatuses = status === "PICKED_UP"
      ? ["ASSIGNED", "PICKED_UP"]
      : status === "IN_TRANSIT" || status === "DELIVERED"
        ? ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", ...(status === "DELIVERED" ? ["DELIVERED"] : [])]
        : status === "FAILED"
          ? ["ASSIGNED", "FAILED"]
          : ["ASSIGNED"];
    for (let historyIndex = 0; historyIndex < historyStatuses.length; historyIndex += 1) {
      const historyStatus = historyStatuses[historyIndex];
      const occurredAt = historyStatus === "ASSIGNED"
        ? createdAt
        : historyStatus === "DELIVERED"
          ? deliveredAt
          : historyStatus === "FAILED"
            ? new Date(createdAt.getTime() + 2 * 3600000)
            : new Date(createdAt.getTime() + historyIndex * 3600000);
      await prisma.statusHistory.create({
        data: {
          shipmentId: shipment.id,
          changedByUserId: historyStatus === "ASSIGNED" ? admin.id : driver.userId,
          status: historyStatus,
          note: historyStatus === "ASSIGNED"
            ? "Demo shipment assigned."
            : historyStatus === "FAILED"
              ? "Recipient unavailable at delivery address."
              : null,
          occurredAt
        }
      });
    }
    shipmentRecords.push(shipment);
  }

  const activeShipments = shipmentRecords.filter((shipment) => activeStatuses.includes(shipment.status));
  const busyDriverIds = new Set(activeShipments.map((shipment) => shipment.driverId));
  const busyVehicleIds = new Set(activeShipments.map((shipment) => shipment.vehicleId));
  await Promise.all(drivers.map((driver) =>
    prisma.driver.update({
      where: { id: driver.id },
      data: { availability: busyDriverIds.has(driver.id) ? "ON_DELIVERY" : "AVAILABLE" }
    })
  ));
  await Promise.all(vehicles.map((vehicle) =>
    prisma.vehicle.update({
      where: { id: vehicle.id },
      data: { status: busyVehicleIds.has(vehicle.id) ? "IN_USE" : "AVAILABLE" }
    })
  ));
  for (const shipment of activeShipments) {
    await prisma.locationLog.deleteMany({ where: { shipmentId: shipment.id } });
    const location = locations[shipmentRecords.indexOf(shipment) % locations.length];
    await prisma.locationLog.create({
      data: {
        driverId: shipment.driverId,
        shipmentId: shipment.id,
        latitude: location.latitude,
        longitude: location.longitude,
        recordedAt: now
      }
    });
  }

  console.log("FleetFlow demo seed completed:");
  console.log(`  Admin: ${admin.email}`);
  console.log("  Drivers: driver1@fleetflow.local through driver5@fleetflow.local");
  console.log("  Customers: maya@fleetflow.local, noah@fleetflow.local");
  console.log(`  Shared demo password: ${password}`);
  console.log("  Demo tracking IDs: FF-900001 through FF-900020");
}

main()
  .catch((error) => {
    console.error("FleetFlow database seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
