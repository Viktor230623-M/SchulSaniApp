import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable, sessionsTable } from "@workspace/db";
import { permissionsForUser } from "../lib/rolePermissions";
import { isSessionValid, type SessionTimestamps } from "../lib/sessionRules";
import { logError } from "../lib/logger";

const _jwtSecretRaw = process.env["JWT_SECRET"];
if (!_jwtSecretRaw || _jwtSecretRaw.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters");
}
const JWT_SECRET: string = _jwtSecretRaw;

export interface JwtPayload {
  userId: string;
  role: string;
  iat?: number;
  permissions?: string[];
  authTime?: number;
  passwordVersion: number;
  schoolId?: string | null;
  /** Primaerschluessel der sessions-Zeile, die dieses Token traegt und widerrufbar macht. */
  sid: string;
  /** Aus der Datenbank, nie aus dem Token: Eigentum kann jederzeit wechseln. */
  isOwner?: boolean;
}

export interface AuthRequest extends Request {
  user?: JwtPayload;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "24h" });
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as unknown as JwtPayload;
  } catch {
    return null;
  }
}

interface LiveUser {
  role: string;
  isOwner: boolean;
  isApproved: boolean;
  permissions: string[];
  profileConfirmedAt: Date | null;
  mustChangePassword: boolean;
  oneTimePasswordExpiresAt: Date | null;
  passwordVersion: number;
  schoolId: string | null;
  expires: number;
}

const USER_CACHE_TTL_MS = 60_000;
const userCache = new Map<string, LiveUser>();

export function invalidateUserCache(userId: string): void {
  userCache.delete(userId);
}

export function invalidateRoleCache(roleKey: string): void {
  for (const [userId, entry] of userCache.entries()) {
    if (entry.role === roleKey) userCache.delete(userId);
  }
}

export function invalidateAllRoleCaches(): void {
  userCache.clear();
}

async function getLiveUser(userId: string): Promise<LiveUser | null> {
  const cached = userCache.get(userId);
  if (cached && cached.expires > Date.now()) return cached;

  const rows = await db
    .select({
      role: usersTable.role,
      isOwner: usersTable.isOwner,
      isApproved: usersTable.isApproved,
      schoolId: usersTable.schoolId,
      profileConfirmedAt: usersTable.profileConfirmedAt,
      mustChangePassword: usersTable.mustChangePassword,
      oneTimePasswordExpiresAt: usersTable.oneTimePasswordExpiresAt,
      passwordVersion: usersTable.passwordVersion,
    })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  const row = rows[0];
  if (!row) {
    userCache.delete(userId);
    return null;
  }
  const entry: LiveUser = {
    role: row.role,
    isOwner: row.isOwner,
    isApproved: row.isApproved,
    permissions: await permissionsForUser(row),
    profileConfirmedAt: row.profileConfirmedAt,
    mustChangePassword: row.mustChangePassword,
    oneTimePasswordExpiresAt: row.oneTimePasswordExpiresAt,
    passwordVersion: row.passwordVersion,
    schoolId: row.schoolId,
    expires: Date.now() + USER_CACHE_TTL_MS,
  };
  userCache.set(userId, entry);
  return entry;
}

