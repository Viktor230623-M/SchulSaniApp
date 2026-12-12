export interface CryptoKeyStatusResponse {
  hasKeypair: boolean;
  publicKey?: string;
  encryptedPrivateKey?: string;
  saltEnc?: string;
  keyVersion?: number;
  cryptoSecretConfigured?: boolean;
}

/** Treat absence as authoritative only when the server returned a complete success response. */
export async function parseCryptoKeyStatusResponse(
  response: Pick<Response, "ok" | "json">,
): Promise<CryptoKeyStatusResponse> {
  if (!response.ok) throw new Error("Could not load encryption key status.");

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The encryption key status response was incomplete.");
  }

  if (!payload || typeof payload !== "object") {
    throw new Error("The encryption key status response was incomplete.");
  }
  const data = payload as Record<string, unknown>;
  if (typeof data.hasKeypair !== "boolean") {
    throw new Error("The encryption key status response was incomplete.");
  }
  if (!data.hasKeypair) return { hasKeypair: false };

  if (
    typeof data.publicKey !== "string" || data.publicKey.length === 0 ||
    typeof data.encryptedPrivateKey !== "string" || data.encryptedPrivateKey.length === 0 ||
    typeof data.saltEnc !== "string" || data.saltEnc.length === 0
  ) {
    throw new Error("The encryption key response was incomplete.");
  }
  if (data.keyVersion !== undefined && (
    typeof data.keyVersion !== "number" || !Number.isSafeInteger(data.keyVersion) || data.keyVersion < 1
  )) {
    throw new Error("The encryption key response was incomplete.");
  }

  return {
    hasKeypair: true,
    publicKey: data.publicKey,
    encryptedPrivateKey: data.encryptedPrivateKey,
    saltEnc: data.saltEnc,
    ...(typeof data.keyVersion === "number" ? { keyVersion: data.keyVersion } : {}),
    ...(typeof data.cryptoSecretConfigured === "boolean" ? { cryptoSecretConfigured: data.cryptoSecretConfigured } : {}),
  };
}

/** A failed or malformed status lookup must keep protected app areas locked for retry. */
export async function resolveCryptoLockedState(
  response: Pick<Response, "ok" | "json">,
  isUnlocked: () => boolean,
): Promise<boolean> {
  try {
    await parseCryptoKeyStatusResponse(response);
    // A new account also needs the recovery route to create its first keypair.
    return !isUnlocked();
  } catch {
    return true;
  }
}
