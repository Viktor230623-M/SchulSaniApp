import { describe, expect, it, vi } from "vitest";
import { CryptoAuthenticationError } from "../../../paramedic-app/services/crypto/cryptoErrors";
import { rewrapPrivateKey, WrongEncryptionSecretError } from "../../../paramedic-app/services/crypto/rewrapPrivateKey";

function fakeCrypto() {
  const encrypt = vi.fn(async (value: Uint8Array, key: Uint8Array) => `${Buffer.from(key).toString()}:${Buffer.from(value).toString()}`);
  const crypto = {
    deriveKey: vi.fn(async (secret: string, salt: string) => Buffer.from(`${secret}:${salt}`)),
    decryptWithKey: vi.fn(async (encrypted: string, key: Uint8Array) => {
      const prefix = `${Buffer.from(key).toString()}:`;
      if (!encrypted.startsWith(prefix)) throw new CryptoAuthenticationError();
      return Buffer.from(encrypted.slice(prefix.length));
    }),
    generateSalt: vi.fn(async () => "new-account-salt"),
    encryptWithKey: encrypt,
  };
  return { crypto, encrypt };
}

describe("rewrapPrivateKey", () => {
  it("preserves the private key bytes while wrapping them with the chosen secret", async () => {
    const { crypto } = fakeCrypto();
    const privateKey = Buffer.from("account-private-key");
    const oldCiphertext = `old-secret:old-salt:${privateKey.toString()}`;

    const result = await rewrapPrivateKey(oldCiphertext, "old-salt", "old-secret", "new-secret", crypto);

    expect(result.privateKey).toEqual(privateKey);
    expect(result.saltEnc).toBe("new-account-salt");
    expect(result.encryptedPrivateKey).toBe(`new-secret:new-account-salt:${privateKey.toString()}`);
    expect(crypto.encryptWithKey).toHaveBeenCalledTimes(1);
  });

  it("does not encrypt or produce a replacement when the old secret is wrong", async () => {
    const { crypto, encrypt } = fakeCrypto();

    await expect(rewrapPrivateKey("old-secret:old-salt:private", "old-salt", "wrong", "new", crypto))
      .rejects.toBeInstanceOf(WrongEncryptionSecretError);
    expect(encrypt).not.toHaveBeenCalled();
  });

  it("propagates non-authentication failures without relabeling them as a wrong secret", async () => {
    const { crypto } = fakeCrypto();
    const failure = new Error("crypto backend unavailable");
    crypto.decryptWithKey.mockRejectedValueOnce(failure);

    await expect(rewrapPrivateKey("ciphertext", "old-salt", "old", "new", crypto))
      .rejects.toBe(failure);
  });

});
