import "./globals.css";
import "leaflet/dist/leaflet.css";

export const metadata = {
  title: "FleetFlow",
  description: "Logistics and fleet management platform"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
