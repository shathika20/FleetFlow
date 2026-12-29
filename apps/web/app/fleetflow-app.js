"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { io } from "socket.io-client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const FleetMap = dynamic(() => import("../components/fleet-map"), {
  ssr: false,
  loading: () => <div className="map-loading">Loading OpenStreetMap…</div>
});

const navByRole = {
  ADMIN: [
    ["overview", "Overview", "01"],
    ["shipments", "Shipments", "02"],
    ["drivers", "Drivers", "03"],
    ["vehicles", "Vehicles", "04"],
    ["warehouses", "Warehouses", "05"],
    ["live-map", "Live map", "06"],
    ["analytics", "Analytics", "07"]
  ],
  DRIVER: [
    ["deliveries", "My deliveries", "01"],
    ["live-map", "Route map", "02"]
  ],
  CUSTOMER: [
    ["my-shipments", "My shipments", "01"]
  ]
};

const statusLabels = {
  ASSIGNED: "Assigned",
  PICKED_UP: "Picked up",
  IN_TRANSIT: "In transit",
  DELIVERED: "Delivered",
  FAILED: "Failed"
};

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.error || `Request failed (${response.status}).`);
  }
  return result;
}

function StatusBadge({ status }) {
  return <span className={`status-badge status-${status.toLowerCase()}`}>{statusLabels[status] || status}</span>;
}

function Brand({ compact = false }) {
  return (
    <div className="brand">
      <span className="brand-mark">F</span>
      {!compact && <span>fleet<span className="brand-light">flow</span></span>}
    </div>
  );
}

function HomeScreen({ onAuth, onTrack }) {
  const [trackingId, setTrackingId] = useState("");

  return (
    <main className="landing">
      <header className="landing-header">
        <Brand />
        <nav className="landing-nav">
          <a href="#platform">Platform</a>
          <a href="#tracking">Tracking</a>
          <button className="button button-outline" onClick={() => onAuth("login")}>Sign in</button>
          <button className="button button-primary" onClick={() => onAuth("register")}>Create account</button>
        </nav>
      </header>
      <section className="hero" id="platform">
        <div className="hero-copy">
          <span className="eyebrow"><span className="live-dot" /> LOGISTICS, IN MOTION</span>
          <h1>Every delivery.<br /><span>Right on track.</span></h1>
          <p>One clear view of your fleet, your drivers, and every package on its way.</p>
          <div className="hero-actions">
            <button className="button button-primary" onClick={() => onAuth("login")}>Open your workspace <span aria-hidden="true">→</span></button>
            <button className="text-link" onClick={() => document.getElementById("tracking")?.scrollIntoView({ behavior: "smooth" })}>Track a shipment</button>
          </div>
          <div className="hero-proof"><span className="proof-avatar">FF</span><span>Less guesswork, more on-time deliveries.</span></div>
        </div>
        <div className="hero-art" aria-label="Fleet delivery route illustration">
          <div className="art-topline"><span>FLEET ACTIVITY</span><span className="art-live"><i /> LIVE PREVIEW</span></div>
          <div className="route-grid">
            <div className="route-line route-one" /><div className="route-line route-two" />
            <span className="map-pin pin-a">A</span><span className="map-pin pin-b">B</span>
            <span className="map-pin pin-c">C</span><span className="map-truck">↗</span>
            <span className="map-label label-a">WAREHOUSE 01</span><span className="map-label label-b">YOUR DELIVERY</span>
          </div>
          <div className="art-bottom">
            <div><small>ACTIVE ROUTE</small><strong>Oakland → San Francisco</strong></div>
            <div className="art-eta"><small>EST. ARRIVAL</small><strong>11:45 <em>AM</em></strong></div>
          </div>
        </div>
      </section>
      <section className="tracking-strip" id="tracking">
        <div className="tracking-intro"><span className="eyebrow">FOR RECIPIENTS</span><h2>Waiting on a delivery?</h2><p>Enter your tracking ID to see the latest update.</p></div>
        <form className="tracking-form" onSubmit={(event) => { event.preventDefault(); onTrack(trackingId); }}>
          <label className="sr-only" htmlFor="public-tracking-id">Tracking ID</label>
          <span className="input-icon">⌕</span>
          <input id="public-tracking-id" value={trackingId} onChange={(event) => setTrackingId(event.target.value)} placeholder="e.g. FF-582901" required />
          <button className="button button-primary" type="submit">Track package <span aria-hidden="true">→</span></button>
        </form>
      </section>
      <footer className="landing-footer"><Brand compact /><span>Smarter logistics, one delivery at a time.</span><span>FleetFlow · Internship project</span></footer>
    </main>
  );
}

