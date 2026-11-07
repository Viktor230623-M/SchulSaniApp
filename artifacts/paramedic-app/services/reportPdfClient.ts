import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

import {
  CATEGORY_SUGGESTIONS,
  MEASURE_SUGGESTIONS,
  emptyReportContent,
  type ReportContentV2,
  type VitalsEntry,
} from "@workspace/domain";
import { t } from "@/constants/i18n";
import type { IncidentReport } from "@/models";

/**
 * PDF-Erzeugung im Client: Die Berichte sind Ende-zu-Ende verschluesselt, der
 * Server kann keine PDFs bauen. Gerendert wird der V2-Inhalt (V1-Berichte sind
 * beim Entschluesseln bereits umgewandelt), mit Zeilenumbruch und Folgeseiten.
 */

type Lang = "de" | "en";

export interface DecryptedReport extends IncidentReport {
  // Vom Client nach der Entschluesselung ergaenzt; optional fuer die Ausgabe.
  responderNames?: Record<string, string>;
}

const PAGE_WIDTH = 595.28; // A4
const PAGE_HEIGHT = 841.89;
const MARGIN = 50;
const PDF_ERSATZ: Record<string, string> = {
  "≥": ">=", "≤": "<=", "≠": "!=", "≈": "~", "→": "->", "←": "<-", "↑": "^", "↓": "v",
  "✓": "(ja)", "✔": "(ja)", "✗": "(nein)", "✘": "(nein)", "−": "-", "\u00A0": " ", "\t": " ",
};
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
const FOOTER = 40;
const GREY = rgb(0.4, 0.4, 0.4);
const TEXT = rgb(0.15, 0.15, 0.15);
const ACCENT = rgb(0.08, 0.58, 0.31);

const FOOTER_TEXT: Record<Lang, { generated: string; confidential: string; page: string }> = {
  de: { generated: "Erstellt", confidential: "Vertraulich – nur für den Schulbetrieb", page: "Seite" },
  en: { generated: "Generated", confidential: "Confidential – internal school use only", page: "Page" },
};

class Writer {
  private page!: PDFPage;
  private y = 0;
  private readonly pages: PDFPage[] = [];

  constructor(private readonly pdf: PDFDocument, private readonly regular: PDFFont, private readonly bold: PDFFont) {}

  newPage(): void {
    this.page = this.pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.pages.push(this.page);
    this.y = MARGIN;
  }

  /**
   * Standardschriften kennen nur WinAnsi; alles andere wird ersetzt statt den Export abzubrechen.
   * Ein "?" mitten im Befund liest sich wie eine Unsicherheit, daher erst gleichwertige Zeichen,
   * Emoji fallen weg, nur der Rest wird zu "?".
   */
  private safe(text: string, font: PDFFont): string {
    let out = "";
    for (const ch of text.replace(/\r/g, "")) {
      if (ch === "\n") { out += ch; continue; }
      try {
        font.encodeText(ch);
        out += ch;
      } catch {
        const ersatz = PDF_ERSATZ[ch];
        if (ersatz !== undefined) out += ersatz;
        else if (!/\p{Extended_Pictographic}|️|‍/u.test(ch)) out += "?";
      }
    }
    return out;
  }

