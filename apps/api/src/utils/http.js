const { z } = require("zod");

function asyncRoute(handler) {
  return (request, response, next) => {
    Promise.resolve(handler(request, response)).catch(next);
  };
}

function reject(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function requiredText(value, label, maxLength = 200) {
  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > maxLength) {
    reject(400, `${label} is required and must be at most ${maxLength} characters.`);
  }
  return value.trim();
}

function optionalText(value, label, maxLength = 200) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > maxLength) {
    reject(400, `${label} must be at most ${maxLength} characters.`);
  }
  return value.trim();
}

function coordinate(value, label, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    reject(400, `${label} must be a number between ${min} and ${max}.`);
  }
  return value;
}

function enumValue(value, label, values) {
  if (!values.includes(value)) {
    reject(400, `${label} must be one of: ${values.join(", ")}.`);
  }
  return value;
}

function parseBody(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) reject(400, result.error.issues[0]?.message || "Invalid request.");
  return result.data;
}

function parseId(value, label = "ID") {
  const result = z.string().uuid().safeParse(value);
  if (!result.success) reject(400, `${label} is invalid.`);
  return result.data;
}

module.exports = {
  asyncRoute,
  reject,
  requiredText,
  optionalText,
  coordinate,
  enumValue,
  parseBody,
  parseId
};

