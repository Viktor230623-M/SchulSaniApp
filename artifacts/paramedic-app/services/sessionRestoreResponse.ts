export interface RestoredSessionPayload {
  token: string;
  user: Record<string, unknown>;
  permissions: string[];
}

/**
 * Treat only an explicit unauthenticated response as a signed out session.
 * Server failures and unreadable or incomplete success bodies remain retryable.
 */
export async function parseSessionRestoreResponse(
  response: Pick<Response, "ok" | "status" | "json">,
): Promise<RestoredSessionPayload | null> {
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Session restore failed.");

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error("Session restore returned unreadable data.");
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Session restore returned an invalid response.");
  }

  const payload = data as Record<string, unknown>;
  const user = payload.user;
  const permissions = payload.permissions;
  if (
    typeof payload.token !== "string" ||
    payload.token.length === 0 ||
    !user ||
    typeof user !== "object" ||
    Array.isArray(user) ||
    typeof (user as Record<string, unknown>).id !== "string" ||
    !Array.isArray(permissions) ||
    permissions.some((permission) => typeof permission !== "string")
  ) {
    throw new Error("Session restore returned incomplete data.");
  }

  return {
    token: payload.token,
    user: user as Record<string, unknown>,
    permissions,
  };
}
