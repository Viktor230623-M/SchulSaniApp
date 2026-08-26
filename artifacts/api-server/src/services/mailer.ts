import nodemailer from "nodemailer";

const smtpHost = process.env["SMTP_HOST"]?.trim();
const smtpPort = Number(process.env["SMTP_PORT"] ?? "587");
const smtpUser = process.env["SMTP_USER"]?.trim();
const smtpPassword = process.env["SMTP_PASSWORD"];
const mailFrom = process.env["MAIL_FROM"]?.trim();
const mailFromName = process.env["MAIL_FROM_NAME"]?.trim() || process.env["APP_NAME"]?.trim();
const mailReplyTo = process.env["MAIL_REPLY_TO"]?.trim();
const appBaseUrl = process.env["APP_BASE_URL"]?.trim()?.replace(/\/$/, "");
const smtpSecure = process.env["SMTP_SECURE"] === "true";
const smtpRequireTls = process.env["SMTP_REQUIRE_TLS"] !== "false";

export const mailerConfig = {
  enabled: Boolean(smtpHost),
  appBaseUrl,
};

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} ist fuer lokale Konten erforderlich`);
  return value;
}

export function assertMailerConfig(): void {
  required("SMTP_HOST", smtpHost);
  required("MAIL_FROM", mailFrom);
  required("APP_BASE_URL", appBaseUrl);
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
    throw new Error("SMTP_PORT muss eine gueltige Portnummer sein");
  }
  if ((smtpUser && !smtpPassword) || (!smtpUser && smtpPassword)) {
    throw new Error("SMTP_USER und SMTP_PASSWORD muessen gemeinsam gesetzt werden");
  }
}

let transporter: nodemailer.Transporter | undefined;

function getTransporter(): nodemailer.Transporter {
  if (transporter) return transporter;
  assertMailerConfig();
  required("MAIL_FROM", mailFrom);

  transporter = nodemailer.createTransport({
    host: required("SMTP_HOST", smtpHost),
    port: smtpPort,
    secure: smtpSecure,
    auth: smtpUser && smtpPassword ? { user: smtpUser, pass: smtpPassword } : undefined,
    requireTLS: smtpRequireTls,
    tls: { rejectUnauthorized: process.env["SMTP_TLS_INSECURE"] !== "true" },
  });
  return transporter;
}

export function authLink(path: string, token: string): string {
  assertMailerConfig();
  return `${required("APP_BASE_URL", appBaseUrl)}/${path}?token=${encodeURIComponent(token)}`;
}

export async function verifyMailer(): Promise<void> {
  await getTransporter().verify();
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;");
}

/** Branded, text-only auth messages share one safe template across flows. */
export function createAuthMail(input: {
  kind: "verify" | "reset";
  link: string;
  code?: string;
}): { subject: string; text: string; html: string } {
  const isVerify = input.kind === "verify";
  const title = isVerify ? "E-Mail-Adresse bestaetigen" : "Passwort zuruecksetzen";
  const intro = isVerify
    ? "Bestaetige deine E-Mail-Adresse, um dein SchulSaniApp-Konto zu aktivieren."
    : "Mit diesem Link setzt du das Passwort deines SchulSaniApp-Kontos neu.";
  const expiry = isVerify ? "Der Link ist 24 Stunden gueltig." : "Der Link ist 60 Minuten gueltig.";
  const codeBlock = input.code
    ? `\n\nDein Bestaetigungscode: ${input.code}\n\nDu kannst den Code auch direkt in der App eingeben, ohne den Link zu oeffnen.`
    : "";
  const codeHtml = input.code
    ? `<p style=\"margin:24px 0\"><span style=\"font-size:28px;font-weight:700;letter-spacing:6px;color:#17231d\">${escapeHtml(input.code)}</span></p><p style=\"font-size:13px;color:#5c6b61\">Du kannst den Code auch direkt in der App eingeben.</p>`
    : "";
  const text = `${title}\n\n${intro}${codeBlock}\n\n${input.link}\n\n${expiry}\n\nWenn du diese Anfrage nicht gestartet hast, ignoriere diese E-Mail.\n\nSchulSaniApp\nhttps://schulsaniapp.com`;
  const html = `<!doctype html><html lang=\"de\"><body style=\"margin:0;background:#f4f7f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#17231d\"><main style=\"max-width:560px;margin:32px auto;padding:32px;background:#fff;border:1px solid #dce7df;border-radius:16px\"><div style=\"font-size:18px;font-weight:700;color:#16803c\">SchulSaniApp</div><h1 style=\"font-size:24px;margin:24px 0 12px\">${escapeHtml(title)}</h1><p style=\"font-size:16px;line-height:1.55\">${escapeHtml(intro)}</p>${codeHtml}<p style=\"margin:28px 0\"><a href=\"${escapeHtml(input.link)}\" style=\"display:inline-block;padding:13px 18px;background:#16803c;color:#fff;text-decoration:none;border-radius:10px\">${escapeHtml(title)}</a></p><p style=\"font-size:13px;color:#5c6b61;line-height:1.5\">${escapeHtml(expiry)}<br>Wenn du diese Anfrage nicht gestartet hast, ignoriere diese E-Mail.</p><hr style=\"border:0;border-top:1px solid #e7eee9;margin:28px 0\"><p style=\"font-size:13px;color:#5c6b61\">SchulSaniApp<br><a href=\"https://schulsaniapp.com\">schulsaniapp.com</a></p></main></body></html>`;
  return { subject: title, text, html };
}

export async function sendMail(input: { to: string; subject: string; text: string; html: string }): Promise<void> {
  const from = required("MAIL_FROM", mailFrom);
  await getTransporter().sendMail({
    from: mailFromName ? `\"${mailFromName}\" <${from}>` : from,
    replyTo: mailReplyTo,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });
}
