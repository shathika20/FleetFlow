import FleetFlowApp from "../../fleetflow-app";

export default async function TrackPage({ params }) {
  const { trackingId } = await params;
  return <FleetFlowApp initialView="track" initialTrackingId={trackingId} />;
}
