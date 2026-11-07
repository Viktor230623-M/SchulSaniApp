export function hasMultipleSelectableAccounts(accounts: readonly unknown[]): boolean {
  return accounts.length > 1;
}

export function canChooseAccount(anchor: { id: string; groupId: string | null; schoolId: string | null }, choice: {
  id: string; groupId: string | null; schoolId: string | null; isApproved: boolean;
}): boolean {
  return Boolean(anchor.groupId) && anchor.groupId === choice.groupId &&
    Boolean(anchor.schoolId) && anchor.schoolId === choice.schoolId && choice.isApproved;
}

export function isSelectionCapabilityActive(capability: { usedAt: Date | null; expiresAt: Date }, now: Date): boolean {
  return capability.usedAt === null && capability.expiresAt.getTime() > now.getTime();
}