  private wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const lines: string[] = [];
    for (const paragraph of this.safe(text, font).split("\n")) {
      let line = "";
      for (const word of paragraph.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) <= width) { line = next; continue; }
        if (line) lines.push(line);
        // Ein einzelnes ueberlanges Wort wird hart umbrochen.
        let rest = word;
        while (font.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
          let cut = rest.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--;
          lines.push(rest.slice(0, cut));
          rest = rest.slice(cut);
        }
        line = rest;
      }
      lines.push(line);
    }
    return lines;
  }

  private ensure(height: number): void {
    if (this.y + height > PAGE_HEIGHT - MARGIN - FOOTER) this.newPage();
  }

  text(value: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; indent?: number; gap?: number } = {}): void {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.regular;
    const indent = opts.indent ?? 0;
    const lineHeight = size * 1.35;
    for (const line of this.wrap(value, font, size, CONTENT_WIDTH - indent)) {
      this.ensure(lineHeight);
      this.page.drawText(line, { x: MARGIN + indent, y: PAGE_HEIGHT - this.y - size, size, font, color: opts.color ?? TEXT });
      this.y += lineHeight;
    }
    this.y += opts.gap ?? 0;
  }

  section(title: string): void {
    this.ensure(40);
    this.y += 10;
    const top = PAGE_HEIGHT - this.y;
    this.page.drawRectangle({
      x: MARGIN,
      y: top - 20,
      width: CONTENT_WIDTH,
      height: 20,
      color: rgb(0.95, 0.97, 0.95),
    });
    this.page.drawRectangle({ x: MARGIN, y: top - 20, width: 3, height: 20, color: ACCENT });
    this.page.drawText(this.safe(title, this.bold), {
      x: MARGIN + 10,
      y: top - 14,
      size: 10,
      font: this.bold,
      color: TEXT,
    });
    this.y += 24;
    this.page.drawLine({
      start: { x: MARGIN, y: PAGE_HEIGHT - this.y },
      end: { x: PAGE_WIDTH - MARGIN, y: PAGE_HEIGHT - this.y },
      thickness: 0.35,
      color: rgb(0.87, 0.89, 0.87),
    });
    this.y += 5;
  }

  row(label: string, value: string | number | undefined | null): void {
    if (value === undefined || value === null || value === "") return;
    const labelFont = this.bold;
    const valueFont = this.regular;
    const size = 9.5;
    const lineHeight = size * 1.4;
    const labelText = this.safe(`${label}:`, labelFont);
    const valueText = this.safe(String(value), valueFont);
    const labelWidth = labelFont.widthOfTextAtSize(labelText, size) + 6;
    const available = CONTENT_WIDTH - labelWidth;
    const lines = this.wrap(valueText, valueFont, size, available);
    this.ensure(lines.length * lineHeight);
    lines.forEach((line, index) => {
      this.page.drawText(index === 0 ? labelText : "", {
        x: MARGIN,
        y: PAGE_HEIGHT - this.y - size,
        size,
        font: labelFont,
        color: TEXT,
      });
      this.page.drawText(line, {
        x: MARGIN + (index === 0 ? labelWidth : 0),
        y: PAGE_HEIGHT - this.y - size,
        size,
        font: valueFont,
        color: TEXT,
      });
      this.y += lineHeight;
    });
    this.y += 2;
  }

  footer(lang: Lang): void {
    const f = FOOTER_TEXT[lang];
    const stamp = new Date().toLocaleString(lang === "de" ? "de-DE" : "en-GB");
    this.pages.forEach((p, i) => {
      const line = this.safe(`${f.generated}: ${stamp} · ${f.confidential} · ${f.page} ${i + 1}/${this.pages.length}`, this.regular);
      p.drawText(line, { x: MARGIN, y: MARGIN / 2, size: 7, font: this.regular, color: GREY });
    });
  }
}

function fmt(iso: string | undefined | null, lang: Lang, withDate = true): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  const locale = lang === "de" ? "de-DE" : "en-GB";
  return withDate
    ? d.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })
    : d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

