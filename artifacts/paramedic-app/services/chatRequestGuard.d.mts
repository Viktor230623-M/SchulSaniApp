export interface ChatRequestGuard {
  begin(): number;
  invalidate(): void;
  isCurrent(request: number): boolean;
}

export function createChatRequestGuard(): ChatRequestGuard;
