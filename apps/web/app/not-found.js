import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="not-found-page">
      <span className="eyebrow">404 · PAGE NOT FOUND</span>
      <h1>This page is off the route.</h1>
      <p>The address may be outdated, or the page may have moved.</p>
      <Link className="button button-primary" href="/">Back to FleetFlow</Link>
    </main>
  );
}
