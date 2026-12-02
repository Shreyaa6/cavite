import type { FastifyRequest } from "fastify";
import { createRemoteJWKSet, jwtVerify } from "jose";

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

/**
 * Resolves the authenticated owner ID:
 * - When SUPABASE_JWT_ISSUER is set, verifies Bearer JWT (issuer, audience, expiry, JWKS signature).
 * - Otherwise runs in local dev mode using x-cavite-owner or "demo-user".
 */
export async function resolveOwnerId(req: FastifyRequest): Promise<string> {
  const issuer = process.env.SUPABASE_JWT_ISSUER;

  if (!issuer) {
    const devHeader = req.headers["x-cavite-owner"];
    if (typeof devHeader === "string" && devHeader.trim()) {
      return devHeader.trim();
    }
    return "demo-user";
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new UnauthorizedError("Missing Bearer token.");
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!cachedJwks) {
    cachedJwks = createRemoteJWKSet(
      new URL(`${issuer.replace(/\/+$/, "")}/.well-known/jwks.json`)
    );
  }

  try {
    const { payload } = await jwtVerify(token, cachedJwks, {
      issuer,
      audience: "authenticated",
    });
    if (!payload.sub) {
      throw new UnauthorizedError("Token missing subject.");
    }
    return payload.sub;
  } catch {
    throw new UnauthorizedError("Invalid or expired JWT.");
  }
}
