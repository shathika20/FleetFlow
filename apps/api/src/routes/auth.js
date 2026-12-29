const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Prisma } = require("@prisma/client");
const { z } = require("zod");
const prisma = require("../db");
const { requireAuth } = require("../middleware/auth");
const { reject } = require("../utils/http");

const router = express.Router();
const cookieName = "fleetflow_token";
const passwordSchema = z.string()
  .min(8, "Password must be at least 8 characters.")
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be no more than 72 bytes.");
const credentialsSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: passwordSchema
}).strict();
const loginSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: passwordSchema
}).strict();

function parse(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) reject(400, result.error.issues[0]?.message || "Invalid request.");
  return result.data;
}

function tokenFor(user) {
  return jwt.sign(
    { sub: user.id, role: user.role },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "1d" }
  );
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    path: "/",
    maxAge: 24 * 60 * 60 * 1000
  };
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

function respondWithSession(response, user, status = 200) {
  response.cookie(cookieName, tokenFor(user), cookieOptions());
  return response.status(status).json({ user: publicUser(user) });
}

async function createUser({ name, email, password, role }, database = prisma) {
  return database.user.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role
    }
  });
}

router.post("/register", async (request, response, next) => {
  let credentials;
  try {
    credentials = parse(credentialsSchema, request.body);
    const user = await createUser({ ...credentials, role: "CUSTOMER" });
    return respondWithSession(response, user, 201);
  } catch (error) {
    if (error.code === "P2002") {
      return response.status(409).json({ error: "An account with that email already exists." });
    }
    return next(error);
  }
});

router.post("/bootstrap-admin", async (request, response, next) => {
  const setupKey = process.env.ADMIN_SETUP_KEY;
  const providedKey = request.get("x-admin-setup-key");

  if (!setupKey) {
    return response.status(503).json({ error: "Admin setup is not configured." });
  }
  if (
    typeof providedKey !== "string" ||
    Buffer.byteLength(providedKey) !== Buffer.byteLength(setupKey) ||
    !crypto.timingSafeEqual(Buffer.from(providedKey), Buffer.from(setupKey))
  ) {
    return response.status(401).json({ error: "Invalid admin setup key." });
  }

  let credentials;
  try {
    credentials = parse(credentialsSchema, request.body);
    const user = await prisma.$transaction(async (transaction) => {
      const adminCount = await transaction.user.count({ where: { role: "ADMIN" } });
      if (adminCount > 0) reject(409, "An administrator account already exists.");
      return createUser({ ...credentials, role: "ADMIN" }, transaction);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return respondWithSession(response, user, 201);
  } catch (error) {
    if (error.code === "P2002") {
      return response.status(409).json({ error: "An account with that email already exists." });
    }
    if (error.code === "P2034") {
      return response.status(409).json({ error: "An administrator account already exists." });
    }
    return next(error);
  }
});

router.post("/login", async (request, response, next) => {
  try {
    const credentials = parse(loginSchema, request.body);
    const user = await prisma.user.findUnique({ where: { email: credentials.email } });
    const passwordMatches = user
      ? await bcrypt.compare(credentials.password, user.passwordHash)
      : false;

    if (!passwordMatches) {
      return response.status(401).json({ error: "Email or password is incorrect." });
    }
    return respondWithSession(response, user);
  } catch (error) {
    return next(error);
  }
});

router.post("/logout", (_request, response) => {
  response.clearCookie(cookieName, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    path: "/"
  });
  response.status(204).end();
});

router.get("/me", requireAuth, async (request, response, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: request.auth.sub },
      select: { id: true, name: true, email: true, role: true }
    });
    if (!user) {
      response.clearCookie(cookieName, cookieOptions());
      return response.status(401).json({ error: "Account no longer exists." });
    }
    return response.json({ user });
  } catch (error) {
    return next(error);
  }
});

module.exports = { router, cookieName };