function renderOne(w: Writer, report: DecryptedReport, lang: Lang): void {
  const tr = (k: string) => t(`report.v2.${k}`, lang);
  const label = (prefix: string, key: string | undefined) => {
    if (!key) return undefined;
    const v = t(`${prefix}.${key}`, lang);
    return v.startsWith(prefix) ? key : v;
  };
  const yesNo = (v: boolean | undefined) => (v === undefined ? undefined : v ? tr("yes") : tr("no"));
  const list = (values: string[], known: readonly string[], prefix: string) =>
    values.map((v) => (known.includes(v) ? label(prefix, v) : v)).join(", ") || undefined;
  const c: ReportContentV2 = report.content ?? emptyReportContent();

  w.newPage();
  w.text(lang === "de" ? "Einsatzbericht" : "Incident report", { size: 22, bold: true, color: ACCENT, gap: 5 });
  const status = report.status === "submitted" ? tr("completed") : t("report.draft", lang);
  w.text(`${report.id.slice(0, 8).toUpperCase()}  ·  ${status}${report.missionTitle ? `  ·  ${report.missionTitle}` : c.title ? `  ·  ${c.title}` : ""}`, { size: 10, bold: true, color: TEXT, gap: 5 });
  w.text(t("report.disclaimer", lang), { size: 8.5, color: GREY, gap: 3 });

  w.section(tr("sections.patient"));
  w.row(`${tr("firstName")} / ${tr("lastName")}`, [c.patient.firstName, c.patient.lastName].filter(Boolean).join(" ") || undefined);
  if (c.patient.identityUnknown) w.row(tr("identityUnknown"), tr("yes"));
  w.row(tr("group"), c.patient.group);
  w.row(tr("personType"), label("report.v2.personTypes", c.patient.type));
  w.row(tr("age"), c.patient.age);

  w.section(tr("sections.incident"));
  w.row(tr("occurredAt"), fmt(c.incident.occurredAt, lang));
  w.row(tr("location"), c.incident.location);
  w.row(tr("categories"), list(c.incident.categories, CATEGORY_SUGGESTIONS, "report.categories"));
  w.row(tr("mechanism"), c.incident.mechanism);
  w.row(tr("injuryDescription"), c.incident.injuryDescription);
  w.row(tr("bodyRegions"), c.incident.bodyRegions.map((k) => label("report.bodyRegions", k)).join(", ") || undefined);
  w.row(tr("witnesses"), c.incident.noWitnesses ? tr("noWitnesses") : c.incident.witnesses);
  w.row(tr("supervisingTeacher"), c.incident.supervisingTeacher);

  const a = c.assessment;
  if (Object.values(a).some((v) => v !== undefined && v !== "")) {
    w.section(tr("sections.assessment"));
    w.row(tr("majorBleeding"), yesNo(a.majorBleeding));
    w.row(tr("airwayClear"), yesNo(a.airwayClear));
    w.row(tr("breathing"), label("report.v2.breathingOptions", a.breathing));
    w.row(tr("skin"), label("report.v2.skinOptions", a.skin));
    w.row(tr("avpu"), a.avpu);
    w.row(tr("orientation"), label("report.v2.orientationOptions", a.orientation));
    w.row(tr("painScore"), a.painScore === undefined ? undefined : `${a.painScore}/10`);
    w.row(tr("painLocation"), a.painLocation);
    w.row(tr("symptoms"), a.symptoms);
    w.row(tr("allergies"), a.allergies);
    w.row(tr("medications"), a.medications);
    w.row(tr("observations"), a.observations);
  }

  if (c.vitals.length > 0) {
    w.section(tr("sections.vitals"));
    for (const v of c.vitals) w.text(vitalsLine(v, lang, tr), { gap: 1 });
  }

  w.section(tr("sections.care"));
  w.row(tr("careStartedAt"), fmt(c.care.startedAt, lang, false));
  w.row(tr("measures"), list(c.care.measures, MEASURE_SUGGESTIONS, "report.measureLabels"));
  w.row(tr("measuresNotes"), c.care.measuresNotes);

  if (c.timeline.length > 0) {
    w.section(tr("sections.timeline"));
    for (const e of c.timeline) w.text(`${fmt(e.at, lang, false) ?? ""}  ${e.text}`, { gap: 1 });
  }

  const o = c.outcome;
  w.section(tr("sections.outcome"));
  w.row(tr("disposition"), label("report.v2.dispositions", o.disposition));
  w.row(tr("emsCalledAt"), fmt(o.emergencyServices?.calledAt, lang, false));
  w.row(tr("emsArrivedAt"), fmt(o.emergencyServices?.arrivedAt, lang, false));
  w.row(tr("emsHandoverAt"), fmt(o.emergencyServices?.handoverAt, lang, false));
  w.row(tr("guardiansInformed"), o.guardiansInformed === undefined ? undefined : `${yesNo(o.guardiansInformed)}${o.guardiansInformedAt ? ` (${fmt(o.guardiansInformedAt, lang, false)})` : ""}`);
  w.row(tr("careRefused"), o.careRefused ? tr("yes") : undefined);
  w.row(tr("handedOverTo"), o.handedOverTo);
  w.row(tr("accompaniedBy"), o.accompaniedBy);
  w.row(tr("belongings"), o.belongings);
  w.row(tr("endedAt"), fmt(o.endedAt, lang, false));
  w.row(tr("outcomeNotes"), o.notes);

  w.section(tr("sections.responders"));
  const names = c.responders.map((r) => r.name).filter(Boolean);
  w.text(names.length > 0 ? names.join(", ") : "–", { gap: 1 });

  if (c.notes) {
    w.section(tr("sections.notes"));
    w.text(c.notes);
  }

  if (c.legacy && Object.keys(c.legacy).length > 0) {
    w.section(tr("legacyTitle"));
    for (const [k, v] of Object.entries(c.legacy)) w.row(k, Array.isArray(v) ? v.join(", ") : String(v));
  }

  if (report.addenda && report.addenda.length > 0) {
    w.section(t("report.addendumTitle", lang));
    for (const ad of report.addenda) {
      const kind = tr(ad.kind === "correction" ? "correction" : "addendum");
      const section = ad.section ? ` · ${tr(`sections.${ad.section}`)}` : "";
      w.text(`${kind}${section} · ${ad.authorName} · ${fmt(ad.createdAt, lang) ?? ""}`, { size: 9, bold: true });
      w.text(ad.text, { indent: 10, gap: 4 });
    }
  }
}

