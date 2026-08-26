/**
 * Passwortrichtlinie fuer lokale Konten.
 *
 * Wichtig: Der Server sieht das Passwort nie -- der Client leitet daraus lokal
 * den Argon2id-Login-Proof ab (siehe services/crypto/keyManager.ts). Die
 * Richtlinie kann deshalb ausschliesslich hier greifen und muss vor jeder
 * Ableitung geprueft werden (Registrierung, Passwortwechsel, Zuruecksetzen).
 *
 * Die Regeln sind bewusst an einer Stelle definiert, damit alle drei Wege
 * dieselben Anforderungen stellen und die Checkliste in der Oberflaeche nicht
 * von der tatsaechlichen Pruefung abweichen kann.
 */

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 200;

/** Schluessel einer Regel; entspricht einem i18n-Key unter `auth.pwRule*`. */
export type PasswordRuleKey =
  | "length"
  | "lowercase"
  | "uppercase"
  | "digit"
  | "noCommon"
  | "noPersonal";

export const PASSWORD_RULE_ORDER: readonly PasswordRuleKey[] = [
  "length",
  "lowercase",
  "uppercase",
  "digit",
  "noCommon",
  "noPersonal",
];

/** Kontext fuer die "kein Bezug zur Person"-Regel. Alle Felder optional. */
export interface PasswordContext {
  email?: string | null;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

export interface PasswordCheck {
  /** Regel -> erfuellt. Enthaelt immer alle Regeln aus PASSWORD_RULE_ORDER. */
  rules: Record<PasswordRuleKey, boolean>;
  /** Erste nicht erfuellte Regel, sonst null. */
  firstFailed: PasswordRuleKey | null;
  /** true, wenn jede Regel erfuellt ist. */
  ok: boolean;
}

// Haeufige bzw. offensichtliche Passwoerter. Kleingeschrieben verglichen; die
// Liste bleibt bewusst kurz und schul-/appspezifisch statt einer Massenliste.
//
// Wichtig: Es wird nicht auf Teilstrings geprueft ("UiTest-1234" enthaelt
// "test" und "1234", ist aber kein schwaches Passwort). Abgelehnt wird nur,
// wenn der Eintrag als eigenstaendiges Wort im Passwort steht oder das
// Passwort selbst der Eintrag ist -- "mein passwort 1" und "passwort1"
// fallen darunter, ein gutes Passwort mit dem Teilstring "test" nicht.
const COMMON_PASSWORDS = [
  "password",
  "passwort",
  "passwort1",
  "geheim",
  "qwertz",
  "qwerty",
  "asdfgh",
  "123456",
  "1234567",
  "12345678",
  "123456789",
  "1234567890",
  "schulsani",
  "schulsaniapp",
  "sanitaeter",
  "sanitäter",
  "schule",
  "willkommen",
  "welcome",
  "letmein",
  "iloveyou",
  "admin",
  "test",
];

/**
 * true, wenn der Eintrag als eigenstaendiges Wort im Passwort steht.
 * Als Wortgrenzen gelten Anfang/Ende des Passworts und alle Zeichen, die
 * keine Buchstaben oder Ziffern sind. "passwort" in "mein-passwort-1"
 * zaehlt als Wort, in "meinpasswort1" nicht.
 */
function isStandaloneWord(haystack: string, word: string): boolean {
  let from = 0;
  while (true) {
    const start = haystack.indexOf(word, from);
    if (start === -1) return false;
    const before = start === 0 ? "" : haystack[start - 1];
    const after = start + word.length >= haystack.length ? "" : haystack[start + word.length];
    const isBoundary = (ch: string) => ch === "" || !/[a-z0-9äöüß]/i.test(ch);
    if (isBoundary(before) && isBoundary(after)) return true;
    from = start + 1;
  }
}

/** Personenbezogene Teilstrings, die nicht im Passwort vorkommen duerfen. */
function personalTokens(context: PasswordContext): string[] {
  const raw = [
    context.firstName,
    context.lastName,
    context.username,
    // Bei der E-Mail zaehlt der lokale Teil -- "mira" aus "mira@schule.de".
    typeof context.email === "string" ? context.email.split("@")[0] : null,
  ];
  return raw
    .map((value) => (typeof value === "string" ? value.trim().toLowerCase() : ""))
    // Sehr kurze Namen wuerden fast jedes Passwort blockieren.
    .filter((value) => value.length >= 3);
}

export function checkPassword(password: string, context: PasswordContext = {}): PasswordCheck {
  const lower = password.toLowerCase();

  const rules: Record<PasswordRuleKey, boolean> = {
    length: password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH,
    lowercase: /\p{Ll}/u.test(password),
    uppercase: /\p{Lu}/u.test(password),
    digit: /\d/.test(password),
    // Nur eigenstaendige Woerter zaehlen: "passwort" in "mein passwort 1"
    // oder als ganzes Passwort ja, der Teilstring in "UiTest-1234" nein.
    noCommon: password.length > 0 && !COMMON_PASSWORDS.some((entry) => isStandaloneWord(lower, entry)),
    noPersonal: password.length > 0 && !personalTokens(context).some((token) => lower.includes(token)),
  };

  const firstFailed = PASSWORD_RULE_ORDER.find((key) => !rules[key]) ?? null;
  return { rules, firstFailed, ok: firstFailed === null };
}

/** i18n-Key der Fehlermeldung zu einer Regel. */
export function passwordRuleMessageKey(rule: PasswordRuleKey): string {
  return `auth.pwRule.${rule}`;
}