async function authenticate(req: AuthRequest, res: Response, allowPasswordChange = false): Promise<LiveUser | null> {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

  if (!token) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: "Invalid or expired token" });
    return null;
  }

  if (typeof payload.sid !== "string" || payload.sid.length === 0) {
    res.status(401).json({ error: "Invalid or expired token", code: "token_reissue_required" });
    return null;
  }

  let session: ({ userId: string } & SessionTimestamps) | undefined;
  try {
    const rows = await db
      .select({
        userId: sessionsTable.userId,
        revokedAt: sessionsTable.revokedAt,
        expiresAt: sessionsTable.expiresAt,
        absoluteExpiresAt: sessionsTable.absoluteExpiresAt,
      })
      .from(sessionsTable)
      .where(eq(sessionsTable.id, payload.sid))
      .limit(1);
    session = rows[0];
  } catch (err) {
    // Nur die Fehlerklasse loggen, nie err selbst: DrizzleQueryError haengt
    // die SQL-Query und ihre Parameter (hier: die sid) an err.message an.
    const kind = err instanceof Error ? err.constructor.name : "UnknownError";
    console.error("Auth session lookup failed", kind);
    res.status(500).json({ error: "Internal server error" });
    return null;
  }
  // Keine Zeile, fremder Nutzer, widerrufen oder abgelaufen: dieselbe Antwort
  // in allen Faellen, damit sie nicht verraet, welcher Fall vorlag. Die
  // Sitzungsfristen gelten damit auch fuer Bearer-Tokens, nicht nur fuer Cookies.
  if (!session || session.userId !== payload.userId || !isSessionValid(session, new Date())) {
    res.status(401).json({ error: "Invalid or expired token", code: "token_revoked" });
    return null;
  }

  let live: LiveUser | null;
  try {
    live = await getLiveUser(payload.userId);
  } catch (err) {
    logError("Auth user lookup failed", err);
    res.status(500).json({ error: "Internal server error" });
    return null;
  }
  if (!live || !live.isApproved) {
    res.status(401).json({ error: "Invalid or expired token" });
    return null;
  }
  if (!live.schoolId) {
    res.status(403).json({ error: "Schulkontext fehlt" });
    return null;
  }
  if (typeof payload.passwordVersion !== "number" || payload.passwordVersion !== live.passwordVersion) {
    res.status(401).json({ error: "Invalid or expired token" });
    return null;
  }
  if (live.mustChangePassword && !allowPasswordChange) {
    res.status(403).json({ error: "Passwortwechsel erforderlich", code: "PASSWORD_CHANGE_REQUIRED" });
    return null;
  }
  req.user = {
    userId: payload.userId,
    role: live.role,
    permissions: live.permissions,
    iat: payload.iat,
    authTime: payload.authTime ?? payload.iat,
    passwordVersion: live.passwordVersion,
    schoolId: live.schoolId,
    sid: payload.sid,
    isOwner: live.isOwner,
  };
  return live;
}

export function schoolIdOf(req: AuthRequest): string {
  const schoolId = req.user?.schoolId;
  if (!schoolId) throw new MissingSchoolContextError();
  return schoolId;
}

export class MissingSchoolContextError extends Error {
  constructor() {
    super("Schulkontext fehlt");
    this.name = "MissingSchoolContextError";
  }
}

export function requireSchool(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user?.schoolId) {
    res.status(403).json({ error: "Schulkontext fehlt" });
    return;
  }
  next();
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const live = await authenticate(req, res);
  if (!live) return;
  if (!live.profileConfirmedAt) {
    res.status(403).json({ error: "Name noch nicht bestaetigt", code: "PROFILE_NOT_CONFIRMED" });
    return;
  }
  next();
}

export async function requireAuthAllowUnconfirmedProfile(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const live = await authenticate(req, res);
  if (!live) return;
  next();
}

export async function requireAuthForPasswordChange(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const live = await authenticate(req, res, true);
  if (!live) return;
  if (live.mustChangePassword && live.oneTimePasswordExpiresAt && live.oneTimePasswordExpiresAt.getTime() <= Date.now()) {
    res.status(401).json({ error: "Einmal-Passwort abgelaufen" });
    return;
  }
  next();
}

export async function requireAuthForLogout(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const live = await authenticate(req, res, true);
  if (!live) return;
  next();
}

import { type PermissionKey } from "../lib/permissions";

export function requirePermission(...perms: PermissionKey[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) { res.status(403).json({ error: "Forbidden" }); return; }
    const rolePerms: readonly string[] = req.user.permissions ?? [];
    const ok = perms.every((p) => rolePerms.includes(p));
    if (!ok) { res.status(403).json({ error: "Forbidden - missing permission" }); return; }
    next();
  };
}
