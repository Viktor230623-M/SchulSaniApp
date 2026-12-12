/** Authentication failed while opening encrypted application data. */
export class CryptoAuthenticationError extends Error {
  constructor() {
    super("Encrypted data could not be authenticated.");
    this.name = "CryptoAuthenticationError";
  }
}

/** Encrypted input is malformed or incomplete; it must not be reported as a wrong secret. */
export class CryptoDataError extends Error {
  constructor() {
    super("Encrypted data is malformed or incomplete.");
    this.name = "CryptoDataError";
  }
}

/** The native encryption module did not install its JSI functions. */
export class NativeCryptoUnavailableError extends Error {
  constructor() {
    super("Native encryption is unavailable on this build.");
    this.name = "NativeCryptoUnavailableError";
  }
}
