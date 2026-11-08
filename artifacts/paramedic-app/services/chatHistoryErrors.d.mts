export class ChatHistoryApiError extends Error {
  readonly code?: string;
  constructor(code?: string);
}
export function describeChatHistoryError(error: unknown, translate: (key: string) => string): string;
export function isUnreadableChatMessageError(error: unknown): boolean;
