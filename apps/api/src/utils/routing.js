async function getRoute(from, to) {
  const baseUrl = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";
  const coordinates = `${from.longitude},${from.latitude};${to.longitude},${to.latitude}`;
  const url = `${baseUrl.replace(/\/$/, "")}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`;
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Route provider returned HTTP ${response.status}.`);
  const data = await response.json();
  const route = data.routes?.[0];
  if (data.code !== "Ok" || !route) throw new Error("Route provider did not return a route.");
  return {
    coordinates: route.geometry.coordinates.map(([longitude, latitude]) => [latitude, longitude]),
    distanceMeters: route.distance,
    durationSeconds: route.duration
  };
}

module.exports = { getRoute };
