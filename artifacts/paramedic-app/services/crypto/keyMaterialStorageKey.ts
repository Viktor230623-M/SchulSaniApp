const KEY_PREFIX = "crypto_key_material_v1_";

export async function keyMaterialStorageKey(userId: string, digest: (value: string) => Promise<string>): Promise<string> {
  return `${KEY_PREFIX}${(await digest(userId)).slice(0, 32)}`;
}
