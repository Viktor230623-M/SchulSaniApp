export class ChatHistoryApiError extends Error {
  constructor(code, validationMessage) {
    super(code ?? 'CHAT_HISTORY_REQUEST_FAILED');
    this.name = 'ChatHistoryApiError';
    this.code = code;
    this.validationMessage = validationMessage;
  }
}

export function describeChatHistoryError(error, translate) {
  if (error?.code === 'CHAT_KEY_UNAVAILABLE') return translate('historyKeyUnavailable');
  if (error?.code === 'CHAT_KEY_SETUP_REQUIRED') return translate('historyKeySetupRequired');
  if (error?.name === 'CryptoAuthenticationError' || error?.name === 'CryptoDataError') {
    return translate('historyKeyVerificationFailed');
  }
  if (typeof error?.validationMessage === 'string') return error.validationMessage;
  return translate('error');
}

export function isUnreadableChatMessageError(error) {
  return error?.name === 'CryptoAuthenticationError' ||
    error?.name === 'CryptoDataError' ||
    error instanceof SyntaxError;
}
