import { CryptoAuthenticationError } from "./cryptoErrors";

export interface PrivateKeyCryptoOps {
  deriveKey(secret: string, salt: string): Promise<Uint8Array>;
  decryptWithKey(encrypted: string, key: Uint8Array): Promise<Uint8Array>;
  generateSalt(): Promise<string>;
  encryptWithKey(value: Uint8Array, key: Uint8Array): Promise<string>;
}

export class WrongEncryptionSecretError extends Error {
  constructor() {
    super("Das bisherige Verschlüsselungsgeheimnis ist falsch.");
    this.name = "WrongEncryptionSecretError";
  }
}

/** Rewrap only the encrypted private key. The public key and DEK wraps are never inputs. */
export async function rewrapPrivateKey(
  encryptedPrivateKey: string,
  currentSalt: string,
  currentSecret: string,
  newSecret: string,
  crypto: PrivateKeyCryptoOps,
): Promise<{ encryptedPrivateKey: string; saltEnc: string; kek: Uint8Array; privateKey: Uint8Array }> {
  const oldKek = await crypto.deriveKey(currentSecret, currentSalt);
  let privateKey: Uint8Array;
  try {
    privateKey = await crypto.decryptWithKey(encryptedPrivateKey, oldKek);
  } catch (cause) {
    if (!(cause instanceof CryptoAuthenticationError)) throw cause;
    throw new WrongEncryptionSecretError();
  }
  const saltEnc = await crypto.generateSalt();
  const kek = await crypto.deriveKey(newSecret, saltEnc);
  const rewrapped = await crypto.encryptWithKey(privateKey, kek);
  return { encryptedPrivateKey: rewrapped, saltEnc, kek, privateKey };
}
