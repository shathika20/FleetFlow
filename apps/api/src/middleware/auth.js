const jwt = require("jsonwebtoken");

function requireAuth(request, response, next) {
  const token = request.cookies?.fleetflow_token;

  if (!token) {
    return response.status(401).json({ error: "Authentication required." });
  }

  try {
    request.auth = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"]
    });
    return next();
  } catch (_error) {
    return response.status(401).json({ error: "Invalid or expired token." });
  }
}

function requireRole(...roles) {
  return (request, response, next) => {
    if (!request.auth) {
      return response.status(401).json({ error: "Authentication required." });
    }

    if (!roles.includes(request.auth.role)) {
      return response.status(403).json({ error: "You do not have access to this resource." });
    }

    return next();
  };
}

module.exports = { requireAuth, requireRole };
