export function createPasswordChangePayload(currentProof: string, newProof: string, newLoginSalt: string) {
  return { currentProof, newProof, newLoginSalt };
}
