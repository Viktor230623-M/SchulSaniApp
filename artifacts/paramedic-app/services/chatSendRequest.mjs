const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

/** Builds the only request fields accepted by POST /chat/groups/:id/messages. */
export function buildChatSendPayload({ clientMessageId, contentEncrypted, keyVersion }) {
  return { clientMessageId, contentEncrypted, keyVersion };
}

/** Mirrors the server's message schema at the client boundary for regression checks. */
export function isValidChatSendPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const keys = Object.keys(payload).sort();
  if (keys.join(',') !== 'clientMessageId,contentEncrypted,keyVersion') return false;
  return typeof payload.clientMessageId === 'string' &&
    UUID_PATTERN.test(payload.clientMessageId) &&
    typeof payload.contentEncrypted === 'string' &&
    payload.contentEncrypted.length >= 72 &&
    payload.contentEncrypted.length <= 8192 &&
    BASE64_PATTERN.test(payload.contentEncrypted) &&
    typeof payload.keyVersion === 'number' &&
    Number.isInteger(payload.keyVersion) &&
    payload.keyVersion >= 1 &&
    payload.keyVersion <= 2_147_483_647;
}
