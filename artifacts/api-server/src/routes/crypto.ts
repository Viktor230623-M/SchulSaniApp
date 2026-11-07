import { Router } from "express";
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, userCryptoKeysTable, schoolDeksTable, schoolDekWrapsTable, usersTable } from "@workspace/db";
import { requireAuth, requireAuthAllowUnconfirmedProfile, requirePermission, schoolIdOf, type AuthRequest } from "../middlewares/auth";
import {
  isValidCryptoBlob, isValidKeyVersion, isValidSalt,
  insertDekWrapIfAbsent, logCryptoGrant, schoolUserOrNull, upsertDekWrap, upsertUserCryptoKey,
} from "../lib/userCrypto";

const router = Router();

class DekVersionConflictError extends Error {}

// GET /crypto/key — eigenes Schluesselmaterial (nur Chiffrat und oeffentliche Teile).
// Bewusst ohne Namensbestaetigung: Der Erst-Login erzeugt das Paar, bevor der
// Name bestaetigt ist (frisches lokales oder OIDC-Konto). Es ist ausschliesslich
// das eigene Material des Nutzers; die Sperre gilt weiterhin fuer alle Routen,
// die fremde oder Gesundheitsdaten beruehren.
router.get("/key", requireAuthAllowUnconfirmedProfile, async (req: AuthRequest, res) => {
  const [row] = await db
    .select()
    .from(userCryptoKeysTable)
    .where(eq(userCryptoKeysTable.userId, req.user!.userId))
    .limit(1);
  const [user] = await db.select({ configuredAt: usersTable.cryptoSecretConfiguredAt }).from(usersTable).where(eq(usersTable.id, req.user!.userId)).limit(1);
  if (!row) {
    res.json({ hasKeypair: false, cryptoSecretConfigured: false });
    return;
  }
  res.json({
    hasKeypair: true,
    publicKey: row.publicKey,
    encryptedPrivateKey: row.encryptedPrivateKey,
    saltEnc: row.saltEnc,
    keyVersion: row.keyVersion,
    cryptoSecretConfigured: user?.configuredAt !== null && user?.configuredAt !== undefined,
  });
});

// PUT /crypto/key — eigenes Schluesselpaar registrieren oder ersetzen.
// Der private Schluessel kommt nur verschluesselt an; der KEK bleibt auf dem Geraet.
// Wie GET ohne Namensbestaetigung, damit Erst-Login und Entsperr-Screen das
// Paar anlegen koennen.
router.put("/key", requireAuthAllowUnconfirmedProfile, async (req: AuthRequest, res) => {
  const body = req.body as { publicKey?: unknown; encryptedPrivateKey?: unknown; saltEnc?: unknown };
  if (!isValidCryptoBlob(body.publicKey) || !isValidCryptoBlob(body.encryptedPrivateKey) || !isValidSalt(body.saltEnc)) {
    res.status(400).json({ error: "Schluesselmaterial ist ungueltig." });
    return;
  }
  const [inserted] = await db.transaction(async (tx) => {
    const [created] = await tx.insert(userCryptoKeysTable).values({
      userId: req.user!.userId,
      publicKey: body.publicKey as string,
      encryptedPrivateKey: body.encryptedPrivateKey as string,
      saltEnc: body.saltEnc as string,
    }).onConflictDoNothing().returning({ userId: userCryptoKeysTable.userId });
    if (!created) return [undefined] as const;
    await tx.update(usersTable).set({ cryptoSecretConfiguredAt: new Date(), updatedAt: new Date() }).where(eq(usersTable.id, req.user!.userId));
    return [created] as const;
  });
  if (!inserted) {
    res.status(409).json({ error: "Für dieses Konto ist bereits Schlüsselmaterial eingerichtet." });
    return;
  }
  res.json({ ok: true });
});

