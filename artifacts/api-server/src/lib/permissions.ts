// Der Katalog liegt im gemeinsamen Paket, damit App und Server dieselben
// Schluessel und Bereiche kennen.
export {
  ESSENTIAL_PERMISSIONS,
  NON_PRIVILEGED_PERMISSIONS,
  OWNER_ONLY_PERMISSIONS,
  PERMISSIONS,
  PERMISSION_KEYS,
  isValidPermission,
  type PermissionDef,
  type PermissionKey,
} from "@workspace/domain";
