import { NextResponse } from "next/server";
import { jwtVerify } from "jose";

const protectedRoles = [
  ["/admin", "ADMIN"],
  ["/driver", "DRIVER"],
  ["/customer", "CUSTOMER"]
];

export async function middleware(request) {
  const required = protectedRoles.find(([prefix]) =>
    request.nextUrl.pathname === prefix || request.nextUrl.pathname.startsWith(`${prefix}/`)
  );
  if (!required) return NextResponse.next();

  const token = request.cookies.get("fleetflow_token")?.value;
  if (!token) return NextResponse.redirect(new URL("/login", request.url));
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    return NextResponse.json({ error: "Authentication is not configured on the web server." }, { status: 503 });
  }
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
    if (payload.role !== required[1]) {
      const destination = payload.role === "ADMIN" ? "/admin" : payload.role === "DRIVER" ? "/driver" : "/customer";
      return NextResponse.redirect(new URL(destination, request.url));
    }
    return NextResponse.next();
  } catch {
    const response = NextResponse.redirect(new URL("/login", request.url));
    response.cookies.delete("fleetflow_token");
    return response;
  }
}

export const config = {
  matcher: ["/admin/:path*", "/driver/:path*", "/customer/:path*"]
};
