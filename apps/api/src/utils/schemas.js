const { z } = require("zod");

const text = (label, max = 200) =>
  z.string({ required_error: `${label} is required.` }).trim().min(1, `${label} is required.`).max(max);
const optionalText = (max = 200) =>
  z.preprocess((value) => value === "" ? null : value, z.string().trim().max(max).nullable().optional());
const email = z.string().trim().email().transform((value) => value.toLowerCase());
const optionalEmail = z.preprocess(
  (value) => value === "" ? null : value,
  z.string().trim().email().transform((value) => value.toLowerCase()).nullable().optional()
);
const phone = optionalText(40);
const latitude = z.number().finite().min(-90).max(90);
const longitude = z.number().finite().min(-180).max(180);
const uuidOrNull = z.preprocess((value) => value === "" ? null : value, z.string().uuid().nullable().optional());
const dateOrNull = z.preprocess(
  (value) => value === "" || value === null ? null : value,
  z.coerce.date().nullable().optional()
);
const password = z.string().min(8).refine(
  (value) => Buffer.byteLength(value, "utf8") <= 72,
  "Password must be no more than 72 bytes."
);

const driverCreate = z.object({
  name: text("Name", 100),
  email,
  password,
  licenseNumber: text("License number", 80),
  phone
}).strict();
const driverUpdate = z.object({
  name: text("Name", 100).optional(),
  email: email.optional(),
  licenseNumber: text("License number", 80).optional(),
  phone,
  availability: z.enum(["AVAILABLE", "ON_DELIVERY", "OFF_DUTY"]).optional()
}).strict();
const vehicleCreate = z.object({
  registration: text("Registration", 30).transform((value) => value.toUpperCase()),
  make: text("Make", 80),
  model: text("Model", 80),
  capacityKg: z.number().finite().nonnegative().nullable().optional(),
  status: z.enum(["AVAILABLE", "IN_USE", "MAINTENANCE"]).optional()
}).strict();
const vehicleUpdate = vehicleCreate.partial();
const warehouseCreate = z.object({
  name: text("Name", 120),
  address: text("Address", 300),
  latitude,
  longitude
}).strict();
const warehouseUpdate = warehouseCreate.partial();
const shipmentCreate = z.object({
  senderName: text("Sender name", 100),
  senderPhone: phone,
  customerName: text("Receiver name", 100),
  customerEmail: optionalEmail,
  customerPhone: phone,
  weightKg: z.number().finite().positive().nullable().optional(),
  pickupWarehouseId: uuidOrNull,
  pickupAddress: text("Pickup address", 300),
  pickupLatitude: latitude,
  pickupLongitude: longitude,
  dropoffAddress: text("Drop-off address", 300),
  dropoffLatitude: latitude,
  dropoffLongitude: longitude,
  expectedDeliveryAt: dateOrNull,
  driverId: z.string().uuid(),
  vehicleId: z.string().uuid()
}).strict();
const shipmentStatus = z.object({
  status: z.enum(["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "FAILED"]),
  failureReason: optionalText(500)
}).strict();
const location = z.object({
  latitude,
  longitude
}).strict();
const shipmentQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(120).default(""),
  status: z.enum(["ALL", "ASSIGNED", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "FAILED"]).default("ALL")
}).strict();
const analyticsQuery = z.object({
  days: z.coerce.number().int().refine((value) => [7, 30, 90].includes(value)).default(7)
}).strict();
const trackingId = z.string().regex(/^FF-\d{6}$/, "Tracking ID must look like FF-582901.");

module.exports = {
  driverCreate,
  driverUpdate,
  vehicleCreate,
  vehicleUpdate,
  warehouseCreate,
  warehouseUpdate,
  shipmentCreate,
  shipmentStatus,
  location,
  shipmentQuery,
  analyticsQuery,
  trackingId
};