function AuthScreen({ mode, onMode, onBack, onSignedIn }) {
  const [formMode, setFormMode] = useState(mode || "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [setupKey, setSetupKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function chooseMode(nextMode) {
    setFormMode(nextMode);
    setError("");
    onMode(nextMode);
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const isAdminSetup = formMode === "admin";
    const endpoint = isAdminSetup
      ? "/api/auth/bootstrap-admin"
      : formMode === "register"
        ? "/api/auth/register"
        : "/api/auth/login";
    const body = formMode === "login"
      ? { email, password }
      : { name, email, password };

    try {
      const result = await apiRequest(endpoint, {
        method: "POST",
        headers: isAdminSetup ? { "x-admin-setup-key": setupKey } : {},
        body: JSON.stringify(body)
      });
      onSignedIn(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  const title = formMode === "register" ? "Create your account" : formMode === "admin" ? "Set up your admin" : "Welcome back";

  return (
    <main className="auth-page">
      <button className="back-link" onClick={onBack}>← Back to FleetFlow</button>
      <section className="auth-card">
        <Brand />
        <div className="auth-heading"><span className="eyebrow">YOUR FLEET, IN FOCUS</span><h1>{title}</h1><p>{formMode === "register" ? "Create a customer account to get started." : formMode === "admin" ? "Only use this once to create the first administrator." : "Sign in to your FleetFlow workspace."}</p></div>
        <div className="auth-tabs" role="tablist">
          <button className={formMode === "login" ? "selected" : ""} onClick={() => chooseMode("login")}>Sign in</button>
          <button className={formMode === "register" ? "selected" : ""} onClick={() => chooseMode("register")}>Create account</button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          {formMode !== "login" && <label>Your name<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={100} required /></label>}
          <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={formMode === "login" ? "current-password" : "new-password"} minLength={8} required /></label>
          {formMode === "admin" && <label>One-time admin setup key<input type="password" value={setupKey} onChange={(event) => setSetupKey(event.target.value)} required /></label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary button-wide" disabled={busy}>{busy ? "Please wait…" : formMode === "register" ? "Create account" : formMode === "admin" ? "Create first admin" : "Sign in"} <span aria-hidden="true">→</span></button>
        </form>
        <div className="auth-note"><span className="lock-icon">●</span> Your password is securely hashed before it is stored.</div>
        <button className="quiet-link" onClick={() => chooseMode(formMode === "admin" ? "login" : "admin")}>{formMode === "admin" ? "Back to sign in" : "First time setup? Create the first admin"}</button>
      </section>
    </main>
  );
}

function TrackScreen({ trackingId, onBack }) {
  const [query, setQuery] = useState(trackingId || "");
  const [tracking, setTracking] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [location, setLocation] = useState(null);

  const loadTracking = useCallback(async (id) => {
    setError("");
    try {
      const result = await apiRequest(`/api/track/${encodeURIComponent(id.trim().toUpperCase())}`);
      setTracking(result);
      setLocation(result.location);
    } catch (requestError) {
      setTracking(null);
      setError(requestError.message);
    }
  }, []);

  useEffect(() => {
    if (trackingId) {
      setQuery(trackingId);
      loadTracking(trackingId);
    }
  }, [trackingId, loadTracking]);

  useEffect(() => {
    const activeTrackingId = tracking?.shipment?.trackingId;
    if (!activeTrackingId) return undefined;
    const socket = io(API_URL, { withCredentials: true });
    socket.on("connect", () => {
      socket.emit("shipment:subscribe", activeTrackingId, (result) => {
        if (result?.error) setError(result.error);
      });
    });
    socket.on("shipment:update", (update) => {
      setTracking((current) => current && ({
        ...current,
        shipment: {
          ...current.shipment,
          status: update.status,
          failureReason: update.failureReason,
          timeline: [
            ...current.shipment.timeline,
            { status: update.status, note: update.failureReason || null, occurredAt: update.updatedAt }
          ]
        }
      }));
    });
    socket.on("driver:location", setLocation);
    return () => socket.disconnect();
  }, [tracking?.shipment?.trackingId]);

  async function track(event) {
    event.preventDefault();
    setBusy(true);
    setTracking(null);
    setLocation(null);
    await loadTracking(query);
    setBusy(false);
  }

  return (
    <main className="tracking-page">
      <header className="tracking-page-header"><Brand /><button className="back-link" onClick={onBack}>← Home</button></header>
      <section className="track-panel">
        <span className="eyebrow">SHIPMENT LOOKUP</span><h1>Track your delivery.</h1><p>Use the tracking ID from your order confirmation.</p>
        <form className="track-search" onSubmit={track}><input aria-label="Tracking ID" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Enter tracking ID" required /><button className="button button-primary" disabled={busy}>{busy ? "Looking…" : "Track package →"}</button></form>
        {error && <p className="form-error track-error" role="alert">{error}</p>}
        {tracking && <div className="track-result">
          <div className="result-heading"><div><span className="eyebrow">TRACKING ID</span><h2>{tracking.shipment.trackingId}</h2></div><StatusBadge status={tracking.shipment.status} /></div>
          <div className="tracking-details"><p><strong>Pickup</strong>{tracking.shipment.pickup.address}</p><p><strong>Destination</strong>{tracking.shipment.dropoff.address}</p><p><strong>Estimated delivery</strong>{tracking.shipment.expectedDeliveryAt ? new Date(tracking.shipment.expectedDeliveryAt).toLocaleString() : "Not available"}</p></div>
          {tracking.routeError && <p className="form-error" role="status">{tracking.routeError}</p>}
          {tracking.shipment.failureReason && <p className="form-error">Delivery update: {tracking.shipment.failureReason}</p>}
          <div className="tracking-map"><FleetMap route={tracking.route} pickup={tracking.shipment.pickup} dropoff={tracking.shipment.dropoff} liveLocation={location} /></div>
          <div className="timeline">{tracking.shipment.timeline.map((item, index) => <div className="timeline-entry" key={`${item.status}-${item.occurredAt}-${index}`}><span className="timeline-dot" /><span><strong>{statusLabels[item.status] || item.status}</strong><small>{new Date(item.occurredAt).toLocaleString()}</small>{item.note && <small>{item.note}</small>}</span></div>)}</div>
          {!location && tracking.shipment.status !== "DELIVERED" && tracking.shipment.status !== "FAILED" && <p className="muted-copy">Live driver location has not been shared yet.</p>}
        </div>}
      </section>
    </main>
  );
}

function MetricCard({ label, value, note, tone }) {
  return <article className="metric-card"><div className={`metric-icon ${tone}`}>{tone === "blue" ? "↗" : tone === "green" ? "✓" : tone === "amber" ? "◷" : "◎"}</div><span className="metric-label">{label}</span><strong>{value}</strong><small>{note}</small></article>;
}

function LoadingSkeleton({ rows = 4 }) {
  return <div className="loading-skeleton" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, index) => <span className={`skeleton-block skeleton-block-${index % 3}`} key={index} />)}
  </div>;
}

function ShipmentTable({ shipments, onStatusChange, onDelete }) {
  const nextStatus = {
    ASSIGNED: "PICKED_UP",
    PICKED_UP: "IN_TRANSIT",
    IN_TRANSIT: "DELIVERED"
  };
  return (
    <div className="table-wrap"><table><thead><tr><th>Tracking ID</th><th>Customer</th><th>Destination</th><th>Driver / vehicle</th><th>Status</th><th>ETA</th>{onDelete && <th>Action</th>}</tr></thead><tbody>
      {shipments.map((shipment) => <tr key={shipment.id}><td><strong className="tracking-code">{shipment.trackingId || shipment.id}</strong></td><td>{shipment.customerName || shipment.customer}</td><td>{shipment.dropoffAddress || shipment.destination}</td><td><span>{shipment.driver?.user?.name || shipment.driver || "—"}</span><small className="table-sub">{shipment.vehicle?.registration || shipment.vehicle || "—"}</small></td><td>{nextStatus[shipment.status] ? <button className="status-action" title={`Move to ${statusLabels[nextStatus[shipment.status]]}`} onClick={() => onStatusChange(shipment.id, nextStatus[shipment.status])}><StatusBadge status={shipment.status} /></button> : <StatusBadge status={shipment.status} />}</td><td>{shipment.expectedDeliveryAt ? new Date(shipment.expectedDeliveryAt).toLocaleString() : "—"}</td>{onDelete && <td><button className="quiet-link" onClick={() => onDelete(shipment)}>Delete</button></td>}</tr>)}
      {!shipments.length && <tr><td className="empty-cell" colSpan={onDelete ? 7 : 6}>No shipments match your search.</td></tr>}
    </tbody></table></div>
  );
}

function AdminOverview({ shipments, onNavigate, user, dashboard, drivers, onStatusChange, analytics, liveLocations = [] }) {
  return <>
    <div className="page-title-row"><div><span className="eyebrow">YOUR FLEET AT A GLANCE</span><h1>Welcome, {user.name.split(" ")[0]} <span className="wave">✦</span></h1><p>Here&apos;s what&apos;s happening across your fleet today.</p></div><button className="button button-primary" onClick={() => onNavigate("shipments")}>＋ New shipment</button></div>
    <section className="metrics-grid"><MetricCard label="Total shipments" value={dashboard.totalShipments} note="All recorded shipments" tone="blue" /><MetricCard label="Active shipments" value={dashboard.activeShipments} note="Assigned, picked up, or in transit" tone="blue" /><MetricCard label="Delivered" value={dashboard.deliveredShipments} note={`${dashboard.deliveredToday} delivered today`} tone="green" /><MetricCard label="Delayed" value={dashboard.delayedShipments} note="Past expected delivery" tone="amber" /><MetricCard label="Failed" value={dashboard.failedShipments} note="Delivery needs attention" tone="pink" /><MetricCard label="Available drivers" value={dashboard.availableDrivers} note="Ready for assignment" tone="green" /><MetricCard label="Available vehicles" value={dashboard.availableVehicles} note="Ready for assignment" tone="green" /></section>
    <section className="overview-grid">
      <article className="content-card shipment-card"><div className="card-heading"><div><span className="eyebrow">ON THE MOVE</span><h2>Recent shipments</h2></div><button className="text-link" onClick={() => onNavigate("shipments")}>View all →</button></div><ShipmentTable shipments={shipments.slice(0, 3)} onStatusChange={onStatusChange} /></article>
      <article className="content-card map-preview-card"><div className="card-heading"><div><span className="eyebrow">FLEET OVERVIEW</span><h2>Live map</h2></div><button className="icon-button" aria-label="Open live map" onClick={() => onNavigate("live-map")}>↗</button></div><MapPreview drivers={liveLocations} /><div className="map-key"><span><i className="key-blue" /> {liveLocations.length} active drivers</span><span><i className="key-green" /> {drivers.length} fleet drivers</span></div></article>
    </section>
    <section className="bottom-grid"><article className="content-card"><div className="card-heading"><div><span className="eyebrow">LAST 7 DAYS</span><h2>Delivery activity</h2></div><button className="text-link" onClick={() => onNavigate("analytics")}>Analytics →</button></div><MiniChart data={analytics.deliveryPerDay} /></article><article className="content-card driver-summary"><div className="card-heading"><div><span className="eyebrow">DRIVER ROSTER</span><h2>Your team</h2></div><button className="text-link" onClick={() => onNavigate("drivers")}>Manage →</button></div><DriverList drivers={drivers.slice(0, 3)} /></article></section>
  </>;
}

function MapPreview(props) {
  return <div className="map-preview"><FleetMap {...props} /></div>;
}

function MiniChart({ data = [] }) {
  return <div className="analytics-mini-chart"><ResponsiveContainer width="100%" height={220}><BarChart data={data}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="date" tickFormatter={(value) => value.slice(5)} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="deliveries" fill="#23835c" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>;
}

function DriverList({ drivers }) {
  return <div className="driver-list">{drivers.map((driver) => <div className="driver-row" key={driver.id}><span className="driver-avatar avatar-blue">{(driver.user?.name || "D").split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><span className="driver-name"><strong>{driver.user?.name}</strong><small>{driver._count?.shipments || 0} assigned shipments</small></span><StatusBadge status={driver.availability} /></div>)}{!drivers.length && <div className="empty-inline">No drivers have been added yet.</div>}</div>;
}

const resourceFields = {
  drivers: [
    { name: "name", label: "Full name" },
    { name: "email", label: "Email", type: "email" },
    { name: "password", label: "Temporary password", type: "password" },
    { name: "licenseNumber", label: "License number" },
    { name: "phone", label: "Phone", required: false },
    { name: "availability", label: "Availability", type: "select", options: ["AVAILABLE", "OFF_DUTY", "ON_DELIVERY"] }
  ],
  vehicles: [
    { name: "registration", label: "Registration" },
    { name: "make", label: "Make" },
    { name: "model", label: "Model" },
    { name: "capacityKg", label: "Capacity (kg)", type: "number", required: false },
    { name: "status", label: "Status", type: "select", options: ["AVAILABLE", "IN_USE", "MAINTENANCE"] }
  ],
  warehouses: [
    { name: "name", label: "Warehouse name" },
    { name: "address", label: "Address" },
    { name: "latitude", label: "Latitude", type: "number" },
    { name: "longitude", label: "Longitude", type: "number" }
  ]
};

const resourceNames = { drivers: "driver", vehicles: "vehicle", warehouses: "warehouse" };

function ResourcePanel({ title, description, kind, onChanged }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({});
  const fields = resourceFields[kind];
  const resourceName = resourceNames[kind];

  async function loadItems() {
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest(`/api/admin/${kind}`);
      setItems(result[kind]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadItems(); }, [kind]);

  function openForm(item = null) {
    setEditing(item);
    setShowForm(true);
    setError("");
    const user = item?.user || item || {};
    const initial = {};
    fields.forEach(({ name }) => {
      initial[name] = name === "name" ? user.name ?? item?.name ?? ""
        : name === "email" ? user.email || ""
          : item?.[name] ?? (kind === "vehicles" && name === "status" ? "AVAILABLE" : "");
    });
    setForm(initial);
  }

  async function saveItem(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = { ...form };
    if (editing) delete payload.password;
    if (!editing && kind === "drivers") delete payload.availability;
    for (const field of fields) {
      if (field.type === "number") {
        payload[field.name] = payload[field.name] === "" && !field.required
          ? null
          : Number(payload[field.name]);
      }
    }
    try {
      const method = editing ? "PATCH" : "POST";
      const path = editing ? `/api/admin/${kind}/${editing.id}` : `/api/admin/${kind}`;
      const result = await apiRequest(path, { method, body: JSON.stringify(payload) });
      const saved = result[resourceName];
      setItems((current) => editing
        ? current.map((item) => item.id === saved.id ? saved : item)
        : [saved, ...current]);
      setShowForm(false);
      setEditing(null);
      if (onChanged) await onChanged();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteItem(item) {
    if (!window.confirm(`Delete ${resourceLabel(item, kind)}?`)) return;
    setError("");
    try {
      await apiRequest(`/api/admin/${kind}/${item.id}`, { method: "DELETE" });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      if (onChanged) await onChanged();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return <>
    <div className="page-title-row"><div><span className="eyebrow">FLEET OPERATIONS</span><h1>{title}</h1><p>{description}</p></div><button className="button button-primary" onClick={() => openForm()}>＋ Add {resourceName}</button></div>
    {error && <p className="form-error page-error" role="alert">{error}</p>}
    <section className="content-card resource-card"><div className="resource-list">
      {loading && <LoadingSkeleton rows={4} />}
      {!loading && items.map((item) => {
        const label = resourceLabel(item, kind);
        const status = kind === "drivers" ? item.availability : kind === "vehicles" ? item.status : null;
        const detail = kind === "drivers" ? item.user?.email : kind === "vehicles" ? `${item.make} ${item.model}` : item.address;
        return <div className="resource-row" key={item.id}><span className="resource-avatar">{label.slice(0, 1).toUpperCase()}</span><strong>{label}</strong>{status && <StatusBadge status={status} />}<span className="resource-sub">{detail}</span><button className="icon-button" aria-label={`Edit ${label}`} onClick={() => openForm(item)}>✎</button><button className="icon-button delete-button" aria-label={`Delete ${label}`} onClick={() => deleteItem(item)}>×</button></div>;
      })}
      {!loading && !items.length && <div className="empty-state"><span>＋</span><h2>No {kind} yet</h2><p>Add your first {resourceName} to start managing the fleet.</p></div>}
    </div></section>
    {showForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}><section className="form-modal" role="dialog" aria-modal="true" aria-labelledby="resource-form-title"><div className="modal-heading"><div><span className="eyebrow">FLEET OPERATIONS</span><h2 id="resource-form-title">{editing ? `Edit ${resourceName}` : `Add ${resourceName}`}</h2></div><button className="icon-button" onClick={() => setShowForm(false)} aria-label="Close form">×</button></div><form className="resource-form" onSubmit={saveItem}>{fields.filter((field) => !(editing && field.name === "password") && !(kind === "drivers" && !editing && field.name === "availability")).map((field) => <label key={field.name}>{field.label}{field.type === "select" ? <select required value={form[field.name] || field.options[0]} onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.value }))}>{field.options.map((option) => <option value={option} key={option}>{option.replaceAll("_", " ")}</option>)}</select> : <input type={field.type || "text"} step={field.type === "number" ? "any" : undefined} minLength={field.type === "password" ? 8 : undefined} value={form[field.name] ?? ""} required={field.required !== false} onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.value }))} />}</label>)}{error && <p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setShowForm(false)}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : `Add ${resourceName}`}</button></div></form></section></div>}
  </>;
}

