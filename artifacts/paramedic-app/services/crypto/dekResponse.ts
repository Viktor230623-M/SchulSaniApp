export interface DekWrap {
  dekVersion: number;
  wrappedDek: string;
}

export interface DekWrapResponse {
  latestVersion: number | null;
  wraps: DekWrap[];
}

/** Parse only a successful, complete response from the authoritative DEK endpoint. */
export async function parseDekWrapResponse(
  response: Pick<Response, "ok" | "json">,
): Promise<DekWrapResponse> {
  if (!response.ok) {
    throw new Error("Could not load the current encryption key state.");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The encryption key response was incomplete.");
  }

  if (!payload || typeof payload !== "object") {
    throw new Error("The encryption key response was incomplete.");
  }

  const data = payload as Record<string, unknown>;
  const latestVersion = data.latestVersion;
  const wraps = data.wraps;
  const validLatest = latestVersion === null
    || (typeof latestVersion === "number" && Number.isSafeInteger(latestVersion) && latestVersion >= 1);
  if (!validLatest || !Array.isArray(wraps)) {
    throw new Error("The encryption key response was incomplete.");
  }

  const validWraps = wraps.every((wrap) => {
    if (!wrap || typeof wrap !== "object") return false;
    const item = wrap as Record<string, unknown>;
    return typeof item.dekVersion === "number"
      && Number.isSafeInteger(item.dekVersion)
      && item.dekVersion >= 1
      && typeof item.wrappedDek === "string"
      && item.wrappedDek.length > 0
      && latestVersion !== null
      && item.dekVersion <= latestVersion;
  });
  if (!validWraps || (latestVersion === null && wraps.length > 0)) {
    throw new Error("The encryption key response was incomplete.");
  }

  return {
    latestVersion: latestVersion as number | null,
    wraps: wraps.map((wrap) => ({
      dekVersion: (wrap as Record<string, unknown>).dekVersion as number,
      wrappedDek: (wrap as Record<string, unknown>).wrappedDek as string,
    })),
  };
}
