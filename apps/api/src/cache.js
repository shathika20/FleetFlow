const { createClient } = require("redis");

const client = createClient({
  url: process.env.REDIS_URL || "redis://localhost:6379",
  socket: {
    connectTimeout: 1500,
    reconnectStrategy: (retries) => retries < 2 ? Math.min(retries * 200, 500) : false
  }
});
const memory = new Map();
let redisAvailable = false;

function errorText(error) {
  return error.message || error.code || error.name || "unknown Redis error";
}

client.on("ready", () => {
  redisAvailable = true;
  console.log("Location cache: Redis");
});
client.on("end", () => {
  redisAvailable = false;
});
client.on("error", (error) => {
  redisAvailable = false;
  console.warn(`Redis unavailable; using in-memory location cache: ${errorText(error)}`);
});

async function connect() {
  try {
    await client.connect();
  } catch (error) {
    redisAvailable = false;
    console.warn(`Redis connection failed; using in-memory location cache: ${errorText(error)}`);
  }
}

async function get(key) {
  if (redisAvailable && client.isReady) {
    try {
      return await client.get(key);
    } catch (error) {
      redisAvailable = false;
      console.warn(`Redis read failed; using in-memory location cache: ${errorText(error)}`);
    }
  }
  const entry = memory.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memory.delete(key);
    return null;
  }
  return entry.value;
}

async function set(key, value, ttlSeconds = 600) {
  if (redisAvailable && client.isReady) {
    try {
      await client.set(key, value, { EX: ttlSeconds });
      return;
    } catch (error) {
      redisAvailable = false;
      console.warn(`Redis write failed; using in-memory location cache: ${errorText(error)}`);
    }
  }
  memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

async function getMany(keys) {
  return Promise.all(keys.map((key) => get(key)));
}

module.exports = { connect, get, set, getMany };