function resourceLabel(item, kind) {
  if (kind === "drivers") return item.user?.name || item.name || "Driver";
  if (kind === "vehicles") return item.registration;
  return item.name;
}

function ShipmentsPage({ shipments: initialShipments, onStatusChange, drivers, vehicles, warehouses, onCreate, onRefresh }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [shipments, setShipments] = useState(initialShipments);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    senderName: "", senderPhone: "", customerName: "", customerEmail: "", customerPhone: "", weightKg: "", pickupAddress: "",
    pickupLatitude: "", pickupLongitude: "", dropoffAddress: "",
    dropoffLatitude: "", dropoffLongitude: "", expectedDeliveryAt: "",
    driverId: "", vehicleId: "", pickupWarehouseId: ""
  });
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => { setPage(1); }, [filter, debouncedSearch]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "10",
      search: debouncedSearch,
      status: filter
    });
    apiRequest(`/api/admin/shipments?${params}`)
      .then((result) => {
        if (!active) return;
        setShipments(result.shipments);
        setTotalPages(Math.max(result.totalPages, 1));
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, debouncedSearch, filter, refreshKey]);

  async function deleteShipment(shipment) {
    if (!window.confirm(`Delete shipment ${shipment.trackingId}?`)) return;
    try {
      await apiRequest(`/api/admin/shipments/${shipment.id}`, { method: "DELETE" });
      setRefreshKey((current) => current + 1);
      await onRefresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    const payload = { ...form };
    ["pickupLatitude", "pickupLongitude", "dropoffLatitude", "dropoffLongitude"].forEach((key) => { payload[key] = Number(payload[key]); });
    payload.weightKg = payload.weightKg ? Number(payload.weightKg) : null;
    payload.expectedDeliveryAt = payload.expectedDeliveryAt || null;
    payload.pickupWarehouseId = payload.pickupWarehouseId || null;
    try {
      await onCreate(payload);
      setShowForm(false);
      setForm({ senderName: "", senderPhone: "", customerName: "", customerEmail: "", customerPhone: "", weightKg: "", pickupAddress: "", pickupLatitude: "", pickupLongitude: "", dropoffAddress: "", dropoffLatitude: "", dropoffLongitude: "", expectedDeliveryAt: "", driverId: "", vehicleId: "", pickupWarehouseId: "" });
      setPage(1);
      setRefreshKey((current) => current + 1);
    } catch (requestError) {
      setFormError(requestError.message);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <div className="page-title-row"><div><span className="eyebrow">FLEET OPERATIONS</span><h1>Shipments</h1><p>Monitor assignments and keep every delivery moving.</p></div><button className="button button-primary" onClick={() => { setFormError(""); setShowForm(true); }}>＋ Create shipment</button></div>
    {error && <p className="form-error page-error" role="alert">{error}</p>}
    <section className="content-card table-card"><div className="table-toolbar"><input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tracking ID, customer, area…" /><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter shipments"><option value="ALL">All statuses</option>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></div>{loading ? <LoadingSkeleton rows={5} /> : <ShipmentTable shipments={shipments} onStatusChange={async (...args) => { await onStatusChange(...args); setRefreshKey((current) => current + 1); }} onDelete={deleteShipment} />}<div className="pagination"><span>Page {page} of {totalPages}</span><div><button className="button button-outline" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</button><button className="button button-outline" disabled={page >= totalPages || loading} onClick={() => setPage((current) => current + 1)}>Next</button></div></div></section>
    {showForm && <div className="modal-backdrop"><section className="form-modal shipment-modal" role="dialog" aria-modal="true" aria-labelledby="shipment-form-title"><div className="modal-heading"><div><span className="eyebrow">FLEET OPERATIONS</span><h2 id="shipment-form-title">Create and assign shipment</h2></div><button className="icon-button" onClick={() => setShowForm(false)} aria-label="Close form">×</button></div><form className="resource-form" onSubmit={submit}><div className="form-grid"><label>Sender name<input required value={form.senderName} onChange={(event) => setForm({ ...form, senderName: event.target.value })} /></label><label>Sender phone<input value={form.senderPhone} onChange={(event) => setForm({ ...form, senderPhone: event.target.value })} /></label><label>Receiver name<input required value={form.customerName} onChange={(event) => setForm({ ...form, customerName: event.target.value })} /></label><label>Receiver email<input type="email" value={form.customerEmail} onChange={(event) => setForm({ ...form, customerEmail: event.target.value })} /></label><label>Receiver phone<input value={form.customerPhone} onChange={(event) => setForm({ ...form, customerPhone: event.target.value })} /></label><label>Weight (kg)<input type="number" min="0.01" step="any" value={form.weightKg} onChange={(event) => setForm({ ...form, weightKg: event.target.value })} /></label><label>Expected delivery<input type="datetime-local" value={form.expectedDeliveryAt} onChange={(event) => setForm({ ...form, expectedDeliveryAt: event.target.value })} /></label><label>Pickup address<input required value={form.pickupAddress} onChange={(event) => setForm({ ...form, pickupAddress: event.target.value })} /></label><label>Pickup latitude<input type="number" step="any" required value={form.pickupLatitude} onChange={(event) => setForm({ ...form, pickupLatitude: event.target.value })} /></label><label>Pickup longitude<input type="number" step="any" required value={form.pickupLongitude} onChange={(event) => setForm({ ...form, pickupLongitude: event.target.value })} /></label><label>Drop-off address<input required value={form.dropoffAddress} onChange={(event) => setForm({ ...form, dropoffAddress: event.target.value })} /></label><label>Drop-off latitude<input type="number" step="any" required value={form.dropoffLatitude} onChange={(event) => setForm({ ...form, dropoffLatitude: event.target.value })} /></label><label>Drop-off longitude<input type="number" step="any" required value={form.dropoffLongitude} onChange={(event) => setForm({ ...form, dropoffLongitude: event.target.value })} /></label><label>Assign driver<select required value={form.driverId} onChange={(event) => setForm({ ...form, driverId: event.target.value })}><option value="">Choose available driver</option>{drivers.filter((driver) => driver.availability === "AVAILABLE").map((driver) => <option key={driver.id} value={driver.id}>{driver.user.name}</option>)}</select></label><label>Assign vehicle<select required value={form.vehicleId} onChange={(event) => setForm({ ...form, vehicleId: event.target.value })}><option value="">Choose available vehicle</option>{vehicles.filter((vehicle) => vehicle.status === "AVAILABLE").map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.registration} · {vehicle.make} {vehicle.model} · {vehicle.capacityKg ?? "no"} kg</option>)}</select></label><label>Pickup warehouse<select value={form.pickupWarehouseId} onChange={(event) => setForm({ ...form, pickupWarehouseId: event.target.value })}><option value="">No warehouse selected</option>{warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></label></div>{formError && <p className="form-error" role="alert">{formError}</p>}<div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setShowForm(false)}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Creating…" : "Create shipment"}</button></div></form></section></div>}
  </>;
}

function MapPage({ compact = false }) {
  const [drivers, setDrivers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadMap = useCallback(async () => {
    try {
      const [locationResult, warehouseResult] = await Promise.all([
        apiRequest("/api/admin/live-locations"),
        apiRequest("/api/admin/warehouses")
      ]);
      setDrivers(locationResult.drivers);
      setWarehouses(warehouseResult.warehouses);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMap();
    const socket = io(API_URL, { withCredentials: true });
    socket.on("connect", () => socket.emit("fleet:subscribe", (result) => {
      if (result?.error) setError(result.error);
    }));
    socket.on("driver:location", (location) => {
      setDrivers((current) => current.map((driver) =>
        driver.driverId === location.driverId ? { ...driver, location } : driver
      ));
    });
    socket.on("shipment:update", loadMap);
    const refresh = window.setInterval(loadMap, 30000);
    return () => {
      window.clearInterval(refresh);
      socket.disconnect();
    };
  }, [loadMap]);

  return <>
    {!compact && <div className="page-title-row"><div><span className="eyebrow">FLEET VISIBILITY</span><h1>Live fleet map</h1><p>Current driver locations and assigned routes.</p></div><span className="range-chip"><i className="live-dot" /> LIVE</span></div>}
    {error && <p className="form-error page-error" role="alert">{error}</p>}
    {!compact && loading && <div className="empty-inline">Loading live locations…</div>}
    {!compact && !loading && !drivers.length && <div className="empty-inline">No active shipments have assigned drivers.</div>}
    <section className={compact ? "map-preview" : "content-card full-map-card"}>{compact ? <FleetMap drivers={drivers} warehouses={warehouses} /> : <MapPreview drivers={drivers} warehouses={warehouses} />}<div className="map-key"><span><i className="key-blue" /> {drivers.filter((driver) => driver.location).length} drivers sharing location</span><span><i className="key-green" /> {warehouses.length} warehouses</span></div></section>
  </>;
}

function DriverDeliveries({ shipments, onStatusChange, onRefresh }) {
  const active = useMemo(() => shipments.filter((item) => item.status !== "DELIVERED" && item.status !== "FAILED"), [shipments]);
  const [sharingLocation, setSharingLocation] = useState(false);
  const [simulatingId, setSimulatingId] = useState("");
  const [error, setError] = useState("");
  const [busyShipment, setBusyShipment] = useState("");
  const lastLocationSent = useRef(0);

  useEffect(() => {
    if (!sharingLocation) return undefined;
    if (!navigator.geolocation) {
      setError("This browser does not support GPS location sharing.");
      setSharingLocation(false);
      return undefined;
    }
    const watchId = navigator.geolocation.watchPosition(
      async ({ coords }) => {
        if (Date.now() - lastLocationSent.current < 5000) return;
        lastLocationSent.current = Date.now();
        try {
          await apiRequest("/api/driver/location", {
            method: "POST",
            body: JSON.stringify({ latitude: coords.latitude, longitude: coords.longitude })
          });
          setError("");
        } catch (requestError) {
          setError(requestError.message);
        }
      },
      (locationError) => setError(`Could not read GPS location: ${locationError.message}`),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [sharingLocation]);

  useEffect(() => {
    if (!simulatingId) return undefined;
    const shipment = active.find((item) => item.id === simulatingId);
    const points = shipment?.route?.coordinates || [];
    if (!points.length) {
      setError(shipment?.routeError || "This delivery has no route to simulate.");
      setSimulatingId("");
      return undefined;
    }
    let index = 0;
    const timer = window.setInterval(async () => {
      const [latitude, longitude] = points[index];
      try {
        await apiRequest("/api/driver/location", {
          method: "POST",
          body: JSON.stringify({ latitude, longitude })
        });
        setError("");
      } catch (requestError) {
        setError(requestError.message);
        setSimulatingId("");
        return;
      }
      index += Math.max(1, Math.floor(points.length / 20));
      if (index >= points.length) setSimulatingId("");
    }, 1500);
    return () => window.clearInterval(timer);
  }, [simulatingId, active]);

  async function changeStatus(shipment, nextStatus) {
    let failureReason;
    if (nextStatus === "FAILED") {
      failureReason = window.prompt("Why did this delivery fail?");
      if (!failureReason?.trim()) return;
    }
    setBusyShipment(shipment.id);
    setError("");
    try {
      await onStatusChange(shipment.id, nextStatus, failureReason);
      await onRefresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyShipment("");
    }
  }

  return <>
    <div className="page-title-row"><div><span className="eyebrow">DRIVER WORKSPACE</span><h1>Your deliveries</h1><p>One stop at a time. You&apos;ve got this.</p></div><span className="range-chip"><i className="live-dot" /> On duty</span></div>
    {error && <p className="form-error page-error" role="alert">{error}</p>}
    <div className="driver-route-summary"><span className="route-summary-icon">↗</span><div><small>YOUR ROUTE TODAY</small><strong>{active.length} stops remaining</strong></div><button className="button button-outline" onClick={() => setSharingLocation((current) => !current)}>{sharingLocation ? "Stop sharing GPS" : "Share my GPS"}</button></div>
    <section className="delivery-stack">{active.map((item, index) => {
      const nextStatus = { ASSIGNED: "PICKED_UP", PICKED_UP: "IN_TRANSIT", IN_TRANSIT: "DELIVERED" }[item.status];
      return <article className="delivery-card" key={item.id}><div className="delivery-order">{String(index + 1).padStart(2, "0")}</div><div className="delivery-info"><span className="eyebrow">{item.trackingId}</span><h2>{item.customerName}</h2><p><strong>Pickup:</strong> {item.pickupAddress}</p><p><strong>Drop-off:</strong> {item.dropoffAddress}</p>{item.expectedDeliveryAt && <p><strong>Expected:</strong> {new Date(item.expectedDeliveryAt).toLocaleString()}</p>}<StatusBadge status={item.status} /></div><div className="delivery-actions">{nextStatus && <button className="button button-primary" disabled={busyShipment === item.id} onClick={() => changeStatus(item, nextStatus)}>{busyShipment === item.id ? "Updating…" : `Mark ${statusLabels[nextStatus].toLowerCase()}`}</button>}<button className="button button-outline" disabled={!item.route?.coordinates?.length || simulatingId === item.id} onClick={() => { setError(""); setSimulatingId(item.id); }}>{simulatingId === item.id ? "Simulating…" : "Simulate movement"}</button><button className="quiet-link" disabled={busyShipment === item.id} onClick={() => changeStatus(item, "FAILED")}>Mark failed</button></div></article>;
    })}{!active.length && <div className="empty-state"><span>✓</span><h2>All caught up</h2><p>You have no active deliveries right now.</p></div>}</section>
    {active[0] && <section className="content-card driver-map-card"><div className="card-heading"><div><span className="eyebrow">ROUTE PREVIEW</span><h2>{active[0].trackingId}</h2></div></div><div className="map-preview"><FleetMap route={active[0].route} pickup={{ latitude: active[0].pickupLatitude, longitude: active[0].pickupLongitude, address: active[0].pickupAddress }} dropoff={{ latitude: active[0].dropoffLatitude, longitude: active[0].dropoffLongitude, address: active[0].dropoffAddress }} /></div>{active[0].routeError && <p className="form-error">{active[0].routeError}</p>}</section>}
  </>;
}

function CustomerShipments({ shipments, loading, error, onTrack }) {
  const [updates, setUpdates] = useState({});
  useEffect(() => {
    if (!shipments.length) return undefined;
    const socket = io(API_URL, { withCredentials: true });
    socket.on("connect", () => {
      shipments.forEach((shipment) => socket.emit("shipment:subscribe", shipment.trackingId));
    });
    socket.on("shipment:update", (update) => {
      setUpdates((current) => ({ ...current, [update.trackingId]: update }));
    });
    return () => socket.disconnect();
  }, [shipments]);

  return <>
    <div className="page-title-row"><div><span className="eyebrow">CUSTOMER PORTAL</span><h1>My shipments</h1><p>Track deliveries connected to your account.</p></div></div>
    {error && <p className="form-error page-error" role="alert">{error}</p>}
    {loading && <LoadingSkeleton rows={3} />}
    {!loading && !shipments.length && <div className="empty-state"><span>⌕</span><h2>No shipments yet</h2><p>When a shipment is created for your account, it will appear here.</p></div>}
    <section className="customer-shipment-list">{shipments.map((shipment) => {
      const currentStatus = updates[shipment.trackingId]?.status || shipment.status;
      return <article className="content-card customer-shipment-card" key={shipment.id}><div><span className="eyebrow">{shipment.trackingId}</span><h2>{shipment.customerName}</h2><p>{shipment.pickupAddress} → {shipment.dropoffAddress}</p>{shipment.expectedDeliveryAt && <small>Expected {new Date(shipment.expectedDeliveryAt).toLocaleString()}</small>}</div><div><StatusBadge status={currentStatus} /><button className="button button-primary" onClick={() => onTrack(shipment.trackingId)}>Track delivery →</button></div></article>;
    })}</section>
  </>;
}

function AnalyticsPage({ dashboard }) {
  const [days, setDays] = useState("7");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest(`/api/admin/analytics?days=${days}`)
      .then((result) => { if (active) { setData(result); setError(""); } })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [days]);
  return <>
    <div className="page-title-row"><div><span className="eyebrow">PERFORMANCE</span><h1>Analytics</h1><p>Real delivery volume, speed, and team performance.</p></div><select className="range-chip" value={days} onChange={(event) => setDays(event.target.value)} aria-label="Date range"><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></div>
    {error && <p className="form-error page-error" role="alert">{error}</p>}
    {loading && <LoadingSkeleton rows={5} />}
    {data && <><div className="metrics-grid"><MetricCard label="Deliveries" value={data.summary.deliveredCount} note={`In the last ${data.days} days`} tone="blue" /><MetricCard label="On-time rate" value={`${data.summary.onTimeRate}%`} note="Of deliveries with an expected time" tone="green" /><MetricCard label="Average delivery time" value={`${data.summary.averageDeliveryHours} hrs`} note="Pickup to delivery" tone="amber" /><MetricCard label="Failed shipments" value={dashboard.failedShipments} note="Across all time" tone="pink" /></div>
      <section className="content-card analytics-chart"><div className="card-heading"><div><span className="eyebrow">COMPLETED DELIVERIES</span><h2>Daily volume</h2></div><span className="range-chip">Last {data.days} days</span></div><ResponsiveContainer width="100%" height={280}><LineChart data={data.deliveryPerDay}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="date" tickFormatter={(value) => value.slice(5)} /><YAxis allowDecimals={false} /><Tooltip /><Line type="monotone" dataKey="deliveries" stroke="#23835c" strokeWidth={3} dot={false} /></LineChart></ResponsiveContainer></section>
      <section className="content-card analytics-chart"><div className="card-heading"><div><span className="eyebrow">TEAM PERFORMANCE</span><h2>Deliveries per driver</h2></div></div>{data.driverPerformance.length ? <ResponsiveContainer width="100%" height={280}><BarChart data={data.driverPerformance}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="driverName" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="deliveries" fill="#23835c" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="empty-inline">No completed driver deliveries in this period.</div>}</section>
    </>}
  </>;
}

function Workspace({ user, onLogout, onTrack }) {
  const [activePage, setActivePage] = useState(user.role === "DRIVER" ? "deliveries" : user.role === "CUSTOMER" ? "my-shipments" : "overview");
  const [shipments, setShipments] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [liveLocations, setLiveLocations] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [customerShipments, setCustomerShipments] = useState([]);
  const [dashboard, setDashboard] = useState({
    totalShipments: 0, activeShipments: 0, deliveredShipments: 0, deliveredToday: 0,
    delayedShipments: 0, failedShipments: 0, availableDrivers: 0, availableVehicles: 0
  });
  const [analytics, setAnalytics] = useState({ deliveryPerDay: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState("");
  const [createdTrackingId, setCreatedTrackingId] = useState("");
  const nav = navByRole[user.role] || navByRole.CUSTOMER;
  const workspaceName = user.role === "ADMIN" ? "Fleet operations" : user.role === "DRIVER" ? "Driver workspace" : "Customer workspace";

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      if (user.role === "ADMIN") {
        const [dashboardResult, shipmentResult, driverResult, vehicleResult, warehouseResult, analyticsResult, liveLocationResult] = await Promise.all([
          apiRequest("/api/admin/dashboard"),
          apiRequest("/api/admin/shipments?page=1&pageSize=5"),
          apiRequest("/api/admin/drivers"),
          apiRequest("/api/admin/vehicles"),
          apiRequest("/api/admin/warehouses"),
          apiRequest("/api/admin/analytics?days=7"),
          apiRequest("/api/admin/live-locations")
        ]);
        setDashboard(dashboardResult);
        setShipments(shipmentResult.shipments);
        setDrivers(driverResult.drivers);
        setVehicles(vehicleResult.vehicles);
        setWarehouses(warehouseResult.warehouses);
        setAnalytics(analyticsResult);
        setLiveLocations(liveLocationResult.drivers);
      } else if (user.role === "DRIVER") {
        const result = await apiRequest("/api/driver/shipments");
        setShipments(result.shipments);
      } else {
        const result = await apiRequest("/api/customer/shipments");
        setCustomerShipments(result.shipments);
      }
    } catch (requestError) {
      setLoadError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [user.role]);

  useEffect(() => { loadWorkspace(); }, [loadWorkspace]);

  useEffect(() => {
    if (user.role !== "ADMIN" && user.role !== "DRIVER") return undefined;
    const socket = io(API_URL, { withCredentials: true });
    if (user.role === "ADMIN") {
      socket.on("connect", () => socket.emit("fleet:subscribe"));
      socket.on("shipment:update", loadWorkspace);
      socket.on("driver:location", () => {});
    } else {
      socket.on("connect", () => socket.emit("driver:subscribe", (result) => {
        if (result?.error) setLoadError(result.error);
      }));
      socket.on("shipment:update", loadWorkspace);
      socket.on("driver:shipment-assigned", loadWorkspace);
    }
    return () => socket.disconnect();
  }, [user.role, loadWorkspace]);

  async function changeStatus(id, status, failureReason) {
    const path = user.role === "ADMIN"
      ? `/api/admin/shipments/${id}/status`
      : `/api/driver/shipments/${id}/status`;
    try {
      await apiRequest(path, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(failureReason ? { failureReason } : {}) })
      });
      if (user.role === "ADMIN") await loadWorkspace();
      setToast(`Shipment updated to ${statusLabels[status]}.`);
    } catch (requestError) {
      setToast(requestError.message);
      if (user.role === "DRIVER") throw requestError;
    } finally {
      window.setTimeout(() => setToast(""), 3000);
    }
  }

  async function createShipment(payload) {
    const result = await apiRequest("/api/admin/shipments", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    setCreatedTrackingId(result.shipment.trackingId);
    await loadWorkspace();
    return result.shipment;
  }

  function renderPage() {
    if (loadError && !loading) return <div className="admin-load-error"><span className="eyebrow">COULD NOT LOAD YOUR WORKSPACE</span><h1>Couldn&apos;t connect to FleetFlow.</h1><p>{loadError}</p><button className="button button-primary" onClick={loadWorkspace}>Try again</button></div>;
    if (loading) return <div className="workspace-loading"><div className="skeleton-heading" /><div className="loading-skeleton-grid"><LoadingSkeleton rows={4} /><LoadingSkeleton rows={4} /></div><LoadingSkeleton rows={3} /></div>;
    if (user.role === "DRIVER") {
      if (activePage === "live-map") {
        const shipment = shipments[0];
        return <><div className="page-title-row"><div><span className="eyebrow">DRIVER WORKSPACE</span><h1>Route map</h1><p>Your stops at a glance.</p></div></div>{shipment ? <section className="content-card full-map-card"><FleetMap route={shipment.route} pickup={{ latitude: shipment.pickupLatitude, longitude: shipment.pickupLongitude, address: shipment.pickupAddress }} dropoff={{ latitude: shipment.dropoffLatitude, longitude: shipment.dropoffLongitude, address: shipment.dropoffAddress }} /></section> : <div className="empty-state"><span>⌖</span><h2>No active route</h2><p>Your assigned route will appear here.</p></div>}</>;
      }
      return <DriverDeliveries shipments={shipments} onStatusChange={changeStatus} onRefresh={loadWorkspace} />;
    }
    if (user.role === "CUSTOMER") {
      return <CustomerShipments shipments={customerShipments} loading={loading} error="" onTrack={onTrack} />;
    }
    if (activePage === "shipments") return <ShipmentsPage shipments={shipments} onStatusChange={changeStatus} drivers={drivers} vehicles={vehicles} warehouses={warehouses} onCreate={createShipment} onRefresh={loadWorkspace} />;
    if (activePage === "drivers") return <ResourcePanel key={activePage} title="Drivers" description="Manage your team and daily availability." kind="drivers" onChanged={loadWorkspace} />;
    if (activePage === "vehicles") return <ResourcePanel key={activePage} title="Vehicles" description="Keep fleet details and vehicle availability up to date." kind="vehicles" onChanged={loadWorkspace} />;
    if (activePage === "warehouses") return <ResourcePanel key={activePage} title="Warehouses" description="Manage pickup hubs and their locations." kind="warehouses" onChanged={loadWorkspace} />;
    if (activePage === "live-map") return <MapPage />;
    if (activePage === "analytics") return <AnalyticsPage dashboard={dashboard} />;
    return <AdminOverview shipments={shipments} onNavigate={setActivePage} user={user} dashboard={dashboard} drivers={drivers} onStatusChange={changeStatus} analytics={analytics} liveLocations={liveLocations} />;
  }

  return (
    <main className="workspace">
      <aside className="sidebar">
        <div className="sidebar-brand"><Brand /></div>
        <div className="workspace-switch"><span className="workspace-symbol">{user.name.slice(0, 1).toUpperCase()}</span><span><strong>{workspaceName}</strong><small>{user.role.toLowerCase()} portal</small></span></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="side-nav">{nav.map(([key, label, number]) => <button key={key} className={activePage === key ? "active" : ""} onClick={() => setActivePage(key)}><span className="nav-number">{number}</span>{label}{key === "shipments" && <span className="nav-count">{dashboard.activeShipments}</span>}</button>)}</nav>
        <div className="sidebar-bottom"><div className="help-card"><span>NEED A HAND?</span><p>Use your workspace tools to manage every delivery.</p></div><button className="user-menu" onClick={onLogout}><span className="user-avatar">{user.name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><span><strong>{user.name}</strong><small>{user.role.toLowerCase()}</small></span><span className="logout-label">Sign out</span></button></div>
      </aside>
      <section className="main-column">
        <header className="topbar"><div className="mobile-brand"><Brand compact /></div><div className="breadcrumb">{workspaceName} <span>/</span> <strong>{nav.find(([key]) => key === activePage)?.[1] || "Overview"}</strong></div><div className="topbar-actions"><span className="preview-chip">CONNECTED</span><button className="topbar-user" onClick={onLogout} aria-label={`Sign out ${user.name}`} title="Sign out"><span className="topbar-avatar">{user.name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span></button></div></header>
        <div className="content-area">{createdTrackingId && <section className="tracking-created" aria-live="polite"><div><span className="eyebrow">SHIPMENT CREATED · TRACKING ID</span><strong>{createdTrackingId}</strong></div><a className="button button-primary" href={`/track/${encodeURIComponent(createdTrackingId)}`}>Track shipment →</a><button className="icon-button" onClick={() => setCreatedTrackingId("")} aria-label="Dismiss tracking ID">×</button></section>}{renderPage()}</div>
        <footer className="workspace-footer"><span>© 2026 FleetFlow</span><span>Built for better deliveries <b>✦</b></span></footer>
      </section>
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}

function rolePath(role) {
  return role === "ADMIN" ? "/admin" : role === "DRIVER" ? "/driver" : "/customer";
}

export default function FleetFlowApp({ initialView = "home", initialTrackingId = "", initialAuthMode = "login" }) {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [page, setPage] = useState(initialView);
  const [authMode, setAuthMode] = useState(initialAuthMode);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    apiRequest("/api/auth/me")
      .then(({ user: currentUser }) => {
        setUser(currentUser);
        if (initialView === "home" || initialView === "auth") router.replace(rolePath(currentUser.role));
      })
      .catch((requestError) => {
        if (requestError.message !== "Authentication required." && requestError.message !== "Invalid or expired token.") {
          setSessionError(requestError.message);
        }
      })
      .finally(() => setCheckingSession(false));
  }, [initialView, router]);

  function signedIn(result) {
    setUser(result.user);
    setPage("workspace");
    router.replace(rolePath(result.user.role));
  }

  async function signOut() {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      router.replace("/");
    }
  }

  if (checkingSession) return <main className="loading-screen"><Brand /><p>Opening your workspace…</p></main>;
  if (sessionError) return <main className="loading-screen"><Brand /><p role="alert">{sessionError}</p><button className="button button-primary" onClick={() => window.location.reload()}>Try again</button></main>;
  if (page === "track") return <TrackScreen trackingId={initialTrackingId} onBack={() => router.push("/")} />;
  if (page === "auth") return <AuthScreen mode={authMode} onMode={setAuthMode} onBack={() => router.push("/")} onSignedIn={signedIn} />;
  if (user) return <Workspace user={user} onLogout={signOut} onTrack={(id) => router.push(`/track/${encodeURIComponent(id)}`)} />;
  return <HomeScreen onAuth={(mode) => router.push(mode === "register" ? "/login?mode=register" : "/login")} onTrack={(id) => router.push(`/track/${encodeURIComponent(id.trim().toUpperCase())}`)} />;
}
