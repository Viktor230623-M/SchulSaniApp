const REDACTED = "[REDACTED]";

/**
 * Removes common credential and contact patterns from diagnostic text.
 * Pattern based redaction reduces exposure but cannot identify every form of
 * personal or sensitive data.
 */
export function redactCrashText(value: string, maxLength: number): string {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, `Bearer ${REDACTED}`)
    .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g, REDACTED)
    .replace(/([?&][^=&#\s"'<>]+)=([^&#\s"'<>]*)/g, `$1=${REDACTED}`)
    .replace(/\b([A-Z0-9._%+-]+)@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, REDACTED)
    .replace(
      /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|authorization|auth|client[_-]?secret)(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&]+)/gi,
      `$1$2${REDACTED}`,
    )
    .slice(0, maxLength);
}
