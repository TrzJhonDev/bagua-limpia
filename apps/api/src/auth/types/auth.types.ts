import type { UserRole } from "../../generated/prisma/client";
import type { Request } from "express";

export type AuthPrincipal =
  | { kind: "citizen"; id: string; identityVerified: boolean }
  | { kind: "worker"; id: string; fullName: string; role: UserRole };

export interface AuthenticatedRequest extends Request {
  auth: AuthPrincipal;
}
