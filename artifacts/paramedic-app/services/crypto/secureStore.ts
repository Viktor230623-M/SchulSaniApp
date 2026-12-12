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
 * (Android) -- nicht in normales Storage. Das Schluesselmaterial bleibt
 * verschluesselt; auf Native wird der KEK separat fuer automatisches
 * Entsperren in der Keychain gespeichert. Der entschluesselte private
 * Schluessel lebt nur im Sitzungsspeicher. WHEN_UNLOCKED_THIS_DEVICE_ONLY
 * verhindert iCloud/Keychain-Sync. Im Web gibt es keine Ablage.
 *
 * Die Ablage ist ein reiner Offline-Fallback -- die Quelle der Wahrheit bleibt
 * der Server (PUT /crypto/key). Sie ist nie die einzige Kopie.
 */

const BIOMETRIC_KEY_PREFIX = "crypto_biometric_kek_v1_";
const DEVICE_KEY_PREFIX = "crypto_device_kek_v1_";

async function biometricKeyName(userId: string): Promise<string> {
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, userId);
  return `${BIOMETRIC_KEY_PREFIX}${digest.slice(0, 32)}`;
}

async function biometricPreferenceName(userId: string): Promise<string> {
  return `${BIOMETRIC_KEY_PREFIX}enabled_${(await biometricKeyName(userId)).slice(BIOMETRIC_KEY_PREFIX.length)}`;
}

async function deviceKeyName(userId: string): Promise<string> {
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, userId);
  return `${DEVICE_KEY_PREFIX}${digest.slice(0, 32)}`;
}

/** A device bound key can reopen the session while this phone is unlocked. */
export async function writeDeviceUnlockKey(userId: string, keyBase64: string): Promise<void> {
  if (Platform.OS === "web") return;
  await SecureStore.setItemAsync(await deviceKeyName(userId), keyBase64, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function readDeviceUnlockKey(userId: string): Promise<string | null> {
  if (Platform.OS === "web") return null;
  return SecureStore.getItemAsync(await deviceKeyName(userId));
}

export async function clearDeviceUnlockKey(userId: string): Promise<void> {
  if (Platform.OS === "web") return;
  await SecureStore.deleteItemAsync(await deviceKeyName(userId));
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
