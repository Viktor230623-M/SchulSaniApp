import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { keyMaterialStorageKey } from "./keyMaterialStorageKey";

/**
 * Ablage fuer das verschluesselte Schluesselmaterial (oeffentlicher Schluessel,
 * mit dem KEK verschluesseltes Chiffrat des privaten Schluessels, enc-Salt).
 *
 * Auf Native gehoert das Material in die Keychain (iOS) bzw. den Keystore
 * (Android) -- nicht in normales Storage. Hier wird ausschliesslich das
 * *Chiffrat* abgelegt; der KEK und der entschluesselte private Schluessel
 * leben nur im Speicher der Sitzung (keyManager). Web-Unlock-Fehlversuche
 * liegen separat in AsyncStorage, da der Web-Client keine native Keychain hat.
 * WHEN_UNLOCKED_THIS_DEVICE_ONLY
 * verhindert, dass iOS das Material ueber iCloud/Keychain-Sync auf andere
 * Geraete traegt. Im Web gibt es keine Ablage: dort bleibt alles in-memory.
 *
 * Die Ablage ist ein reiner Offline-Fallback -- die Quelle der Wahrheit bleibt
 * der Server (PUT /crypto/key). Sie ist nie die einzige Kopie.
 */

const BIOMETRIC_KEY_PREFIX = "crypto_biometric_kek_v1_";
const UNLOCK_FAILURE_PREFIX = "crypto_unlock_failures_v1_";
const memoryUnlockFailures = new Map<string, { count: number; blockedUntil: number }>();

async function unlockFailureName(userId: string): Promise<string> {
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, userId);
  return `${UNLOCK_FAILURE_PREFIX}${digest.slice(0, 32)}`;
}

async function readUnlockFailures(userId: string): Promise<{ count: number; blockedUntil: number }> {
  try {
    const key = await unlockFailureName(userId);
    const raw = Platform.OS === "web"
      ? await AsyncStorage.getItem(key)
      : await SecureStore.getItemAsync(key);
    if (!raw) return memoryUnlockFailures.get(userId) ?? { count: 0, blockedUntil: 0 };
    const value = JSON.parse(raw) as { count?: unknown; blockedUntil?: unknown };
    if (typeof value.count !== "number" || typeof value.blockedUntil !== "number") {
      return memoryUnlockFailures.get(userId) ?? { count: 0, blockedUntil: 0 };
    }
    return { count: Math.max(0, Math.min(30, Math.floor(value.count))), blockedUntil: Math.max(0, value.blockedUntil) };
  } catch { return memoryUnlockFailures.get(userId) ?? { count: 0, blockedUntil: 0 }; }
}

async function writeUnlockFailures(userId: string, value: { count: number; blockedUntil: number }): Promise<void> {
  memoryUnlockFailures.set(userId, value);
  try {
    const key = await unlockFailureName(userId);
    if (Platform.OS === "web") await AsyncStorage.setItem(key, JSON.stringify(value));
    else await SecureStore.setItemAsync(key, JSON.stringify(value), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } catch { /* Unlock remains available if secure storage cannot be written. */ }
}

export async function getUnlockCooldownMs(userId: string): Promise<number> {
  if (!userId) return 0;
  const value = await readUnlockFailures(userId);
  return Math.max(0, value.blockedUntil - Date.now());
}

export async function recordFailedUnlock(userId: string): Promise<number> {
  if (!userId) return 0;
  const previous = await readUnlockFailures(userId);
  const count = Math.min(30, previous.count + 1);
  // First five mistakes remain immediate. Thereafter cooldown grows from 5s
  // exponentially and caps at five minutes to avoid a permanent local lockout.
  const delay = count < 6 ? 0 : Math.min(300_000, 5_000 * 2 ** (count - 6));
  const value = { count, blockedUntil: delay ? Date.now() + delay : 0 };
  await writeUnlockFailures(userId, value);
  return delay;
}

export async function clearUnlockFailures(userId: string): Promise<void> {
  if (!userId) return;
  memoryUnlockFailures.delete(userId);
  try {
    const key = await unlockFailureName(userId);
    if (Platform.OS === "web") await AsyncStorage.removeItem(key);
    else await SecureStore.deleteItemAsync(key);
  } catch { /* Best effort reset. */ }
}

async function biometricKeyName(userId: string): Promise<string> {
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, userId);
  return `${BIOMETRIC_KEY_PREFIX}${digest.slice(0, 32)}`;
}

async function biometricPreferenceName(userId: string): Promise<string> {
  return `${BIOMETRIC_KEY_PREFIX}enabled_${(await biometricKeyName(userId)).slice(BIOMETRIC_KEY_PREFIX.length)}`;
}

export async function writeBiometricUnlockKey(userId: string, keyBase64: string, prompt?: string): Promise<void> {
  if (Platform.OS === "web") throw new Error("Biometric unlock is available on native devices only.");
  await SecureStore.setItemAsync(await biometricKeyName(userId), keyBase64, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    requireAuthentication: true,
    authenticationPrompt: prompt ?? "Unlock encryption with Face ID or Touch ID",
  });
  await AsyncStorage.setItem(await biometricPreferenceName(userId), "1");
}

export async function readBiometricUnlockKey(userId: string, prompt?: string): Promise<string | null> {
  if (Platform.OS === "web") return null;
  if ((await AsyncStorage.getItem(await biometricPreferenceName(userId))) !== "1") return null;
  return SecureStore.getItemAsync(await biometricKeyName(userId), {
    requireAuthentication: true,
    authenticationPrompt: prompt ?? "Unlock encryption with Face ID or Touch ID",
  });
}

export async function clearBiometricUnlockKey(userId: string): Promise<void> {
  if (Platform.OS === "web") return;
  await Promise.all([
    SecureStore.deleteItemAsync(await biometricKeyName(userId)),
    AsyncStorage.removeItem(await biometricPreferenceName(userId)),
  ]);
}

export async function isBiometricUnlockEnabled(userId: string): Promise<boolean> {
  if (Platform.OS === "web") return false;
  return (await AsyncStorage.getItem(await biometricPreferenceName(userId))) === "1";
}

export interface CachedKeyMaterial {
  publicKey: string;
  encryptedPrivateKey: string;
  saltEnc: string;
}

export async function keyMaterialStorageName(userId: string): Promise<string> {
  return keyMaterialStorageKey(userId, (value) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value));
}

export async function writeKeyMaterial(userId: string, data: CachedKeyMaterial): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await SecureStore.setItemAsync(await keyMaterialStorageName(userId), JSON.stringify(data), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } catch {
    // Keychain nicht verfuegbar oder voll: die Sitzung laeuft trotzdem
    // in-memory weiter, nur der Offline-Fallback fehlt.
  }
}

export async function readKeyMaterial(userId: string): Promise<CachedKeyMaterial | null> {
  if (Platform.OS === "web") return null;
  try {
    const raw = await SecureStore.getItemAsync(await keyMaterialStorageName(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedKeyMaterial>;
    if (
      typeof parsed.publicKey === "string" &&
      typeof parsed.encryptedPrivateKey === "string" &&
      typeof parsed.saltEnc === "string"
    ) {
      return parsed as CachedKeyMaterial;
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearKeyMaterial(userId: string): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await SecureStore.deleteItemAsync(await keyMaterialStorageName(userId));
  } catch {
    // Absichtlich still: Abmeldung muss immer gelingen.
  }
}
