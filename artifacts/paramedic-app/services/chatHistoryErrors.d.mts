export class ChatHistoryApiError extends Error {
  readonly code?: string;
  readonly validationMessage?: string;
  constructor(code?: string, validationMessage?: string);
}
export function describeChatHistoryError(error: unknown, translate: (key: string) => string): string;
export function isUnreadableChatMessageError(error: unknown): boolean;