// Rewraps the same account private key under a newly selected encryption secret.
// The public key and every school DEK wrap remain untouched. Version matching
// prevents a stale device from overwriting a newer key rotation.
router.put("/key/rewrap", requireAuthAllowUnconfirmedProfile, async (req: AuthRequest, res) => {
  const body = req.body as { expectedKeyVersion?: unknown; encryptedPrivateKey?: unknown; saltEnc?: unknown };
  if (!Number.isSafeInteger(body.expectedKeyVersion) || Number(body.expectedKeyVersion) < 1 ||
      !isValidCryptoBlob(body.encryptedPrivateKey) || !isValidSalt(body.saltEnc)) {
    res.status(400).json({ error: "Schlüsselmaterial ist ungültig." });
    return;
  }
  const updated = await db.transaction(async (tx) => {
    const [changed] = await tx.update(userCryptoKeysTable).set({
      encryptedPrivateKey: body.encryptedPrivateKey as string,
      saltEnc: body.saltEnc as string,
      keyVersion: sql`${userCryptoKeysTable.keyVersion} + 1`,
      updatedAt: new Date(),
    }).where(and(
      eq(userCryptoKeysTable.userId, req.user!.userId),
      eq(userCryptoKeysTable.keyVersion, Number(body.expectedKeyVersion)),
    )).returning({ userId: userCryptoKeysTable.userId });
    if (!changed) return false;
    await tx.update(usersTable).set({ cryptoSecretConfiguredAt: new Date(), updatedAt: new Date() }).where(eq(usersTable.id, req.user!.userId));
    return true;
  });
  if (!updated) {
    res.status(409).json({ error: "Schlüsselmaterial wurde auf einem anderen Gerät geändert. Lade es neu und versuche es erneut." });
    return;
  }
  res.json({ ok: true });
});

// GET /crypto/keys — oeffentliche Schluessel der Schule (fuer das DEK-Wrapping).
// Oeffentliche Schluessel sind keine Geheimnisse; der Client pinnt sie lokal
// (TOFU), damit ein boeswilliger Server keinen stillen Austausch bewerkstelligen kann.
router.get("/keys", requireAuth, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const rows = await db
    .select({ userId: usersTable.id, publicKey: userCryptoKeysTable.publicKey })
    .from(usersTable)
    .innerJoin(userCryptoKeysTable, eq(userCryptoKeysTable.userId, usersTable.id))
    .where(eq(usersTable.schoolId, schoolId));
  res.json({ keys: rows });
});

// GET /crypto/dek — die fuer den Aufrufer verpackten DEKs.
router.get("/dek", requireAuth, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const [latest] = await db
    .select({ version: schoolDeksTable.version })
    .from(schoolDeksTable)
    .where(eq(schoolDeksTable.schoolId, schoolId))
    .orderBy(desc(schoolDeksTable.version))
    .limit(1);
  const wraps = await db
    .select({
      dekVersion: schoolDekWrapsTable.dekVersion,
      wrappedDek: schoolDekWrapsTable.wrappedDek,
      createdAt: schoolDekWrapsTable.createdAt,
    })
    .from(schoolDekWrapsTable)
    .where(and(eq(schoolDekWrapsTable.schoolId, schoolId), eq(schoolDekWrapsTable.userId, req.user!.userId)))
    .orderBy(desc(schoolDekWrapsTable.dekVersion));
  res.json({ latestVersion: latest?.version ?? null, wraps });
});

