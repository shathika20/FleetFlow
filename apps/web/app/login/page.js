import FleetFlowApp from "../fleetflow-app";

export default async function LoginPage({ searchParams }) {
  const { mode } = await searchParams;
  return <FleetFlowApp initialView="auth" initialAuthMode={mode === "register" ? "register" : "login"} />;
}
