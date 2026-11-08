export function createChatSendGuard() {
  let generation = 0;

  return {
    begin(groupId) {
      generation += 1;
      return { generation, groupId };
    },
    invalidate() {
      generation += 1;
    },
    isCurrent(request, currentGroupId) {
      return request.generation === generation && request.groupId === currentGroupId;
    },
  };
}
