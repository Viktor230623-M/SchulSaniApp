import AsyncStorage from "@react-native-async-storage/async-storage";

import type { IncidentReport } from "@/models";
import * as keyManager from "./crypto/keyManager";

const KEY_PREFIX = "incident-draft-v1:";
const USE_MEMORY_ONLY_DEMO_DRAFTS = process.env["EXPO_PUBLIC_DEMO"] === "1";
const pendingWrites = new Map<string, Promise<void>>();
// The demo creates a fresh, session-only encryption key on every launch, so
// its encrypted drafts must not outlive that key in persistent storage.
const demoDrafts = new Map<string, string>();

export interface IncidentDraftEnvelope {
  savedAt: string;
  payload: Partial<IncidentReport>;
}

function storageKey(userId: string, reportId: string): string {
  return `${KEY_PREFIX}${userId}:${reportId}`;
}

function enqueueWrite(key: string, write: () => Promise<void>): Promise<void> {
  const previous = pendingWrites.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(write);
  pendingWrites.set(key, next);
  return next.finally(() => {
    if (pendingWrites.get(key) === next) pendingWrites.delete(key);
  });
}

export function saveIncidentDraft(
  userId: string,
  reportId: string,
  payload: Partial<IncidentReport>,
): Promise<void> {
  const key = storageKey(userId, reportId);
  return enqueueWrite(key, async () => {
    const kek = keyManager.getKek();
    if (!kek) throw new Error("Entwurf kann ohne entsperrte Verschluesselung nicht gespeichert werden.");

    const envelope: IncidentDraftEnvelope = {
      savedAt: new Date().toISOString(),
      payload,
    };
    const ciphertext = await keyManager.encryptJson(envelope, kek);
    if (USE_MEMORY_ONLY_DEMO_DRAFTS) {
      demoDrafts.set(key, ciphertext);
      return;
    }
    await AsyncStorage.setItem(key, ciphertext);
  });
}

export async function loadIncidentDraft(
  userId: string,
  reportId: string,
): Promise<IncidentDraftEnvelope | null> {
  const key = storageKey(userId, reportId);
  const ciphertext = USE_MEMORY_ONLY_DEMO_DRAFTS
    ? demoDrafts.get(key) ?? null
    : await AsyncStorage.getItem(key);
  if (!ciphertext) return null;

  const kek = keyManager.getKek();
  if (!kek) throw new Error("Entwurf kann erst nach dem Entsperren gelesen werden.");

  return keyManager.decryptJson<IncidentDraftEnvelope>(ciphertext, kek);
}

export function clearIncidentDraft(userId: string, reportId: string): Promise<void> {
  const key = storageKey(userId, reportId);
  return enqueueWrite(key, async () => {
    if (USE_MEMORY_ONLY_DEMO_DRAFTS) {
      demoDrafts.delete(key);
      return;
    }
    await AsyncStorage.removeItem(key);
  });
}

/** True when report input of this user exists only on this device (not yet saved to the server). */
export async function hasIncidentDraftsForUser(userId: string): Promise<boolean> {
  const prefix = `${KEY_PREFIX}${userId}:`;
  if (USE_MEMORY_ONLY_DEMO_DRAFTS) {
    return Array.from(demoDrafts.keys()).some((key) => key.startsWith(prefix));
  }
  const keys = await AsyncStorage.getAllKeys();
  return keys.some((key) => key.startsWith(prefix));
}

export async function clearIncidentDraftsForUser(userId: string): Promise<void> {
  const prefix = `${KEY_PREFIX}${userId}:`;
  if (USE_MEMORY_ONLY_DEMO_DRAFTS) {
    const keys = new Set([...demoDrafts.keys(), ...pendingWrites.keys()]);
    await Promise.all(
      Array.from(keys)
        .filter((key) => key.startsWith(prefix))
        .map((key) => enqueueWrite(key, async () => { demoDrafts.delete(key); })),
    );
    return;
  }
  const keys = await AsyncStorage.getAllKeys();
  const ownKeys = keys.filter((key) => key.startsWith(prefix));
  await Promise.all(ownKeys.map((key) => enqueueWrite(key, () => AsyncStorage.removeItem(key))));
}