function vitalsLine(v: VitalsEntry, lang: Lang, tr: (k: string) => string): string {
  const parts = [
    v.pulse !== undefined ? `${tr("pulse")} ${v.pulse}${v.pulseRegular === false ? " (unreg.)" : ""}` : null,
    v.respRate !== undefined ? `${tr("respRate")} ${v.respRate}/min` : null,
    v.spo2 !== undefined ? `SpO2 ${v.spo2}%` : null,
    v.bpSystolic !== undefined || v.bpDiastolic !== undefined ? `RR ${v.bpSystolic ?? "?"}/${v.bpDiastolic ?? "?"}` : null,
    v.temperature !== undefined ? `${v.temperature} °C` : null,
    v.glucose !== undefined ? `BZ ${v.glucose} mg/dl` : null,
    v.avpu ? `AVPU ${v.avpu}` : null,
    v.painScore !== undefined ? `${tr("painScore")} ${v.painScore}` : null,
  ].filter(Boolean);
  return `${fmt(v.at, lang, false) ?? ""}  ${parts.join(" · ")}`;
}

async function render(reports: DecryptedReport[], lang: Lang): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const writer = new Writer(pdf, await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold));
  for (const report of reports) renderOne(writer, report, lang);
  writer.footer(lang);
  return pdf.save();
}

/** Einzelner Bericht als PDF. */
export function renderReportPdf(report: DecryptedReport, lang: Lang): Promise<Uint8Array> {
  return render([report], lang);
}

/** Buendel: jeder Bericht beginnt auf einer neuen Seite. */
export function renderReportBundlePdf(reports: DecryptedReport[], lang: Lang): Promise<Uint8Array> {
  return render(reports, lang);
}
