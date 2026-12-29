const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../../.env") });

const http = require("http");
const jwt = require("jsonwebtoken");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const express = require("express");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { Server } = require("socket.io");
const { trackingId: trackingIdSchema } = require("./utils/schemas");
const { router: authRouter } = require("./routes/auth");
const { cookieName } = require("./routes/auth");
const adminRouter = require("./routes/admin");
const driverRouter = require("./routes/driver");
const customerRouter = require("./routes/customer");
const trackingRouter = require("./routes/tracking");
const analyticsRouter = require("./routes/analytics");
const { requireAuth, requireRole } = require("./middleware/auth");
const prisma = require("./db");
const locationCache = require("./cache");

const app = express();
const port = Number(process.env.API_PORT || process.env.PORT) || 4000;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be set to a secret of at least 32 characters.");
}
if (process.env.ADMIN_SETUP_KEY && process.env.ADMIN_SETUP_KEY.length < 32) {
  throw new Error("ADMIN_SETUP_KEY must contain at least 32 characters when configured.");
}

app.use(cors({
  origin: process.env.WEB_ORIGIN || "http://localhost:3000",
  credentials: true
}));
app.use((request, response, next) => {
  const origin = request.get("origin");
  if (origin && origin !== (process.env.WEB_ORIGIN || "http://localhost:3000")) {
    return response.status(403).json({ error: "This website is not allowed to use the API." });
  }
  return next();
});
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());

app.get("/health", (_request, response) => {
  response.json({ status: "ok", service: "fleetflow-api" });
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Try again in 15 minutes." }
});

app.use("/api/auth", (request, response, next) => {
  if (request.method === "POST" && request.path === "/login") return loginLimiter(request, response, next);
  return next();
}, authRouter);
app.use("/api/admin", adminRouter);
app.use("/api/driver", driverRouter);
app.use("/api/customer", customerRouter);
app.use("/api/track", trackingRouter);
app.use("/api/admin/analytics", analyticsRouter);

app.get("/api/admin/access", requireAuth, requireRole("ADMIN"), (_request, response) => {
  response.json({ message: "Admin access granted." });
});

app.use((error, _request, response, _next) => {
  if (!error.status) console.error(error);
  const knownDatabaseErrors = {
    P2002: [409, "A record with one of those values already exists."],
    P2003: [409, "This record is still referenced by another record."],
    P2023: [400, "The supplied record ID is invalid."],
    P2025: [404, "The requested record was not found."],
    P2034: [409, "The record changed during this request. Please try again."]
  };
  const mappedError = knownDatabaseErrors[error.code];
  const status = error.status || (mappedError && mappedError[0]) || error.statusCode || 500;
  const message = error.status
    ? error.message
    : mappedError
      ? mappedError[1]
      : error.type === "entity.parse.failed"
        ? "Request body must be valid JSON."
        : error.type === "entity.too.large"
          ? "Request body is too large."
          : "An unexpected server error occurred.";
  response.status(status).json({ error: message });
});

if (require.main === module) {
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: process.env.WEB_ORIGIN || "http://localhost:3000",
      credentials: true
    },
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      callback(null, !origin || origin === (process.env.WEB_ORIGIN || "http://localhost:3000"));
    }
  });
  app.set("io", io);

  function tokenFromSocket(socket) {
    const cookieHeader = socket.handshake.headers.cookie || "";
    const cookie = cookieHeader.split(";").map((part) => part.trim())
      .find((part) => part.startsWith(`${cookieName}=`));
    if (!cookie) return null;
    try {
      return jwt.verify(decodeURIComponent(cookie.slice(cookieName.length + 1)), process.env.JWT_SECRET, {
        algorithms: ["HS256"]
      });
    } catch (_error) {
      return null;
    }
  }

  io.on("connection", (socket) => {
    socket.on("shipment:subscribe", async (trackingId, acknowledge = () => {}) => {
      if (typeof acknowledge !== "function") return;
      const parsedTrackingId = trackingIdSchema.safeParse(trackingId);
      if (!parsedTrackingId.success) {
        return acknowledge({ error: "Invalid tracking ID." });
      }
      try {
        const shipment = await prisma.shipment.findUnique({
          where: { trackingId: parsedTrackingId.data },
          select: { id: true }
        });
        if (!shipment) return acknowledge({ error: "Shipment not found." });
        const room = `shipment:${shipment.id}`;
        socket.data.shipmentRooms = socket.data.shipmentRooms || new Set();
        if (socket.data.shipmentRooms.size >= 100 && !socket.data.shipmentRooms.has(room)) {
          return acknowledge({ error: "Too many tracking subscriptions." });
        }
        socket.data.shipmentRooms.add(room);
        socket.join(room);
        return acknowledge({ ok: true });
      } catch (error) {
        console.error(`Socket tracking subscription failed: ${error.message}`);
        return acknowledge({ error: "Tracking updates are temporarily unavailable." });
      }
    });

    socket.on("driver:subscribe", async (acknowledge = () => {}) => {
      if (typeof acknowledge !== "function") return;
      const claims = tokenFromSocket(socket);
      if (!claims || claims.role !== "DRIVER") return acknowledge({ error: "Driver authentication required." });
      try {
        const driver = await prisma.driver.findUnique({
          where: { userId: claims.sub },
          select: { id: true }
        });
        if (!driver) return acknowledge({ error: "Driver profile not found." });
        const active = await prisma.shipment.findMany({
          where: { driverId: driver.id, status: { in: ["ASSIGNED", "PICKED_UP", "IN_TRANSIT"] } },
          select: { id: true }
        });
        active.forEach(({ id }) => socket.join(`shipment:${id}`));
        socket.data.driverId = driver.id;
        socket.join(`driver:${driver.id}`);
        return acknowledge({ ok: true });
      } catch (error) {
        console.error(`Socket driver subscription failed: ${error.message}`);
        return acknowledge({ error: "Driver updates are temporarily unavailable." });
      }
    });

    socket.on("fleet:subscribe", (acknowledge = () => {}) => {
      if (typeof acknowledge !== "function") return;
      const claims = tokenFromSocket(socket);
      if (!claims || claims.role !== "ADMIN") return acknowledge({ error: "Administrator authentication required." });
      socket.join("fleet:admin");
      return acknowledge({ ok: true });
    });
  });

  locationCache.connect().finally(() => {
    server.listen(port, () => {
      console.log(`FleetFlow API listening on http://localhost:${port}`);
    });
  });
}

module.exports = app;
