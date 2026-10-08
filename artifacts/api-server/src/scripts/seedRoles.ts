// Legt die Vorlagenrollen (Leitung, Sanitaeter, Lehrkraft) fuer eine Schule
// an, falls sie fehlen. Vorhandene Rollen bleiben unveraendert.
//
//   npx tsx src/scripts/seedRoles.ts <schoolId>
import { pool } from "@workspace/db";
import { ensureTenantRoles } from "../lib/rolePermissions";

const schoolId = process.argv[2];
if (!schoolId) {
  console.error("Aufruf: npx tsx src/scripts/seedRoles.ts <schoolId>");
  process.exit(1);
}

await ensureTenantRoles(schoolId);
await pool.end();
console.log(`Vorlagenrollen fuer ${schoolId} sind vorhanden.`);