// POST /crypto/dek — DEK-Version anlegen (Init) und den Umschlag fuer sich selbst ablegen.
// Das Verpacken passiert client-seitig; der Server sieht nur den Umschlag.
router.post("/dek", requireAuth, requirePermission("reports.read_all", "reports.see_patient_info"), async (req: AuthRequest, res) => {
  const body = req.body as { wrappedDek?: unknown; dekVersion?: unknown };
  const wrappedDek = body.wrappedDek;
  const dekVersion = body.dekVersion;
  if (!isValidCryptoBlob(wrappedDek) || !isValidKeyVersion(dekVersion)) {
    res.status(400).json({ error: "Umschlag oder Version ist ungueltig." });
    return;
  }
  const schoolId = schoolIdOf(req);
  const [me] = await db
    .select({ firstName: usersTable.firstName, lastName: usersTable.lastName })
    .from(usersTable)
    .where(eq(usersTable.id, req.user!.userId));
  const actorName = `${me?.firstName ?? ""} ${me?.lastName ?? ""}`.trim() || null;

  try {
    await db.transaction(async (tx) => {
      const [latest] = await tx
        .select({ version: schoolDeksTable.version })
        .from(schoolDeksTable)
        .where(eq(schoolDeksTable.schoolId, schoolId))
        .orderBy(desc(schoolDeksTable.version))
        .limit(1);
      const expectedVersion = (latest?.version ?? 0) + 1;
      if (dekVersion !== expectedVersion) throw new DekVersionConflictError();

      // The unique school/version constraint arbitrates concurrent creators.
      // Only the request that inserted the version may write its wrap.
      const [createdVersion] = await tx
        .insert(schoolDeksTable)
        .values({ schoolId, version: dekVersion })
        .onConflictDoNothing()
        .returning({ version: schoolDeksTable.version });
      if (!createdVersion) throw new DekVersionConflictError();

      // Use insert rather than the grant upsert helper: even an orphaned wrap
      // must never be replaced by a newly generated, unrelated key.
      const [createdWrap] = await tx
        .insert(schoolDekWrapsTable)
        .values({
          id: randomUUID(),
          schoolId,
          dekVersion,
          userId: req.user!.userId,
          wrappedDek,
          grantedBy: req.user!.userId,
        })
        .onConflictDoNothing()
        .returning({ id: schoolDekWrapsTable.id });
      if (!createdWrap) throw new DekVersionConflictError();

      await logCryptoGrant(tx, {
        schoolId,
        actorId: req.user!.userId,
        actorName,
        targetUserId: req.user!.userId,
        action: dekVersion === 1 ? "init" : "grant",
        dekVersion,
      });
    });
  } catch (error) {
    if (!(error instanceof DekVersionConflictError)) throw error;
    res.status(409).json({
      code: "DEK_VERSION_CONFLICT",
      error: "Die Schluesselversion wurde zwischenzeitlich geaendert. Bitte lade den aktuellen Stand neu.",
    });
    return;
  }
  res.status(201).json({ dekVersion });
});

// POST /crypto/dek/grant — Umschlag fuer eine andere Person ablegen (Grant oder Recovery).
// Nur Personen mit Protokoll-/Patientenrecht duerfen verteilen; das Verpacken
// selbst geschieht in ihrem Client. Kein Master-Schluessel auf dem Server.
router.post("/dek/grant", requireAuth, requirePermission("reports.read_all", "reports.see_patient_info"), async (req: AuthRequest, res) => {
  const body = req.body as { targetUserId?: unknown; wrappedDek?: unknown; dekVersion?: unknown; recover?: unknown };
  const targetUserId = body.targetUserId;
  const wrappedDek = body.wrappedDek;
  const dekVersion = body.dekVersion;
  const recover = body.recover === true;
  if (recover && req.user?.isOwner !== true) {
    res.status(403).json({ error: "Nur der Schuleigentuemer darf einen Umschlag ersetzen." });
    return;
  }
  if (
    typeof targetUserId !== "string" || targetUserId.length === 0 || targetUserId.length > 100 ||
    !isValidCryptoBlob(wrappedDek) || !isValidKeyVersion(dekVersion)
  ) {
    res.status(400).json({ error: "Zielperson oder Umschlag ist ungueltig." });
    return;
  }
  const schoolId = schoolIdOf(req);
  const target = await schoolUserOrNull(schoolId, targetUserId);
  if (!target) {
    res.status(404).json({ error: "Zielperson ist nicht Teil der Schule." });
    return;
  }
  const [me] = await db
    .select({ firstName: usersTable.firstName, lastName: usersTable.lastName })
    .from(usersTable)
    .where(eq(usersTable.id, req.user!.userId));
  const actorName = `${me?.firstName ?? ""} ${me?.lastName ?? ""}`.trim() || null;

  const inserted = await db.transaction(async (tx) => {
    const input = {
      schoolId,
      userId: target.id,
      dekVersion,
      wrappedDek,
      grantedBy: req.user!.userId,
    };
    if (recover) {
      await upsertDekWrap(tx, input);
    } else if (!await insertDekWrapIfAbsent(tx, input)) {
      return false;
    }
    await logCryptoGrant(tx, {
      schoolId,
      actorId: req.user!.userId,
      actorName,
      targetUserId: target.id,
      action: recover ? "recover" : "grant",
      dekVersion,
    });
    return true;
  });
  if (!inserted) {
    res.status(409).json({ error: "Fuer diese Person ist bereits ein Umschlag vorhanden." });
    return;
  }
  res.status(201).json({ dekVersion });
});

export default router;
