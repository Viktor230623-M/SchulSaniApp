const SAFE_FIELD_MESSAGES = new Map([
  ['contentEncrypted', (message) => /too small|at least|72|minimum/i.test(message)
    ? 'Ciphertext is too short.'
    : 'Encrypted message is invalid.'],
  ['keyVersion', () => 'Chat key version is invalid.'],
  ['clientMessageId', () => 'Message retry identifier is invalid.'],
  ['cursor', () => 'Chat history cursor is invalid.'],
]);

/**
 * Converts only known chat validation paths into fixed, non-sensitive copy.
 * Raw server messages are never returned because validators can include input values.
 */
export function describeChatSendValidationError(response) {
  if (!response || typeof response !== 'object' || !Array.isArray(response.details)) return null;

  const safeDetails = [];
  for (const detail of response.details) {
    if (!detail || typeof detail !== 'object' || typeof detail.path !== 'string') continue;
    const formatMessage = SAFE_FIELD_MESSAGES.get(detail.path);
    if (!formatMessage) continue;
    const message = typeof detail.message === 'string' ? detail.message : '';
    const safeMessage = formatMessage(message);
    const entry = `${detail.path}: ${safeMessage}`;
    if (!safeDetails.includes(entry)) safeDetails.push(entry);
    if (safeDetails.length === 3) break;
  }

  return safeDetails.length ? safeDetails.join(' · ') : null;
}

/** Formats safe validation context for chat requests beyond message sends. */
export function describeChatRequestFailure(response, fallback) {
  return describeChatSendValidationError(response) ?? fallback;
}

const SAFE_CHAT_ERROR_CODES = new Map([
  ['CHAT_KEY_SETUP_REQUIRED', 'Die Chatverschlüsselung muss zuerst eingerichtet werden.'],
  ['CHAT_KEY_UNAVAILABLE', 'Der Chat-Schlüssel ist für dieses Konto nicht verfügbar.'],
  ['CHAT_KEY_VERSION_CONFLICT', 'Der Chat-Schlüssel wurde aktualisiert. Lade den Chat neu und versuche es erneut.'],
  ['CHAT_MESSAGE_ID_CONFLICT', 'Die Nachricht konnte nicht eindeutig zugeordnet werden. Bitte schreibe sie erneut.'],
  ['CHAT_ENCRYPTION_REQUIRED', 'Bitte aktualisiere die App, um Nachrichten sicher zu senden.'],
]);

/** Uses only fixed copy and known codes; raw server error strings can contain request data. */
export function describeChatSendFailure(response) {
  const details = describeChatRequestFailure(response, null);
  if (details) return details;
  if (!response || typeof response !== 'object') return 'Nachricht konnte nicht gesendet werden.';
  return SAFE_CHAT_ERROR_CODES.get(response.code) ?? 'Nachricht konnte nicht gesendet werden.';
}
