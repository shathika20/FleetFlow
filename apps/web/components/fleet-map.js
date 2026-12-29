"use client";

import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from "react-leaflet";

const defaultCenter = [37.789, -122.35];

function point(latitude, longitude) {
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? [latitude, longitude] : null;
}

function MapCenter({ center }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, map.getZoom(), { animate: false });
  }, [center, map]);
  return null;
}

export default function FleetMap({ drivers = [], warehouses = [], route = null, pickup = null, dropoff = null, liveLocation = null }) {
  const livePoint = liveLocation && point(liveLocation.latitude, liveLocation.longitude);
  const pickupPoint = pickup && point(pickup.latitude, pickup.longitude);
  const dropoffPoint = dropoff && point(dropoff.latitude, dropoff.longitude);
  const driverPoints = drivers.map((driver) => ({
    ...driver,
    point: driver.location && point(driver.location.latitude, driver.location.longitude)
  })).filter((driver) => driver.point);
  const warehousePoints = warehouses.map((warehouse) => ({
    ...warehouse,
    point: point(warehouse.latitude, warehouse.longitude)
  })).filter((warehouse) => warehouse.point);
  const routePoint = route?.coordinates?.[0] || drivers.find((driver) => driver.route?.coordinates?.length)?.route.coordinates[0];
  const center = livePoint || pickupPoint || routePoint || driverPoints[0]?.point || warehousePoints[0]?.point || defaultCenter;

  return (
    <MapContainer center={center} zoom={11} scrollWheelZoom={false} className="fleet-leaflet-map">
      <MapCenter center={center} />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {route?.coordinates?.length > 1 && <Polyline positions={route.coordinates} pathOptions={{ color: "#23835c", weight: 4, opacity: 0.8 }} />}
      {drivers.map((driver) => driver.route?.coordinates?.length > 1 && (
        <Polyline key={`route-${driver.driverId}`} positions={driver.route.coordinates} pathOptions={{ color: "#23835c", weight: 3, opacity: 0.65 }} />
      ))}
      {warehousePoints.map((warehouse) => (
        <CircleMarker key={warehouse.id || warehouse.name} center={warehouse.point} radius={7} pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#16805e", fillOpacity: 1 }}>
          <Popup>{warehouse.name}</Popup>
        </CircleMarker>
      ))}
      {driverPoints.map((driver) => (
        <CircleMarker key={driver.driverId} center={driver.point} radius={7} pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#4b82c4", fillOpacity: 1 }}>
          <Popup>{driver.driverName}{driver.shipment?.trackingId ? ` · ${driver.shipment.trackingId}` : ""}</Popup>
        </CircleMarker>
      ))}
      {pickupPoint && <CircleMarker center={pickupPoint} radius={8} pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#16805e", fillOpacity: 1 }}><Popup>Pickup: {pickup.address}</Popup></CircleMarker>}
      {dropoffPoint && <CircleMarker center={dropoffPoint} radius={8} pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#ca9850", fillOpacity: 1 }}><Popup>Destination: {dropoff.address}</Popup></CircleMarker>}
      {livePoint && <CircleMarker center={livePoint} radius={8} pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#236eab", fillOpacity: 1 }}><Popup>Driver live location</Popup></CircleMarker>}
    </MapContainer>
  );
}
