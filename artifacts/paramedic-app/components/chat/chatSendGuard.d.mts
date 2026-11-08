export interface ChatSendRequest {
  generation: number;
  groupId: string;
}

export interface ChatSendGuard {
  begin(groupId: string): ChatSendRequest;
  invalidate(): void;
  isCurrent(request: ChatSendRequest, currentGroupId: string): boolean;
}

export function createChatSendGuard(): ChatSendGuard;
