#!/usr/bin/env python3
"""
Harvey Specter Premium Legal Document Builder — SchulSaniApp
═══════════════════════════════════════════════════════════════
Generates 5 final PDFs in ~/Desktop/SchulSaniApp_Datenschutzunterlagen_FINAL/

Design: Minimal, authoritative, premium law firm aesthetic
- Monochrome palette: white, black, charcoal, navy
- Generous white space
- Strong typographic hierarchy
- No decorative elements
- Clean tables with subtle rules
"""
import os
from datetime import date
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm, cm
from reportlab.lib.enums import TA_LEFT, TA_RIGHT, TA_CENTER, TA_JUSTIFY
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    HRFlowable, PageBreak, KeepTogether,
)
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

# ═══════════════════════════════════════════════════════════════════════════
# CONFIGURATION
# ═══════════════════════════════════════════════════════════════════════════
ARIAL = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
pdfmetrics.registerFont(TTFont("AU", ARIAL))
pdfmetrics.registerFont(TTFont("AUB", ARIAL))

# Palette — exclusively monochrome
C_BLACK    = colors.Color(0.05, 0.05, 0.05)     # Near-black
C_DARK     = colors.Color(0.15, 0.15, 0.15)     # Charcoal
C_MID      = colors.Color(0.40, 0.40, 0.40)     # Medium grey
C_LIGHT    = colors.Color(0.70, 0.70, 0.70)     # Light grey
C_RULE     = colors.Color(0.82, 0.82, 0.82)     # Hairline rule
C_BG       = colors.Color(0.96, 0.96, 0.96)     # Very light bg
C_WHITE    = colors.white

TODAY = date.today().strftime("%d.%m.%Y")

# ═══════════════════════════════════════════════════════════════════════════
# STYLE SYSTEM
# ═══════════════════════════════════════════════════════════════════════════

def S(name, **kw):
    """Create ParagraphStyle with premium defaults."""
    defaults = dict(fontName="AU", fontSize=9, leading=13, spaceAfter=0, textColor=C_DARK)
    defaults.update(kw)
    return ParagraphStyle(name, **defaults)

# ── Cover Page ───────────────────────────────────────────────────────────
COVER_TITLE  = S("ct", fontName="AUB", fontSize=28, leading=34, alignment=TA_CENTER, textColor=C_BLACK, spaceAfter=2*mm)
COVER_SUB    = S("cs", fontSize=13, leading=17, alignment=TA_CENTER, textColor=C_MID, spaceAfter=3*mm)
COVER_DETAIL = S("cd", fontSize=10, leading=14, alignment=TA_CENTER, textColor=C_MID, spaceAfter=2*mm)
COVER_SMALL  = S("csm", fontSize=8.5, leading=11, alignment=TA_CENTER, textColor=C_LIGHT)

# ── Document Headers ─────────────────────────────────────────────────────
H1 = S("h1", fontName="AUB", fontSize=12, leading=16, spaceBefore=10*mm, spaceAfter=4*mm, textColor=C_BLACK)
H2 = S("h2", fontName="AUB", fontSize=10, leading=14, spaceBefore=6*mm, spaceAfter=3*mm, textColor=C_DARK)
H3 = S("h3", fontName="AUB", fontSize=9.5, leading=13, spaceBefore=4*mm, spaceAfter=2*mm, textColor=C_DARK)

# ── Body Text ────────────────────────────────────────────────────────────
BODY    = S("body", alignment=TA_JUSTIFY, spaceAfter=2.5*mm)
BODY_L  = S("bodyl", alignment=TA_LEFT, spaceAfter=2.5*mm)
BOLD    = S("bold", fontName="AUB", spaceAfter=1.5*mm)
BULLET  = S("bullet", leftIndent=12, bulletIndent=0, spaceAfter=1.5*mm)
SUB     = S("sub", leftIndent=22, bulletIndent=10, fontSize=8.5, leading=11.5, spaceAfter=1*mm)
SMALL   = S("small", fontSize=8, leading=10.5, textColor=C_MID)
RULE_H  = S("ruleh", fontName="AUB", fontSize=9.5, leading=13, spaceAfter=1*mm)

# ── Tables ───────────────────────────────────────────────────────────────
TH = S("th", fontName="AUB", fontSize=8, leading=10.5, textColor=C_WHITE)
TD = S("td", fontSize=8, leading=11)

# ── Letter Elements ──────────────────────────────────────────────────────
SENDER  = S("sender", fontSize=8.5, leading=11.5, alignment=TA_RIGHT, textColor=C_MID)
RECIP   = S("recip", fontSize=9, leading=12.5, alignment=TA_LEFT, textColor=C_DARK)
DATE_R  = S("dater", fontSize=9, leading=12, alignment=TA_RIGHT, textColor=C_DARK)
SUBJECT = S("subj", fontName="AUB", fontSize=13, leading=17, spaceBefore=3*mm, spaceAfter=5*mm, textColor=C_BLACK)
CLOSING = S("closing", spaceBefore=12*mm, spaceAfter=2*mm)
SIG     = S("sig", spaceAfter=0.5*mm)

# ═══════════════════════════════════════════════════════════════════════════
# HELPERS
# ═══════════════════════════════════════════════════════════════════════════
def b(t): return f"<b>{t}</b>"

def i(t):
    import re
    return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)

def rule(width="100%", thickness=0.4):
    return HRFlowable(width=width, thickness=thickness, color=C_RULE, spaceAfter=3*mm, spaceBefore=2*mm)

def sp(h=3):
    return Spacer(1, h*mm)

def build_table(rows, col_widths=None):
    if not rows:
        return None
    pw = A4[0] - 50*mm
    if not col_widths:
        n = len(rows[0])
        col_widths = [pw / n] * n
    data = []
    for r, row in enumerate(rows):
        style = TH if r == 0 else TD
        data.append([Paragraph(i(c), style) for c in row])
    t = Table(data, colWidths=col_widths, repeatRows=1)
    cmds = [
        ("LINEBELOW", (0,0), (-1,0), 0.8, C_BLACK),
        ("LINEBELOW", (0,1), (-1,-1), 0.3, C_RULE),
        ("VALIGN", (0,0), (-1,-1), "TOP"),
        ("LEFTPADDING", (0,0), (-1,-1), 5*mm),
        ("RIGHTPADDING", (0,0), (-1,-1), 4*mm),
        ("TOPPADDING", (0,0), (-1,-1), 2.5*mm),
        ("BOTTOMPADDING", (0,0), (-1,-1), 2.5*mm),
    ]
    t.setStyle(TableStyle(cmds))
    return t

def footer(canvas, doc, label=""):
    canvas.saveState()
    # Top rule
    canvas.setStrokeColor(C_RULE)
    canvas.setLineWidth(0.3)
    canvas.line(25*mm, A4[1] - 20*mm, A4[0] - 25*mm, A4[1] - 20*mm)
    # Footer
    canvas.setFont("AU", 7)
    canvas.setFillColor(C_LIGHT)
    canvas.drawString(25*mm, 14*mm, f"SchulSaniApp  ·  {label}  ·  {TODAY}")
    canvas.drawRightString(A4[0] - 25*mm, 14*mm, str(doc.page))
    canvas.restoreState()

def make_doc(path, label):
    doc = SimpleDocTemplate(
        path, pagesize=A4,
        leftMargin=25*mm, rightMargin=25*mm,
        topMargin=24*mm, bottomMargin=24*mm,
        title=f"SchulSaniApp — {label}",
        author="SchulSaniApp",
    )
    return doc

OUT_DIR = os.path.expanduser("~/Desktop/SchulSaniApp_Datenschutzunterlagen_FINAL")
os.makedirs(OUT_DIR, exist_ok=True)


# ═══════════════════════════════════════════════════════════════════════════
# 00 — LESEHINWEIS
# ═══════════════════════════════════════════════════════════════════════════
def build_00():
    doc = make_doc(f"{OUT_DIR}/00_LESEHINWEIS.pdf", "Lesehinweis")
    s = []
    s.append(sp(30))
    s.append(Paragraph("SchulSaniApp", COVER_TITLE))
    s.append(sp(3))
    s.append(Paragraph("Datenschutzrechtliche Unterlagen", COVER_SUB))
    s.append(rule("40%", 0.6))
    s.append(sp(8))
    s.append(Paragraph("Dokumentenuebersicht", H1))
    s.append(sp(2))
    s.append(Paragraph(
        "Dieses Paket enthaelt die datenschutzrechtlichen Unterlagen fuer den Einsatz "
        "der SchulSaniApp am Gymnasium Blankenese. Die Dokumente sind aufeinander "
        "abgestimmt und sollten in der untenstehenden Reihenfolge geprueft werden.", BODY))
    s.append(sp(4))

    rows = [
        ["Nr.", "Dokument", "Typ", "Beschreibung"],
        ["01", "Anschreiben", "Korrespondenz", "Einfuehrung, Uebersicht, naechste Schritte"],
        ["02", "Datenschutzkonzept", "Pruefdokument", "Verarbeitung, Daten, Infrastruktur, Loeschkonzept"],
        ["03", "TOMs", "Anhang", "Technische und organisatorische Massnahmen"],
        ["04", "AVV", "Vertrag", "Auftragsverarbeitungsvertrag nach Art. 28 DSGVO"],
    ]
    pw = A4[0] - 50*mm
    s.append(build_table(rows, [10*mm, 30*mm, 25*mm, pw - 65*mm]))
    s.append(sp(6))

    s.append(Paragraph("Vertragspartner", H2))
    s.append(Paragraph(
        f"{b('Auftraggeber (Verantwortlicher):')} Gymnasium Blankenese, "
        "Oesterleystrasse 27, 22587 Hamburg, Schulleiter Michael Koops", BODY))
    s.append(Paragraph(
        f"{b('Auftragnehmer (Auftragsverarbeiter):')} Kremena Teofilova Todorova, "
        "Blankeneser Landstrasse 64, 22587 Hamburg "
        "(gesetzliche Vertreterin des minderjaehrigen Viktor Gnjatic)", BODY))
    s.append(sp(4))

    s.append(Paragraph("Hinweis zur Vertragsuebernahme", H2))
    s.append(Paragraph(
        "Die Anbieterin beabsichtigt, ein Gewerbe zum Betrieb der SchulSaniApp "
        "anzumelden. Nach Erteilung der familiengerichtlichen Genehmigung nach "
        "paragraph 112 BGB kann die Vertragsposition auf Viktor Gnjatic uebergehen "
        "(paragraph 415 BGB). Details siehe AVV, Ziffer 14.", BODY))
    s.append(sp(4))

    s.append(Paragraph(
        f"Stand: {TODAY}. Bei Fragen: support@schulsaniapp.com, Tel. 0160 96245201", SMALL))

    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Lesehinweis"),
              onLaterPages=lambda c,d: footer(c,d,"Lesehinweis"))
    print("OK: 00_LESEHINWEIS.pdf")


# ═══════════════════════════════════════════════════════════════════════════
# 01 — ANSCHREIBEN
# ═══════════════════════════════════════════════════════════════════════════
def build_01():
    doc = make_doc(f"{OUT_DIR}/01_Anschreiben.pdf", "Anschreiben")
    s = []
    # Sender block — top right
    for line in [
        b("SchulSaniApp"), "Viktor Gnjatic", "Blankeneser Landstrasse 64",
        "22587 Hamburg", "support@schulsaniapp.com", "0160 96245201",
    ]:
        s.append(Paragraph(line, SENDER))
    s.append(sp(10))
    # Recipient
    for line in ["Gymnasium Blankenese", "z. Hd. Herrn Michael Koops, Schulleiter",
                 "Oesterleystrasse 27", "22587 Hamburg"]:
        s.append(Paragraph(line, RECIP))
    s.append(sp(6))
    s.append(Paragraph(f"Hamburg, den {TODAY}", DATE_R))
    s.append(sp(10))
    # Subject
    s.append(Paragraph(b("SchulSaniApp \u2014 Einsatz an Ihrer Schule"), SUBJECT))
    s.append(rule())
    s.append(sp(2))
    # Body
    s.append(Paragraph("Sehr geehrter Herr Koops,", BODY_L))
    s.append(sp(3))
    s.append(Paragraph(
        "wir freuen uns, der Schulsanitaetsgruppe des Gymnasiums Blankenese mit der "
        f"{b('SchulSaniApp')} eine Software zur Verfuegung zu stellen, die den laufenden Betrieb "
        "eines Schulsanitaetsdienstes abbildet:", BODY))
    s.append(sp(2))
    for item in [
        "Dienstplan und Bereitschaftsstatus",
        "Einsatzannahme und -dokumentation (Einsatzprotokolle mit PDF-Export)",
        "Neuigkeiten und Push-Benachrichtigungen",
        "Nutzerverwaltung mit rollenbasierten Zugriffsrechten",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(sp(3))
    s.append(Paragraph(
        "Damit die App datenschutzkonform eingesetzt werden kann, uebersenden wir:", BODY))
    s.append(sp(2))
    s.append(Paragraph(
        f"1.  {b('Auftragsverarbeitungsvertrag (AVV)')} nach Art. 28 DSGVO auf Grundlage des "
        "offiziellen Musters der Freien und Hansestadt Hamburg. Auftraggeber: die Schule; "
        "Auftragnehmer: die Anbieterin.", BODY))
    s.append(Paragraph(
        f"2.  {b('Datenschutzkonzept mit TOMs')} als Grundlage fuer die Pruefung durch den "
        "schulischen Datenschutzbeauftragten.", BODY))
    s.append(sp(4))

    s.append(Paragraph(b("Datenschutzrechtliche Eckpunkte:"), BOLD))
    s.append(sp(1))
    for label, text in [
        ("Verarbeitete Daten:", "Stammdaten sowie Einsatz- und Gesundheitsdaten (Art. 9 DSGVO). "
         "Zugriff rollenbasiert eingeschraenkt und protokolliert."),
        ("Serverstandort:", "EU (derzeit Oesterreich; Umzug innerhalb der EU zulaessig)."),
        ("Push:", "Apple APNs und Google FCM; nur technische Bezeichner; EU-US Data Privacy Framework."),
        ("E-Mail:", "Eigener SMTP-Server in der EU, kein externer Dienst."),
    ]:
        s.append(Paragraph(f"{b(label)} {text}", BULLET))
    s.append(sp(3))

    s.append(Paragraph(b("Loeschkonzept (feste, automatisierte Fristen):"), BOLD))
    s.append(sp(1))
    fristen = [
        ("Eingereichte Einsatzprotokolle:", "10 Jahre", "paragraph 147 AO, paragraph 257 HGB"),
        ("Protokollentwuerfe:", "30 Tage", ""),
        ("Abwesenheitsantraege:", "Schuljahresende + 1 J.", "max. 2 Jahre"),
        ("Dienstplaege:", "1 Jahr", ""),
        ("Bereitschaftsstatus:", "30 Tage", ""),
        ("Neuigkeiten:", "90 Tage", ""),
        ("Push-Metadaten:", "30 Tage", ""),
        ("Zugriffs-/Konsolenprotokolle:", "12 Monate", ""),
        ("Sitzungen:", "Widerruf / 30 Tage Inaktivitaet", ""),
        ("E2E-Patientendaten:", "10 Jahre", "danach Schluesselzerstoerung"),
        ("Backups:", "90 Tage", "danach Ueberschreiben"),
    ]
    for label, frist, zusatz in fristen:
        txt = f"\u2022  {b(label)} {b(frist)}"
        if zusatz:
            txt += f"  ({zusatz})"
        s.append(Paragraph(txt, SUB))
    s.append(sp(1))
    s.append(Paragraph(
        "Loeschung automatisiert ueber Cron-Jobs (taeglich, 02:00 UTC); "
        "Rechenschaftsnachweis gem. Art. 5 Abs. 2 DSGVO.", SMALL))
    s.append(sp(2))
    s.append(Paragraph(
        f"{b('Verguetung:')} Vorerst unentgeltlich. Laufzeit 1 Jahr ab Unterzeichnung "
        "mit Verlaengerungsoption.", BODY))
    s.append(sp(6))

    s.append(Paragraph(b("Naechste Schritte:"), BOLD))
    s.append(sp(1))
    for idx, step in enumerate([
        "AVV durch den schulischen Datenschutzbeauftragten pruefen lassen.",
        "Nach Freigabe: Unterzeichnung (Schule und Anbieterin), gerne im Gespraech.",
        "Einrichtung der Nutzung und Einfuehrung der Sanitaetsgruppe.",
    ]):
        s.append(Paragraph(f"{idx}.  {step}", BODY))
    s.append(sp(3))
    s.append(Paragraph(
        "Falls die Schule ein eigenes Pruefverfahren (BSFB) vorsieht, passen wir die "
        "Unterlagen an.", BODY))
    s.append(sp(3))
    s.append(Paragraph(
        f"Bei Fragen: {b('support@schulsaniapp.com')}, {b('0160 96245201')}.", BODY))
    s.append(sp(10))
    s.append(Paragraph("Mit freundlichen Gruessen", CLOSING))
    s.append(sp(14))
    s.append(Paragraph("Viktor Gnjatic", SIG))
    s.append(Paragraph("fuer die SchulSaniApp", SMALL))
    s.append(Paragraph("(Weisungsempfaenger / technischer Betreiber)", SMALL))
    s.append(Paragraph("(Vertragspartnerin: Kremena Teofilova Todorova)", SMALL))

    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Anschreiben"),
              onLaterPages=lambda c,d: footer(c,d,"Anschreiben"))
    print("OK: 01_Anschreiben.pdf")


# ═══════════════════════════════════════════════════════════════════════════
# 02 — DATENSCHUTZKONZEPT
# ═══════════════════════════════════════════════════════════════════════════
def build_02():
    doc = make_doc(f"{OUT_DIR}/02_Datenschutzkonzept.pdf", "Datenschutzkonzept")
    s = []
    s.append(Paragraph("Datenschutzkonzept", H1))
    s.append(Paragraph("SchulSaniApp", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(2))

    # Meta table
    meta = [
        ["", ""],
        ["Stand", TODAY],
        ["Anbieterin", "Kremena Teofilova Todorova, Blankeneser Landstr. 64, 22587 Hamburg"],
        ["Weisungsempfaenger", "Viktor Gnjatic, support@schulsaniapp.com, 0160 96245201"],
        ["Auftraggeber", "Gymnasium Blankenese, Oesterleystr. 27, 22587 Hamburg"],
    ]
    pw = A4[0] - 50*mm
    s.append(build_table(meta, [32*mm, pw - 32*mm]))
    s.append(sp(3))
    s.append(Paragraph(
        "Vertragsuebernahme (AVV Ziffer 14): Nach Genehmigung des Familiengerichts "
        "Hamburg (paragraph 112 BGB) kann die Vertragsposition auf Viktor Gnjatic "
        "uebergehen (paragraph 415 BGB).", SMALL))
    s.append(sp(2))
    s.append(Paragraph(
        "Dieses Konzept dient als Grundlage fuer die datenschutzrechtliche Pruefung "
        "durch den schulischen Datenschutzbeauftragten (Art. 28 DSGVO).", BODY))
    s.append(sp(4))

    # 1. Software
    s.append(Paragraph("1.  Die Software", H1))
    s.append(Paragraph(
        "SchulSaniApp: Verwaltungs- und Einsatzsoftware fuer den Schulsanitaetsdienst.", BODY))
    for item in [
        "Dienstplan und Bereitschaftsstatus",
        "Einsatzannahme und -dokumentation (PDF-Export)",
        "Neuigkeiten und Push-Benachrichtigungen",
        "Nutzerverwaltung mit rollenbasierten Zugriffsrechten",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Expo/React-Native (auch Web-PWA), Express-Backend, PostgreSQL. "
        "Anmeldung ueber OIDC oder lokale Konten.", SMALL))
    s.append(sp(3))

    # 2. Verarbeitete Daten
    s.append(Paragraph("2.  Verarbeitete Daten", H1))
    rows = [
        ["Kategorie", "Beispiele"],
        ["Stammdaten", "Vorname, Nachname, E-Mail, Telefon, Benutzername, Rolle"],
        ["Einsatz- und Gesundheits-\ndaten (Art. 9 DSGVO)", "Patientenangaben, Vitalwerte, Verletzungen, "
         "Behandlungsmassnahmen, Einsatzverlauf"],
        ["Organisationsdaten", "Dienstplan, Bereitschaftsstatus, Beurlaubungen, Neuigkeiten"],
        ["Technische Daten", "Push-Tokens, Geraetekennungen, IP-Adressen, Logs"],
        ["E-Mail-Metadaten", "Adressen, Versand-/Empfangszeitpunkte"],
    ]
    s.append(build_table(rows, [35*mm, pw - 35*mm]))
    s.append(sp(2))
    s.append(Paragraph(
        f"{b('Betroffene:')} Schueler (Patienten/Sanitaeter), Lehrkraefte, Schulpersonal, "
        "Besucher (als Patienten).", BODY))
    s.append(sp(3))

    # 3. Zwecke
    s.append(Paragraph("3.  Zwecke", H1))
    for z in [
        "Organisation des Schulsanitaetsdienstes",
        "Annahme und Dokumentation von Einsaetzen",
        "Kommunikation innerhalb der Gruppe",
        "Information der Schulleitung",
    ]:
        s.append(Paragraph(f"\u2022  {z}", BULLET))
    s.append(sp(3))

    # 4. Server
    s.append(Paragraph("4.  Server und Infrastruktur", H1))
    s.append(Paragraph(
        f"{b('Serverstandort:')} EU, derzeit Oesterreich. Umzug innerhalb der EU zulaessig.", BODY))
    s.append(Paragraph(
        f"{b('Datenbank:')} PostgreSQL mit festen Loeschfristen.", BODY))
    s.append(Paragraph(
        f"{b('Push (Drittland/USA):')} Apple APNs, Google FCM. Nur technische Bezeichner. "
        "EU-US Data Privacy Framework. Eigene Verantwortliche.", BODY))
    s.append(Paragraph(
        f"{b('E-Mail:')} Eigener SMTP-Server in der EU. Kein externer Dienst.", BODY))
    s.append(sp(3))

    # 5. TOMs (Kurzfassung)
    s.append(Paragraph("5.  Technische und organisatorische Massnahmen", H1))
    s.append(Paragraph("Vollstaendiger Anhang: Dokument 03.", SMALL))
    s.append(sp(1))
    for label, text in [
        ("Zutrittskontrolle:", "EU-Rechenzentrum; SSH mit Schluessel-Auth."),
        ("Zugangskontrolle:", "OIDC/lokale Konten; Argon2id; httpOnly-Cookies."),
        ("Zugriffskontrolle:", "Rollenbasiert; protokolliert (12 Monate)."),
        ("Verschluesselung:", "TLS + E2E (crypto_secretbox)."),
        ("Verfuegbarkeit:", "Backups; automatisierte Loesch-Jobs."),
        ("Trennungsgebot:", "Mandantenfaehige Datenhaltung."),
    ]:
        s.append(Paragraph(f"{b(label)} {text}", BULLET))
    s.append(sp(3))

    # 6. Loeschkonzept
    s.append(Paragraph("6.  Loesch- und Aufbewahrungskonzept", H1))
    s.append(Paragraph(
        "Automatisierte Loesch-Jobs. Unwiderrufliche Loeschung nach Ablauf.", BODY))
    loesch = [
        ["Datenkategorie", "Frist", "Grundlage"],
        ["Eingereichte Einsatzprotokolle", "10 Jahre", "paragraph 147 AO, paragraph 257 HGB"],
        ["Protokollentwuerfe", "30 Tage", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Abwesenheitsantraege", "Schulj. + 1 J.", "paragraph 40c SchulG Hamburg"],
        ["Dienstplaege", "1 Jahr", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Bereitschaftsstatus", "30 Tage", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Neuigkeiten", "90 Tage", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Push-Metadaten", "30 Tage", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Zugriffsprotokolle", "12 Monate", "Art. 5 Abs. 2 DSGVO"],
        ["Konsolenprotokolle", "12 Monate", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Sitzungen", "Widerruf / 30 T.", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Kontodaten", "Loeschung / 2 J.", "Art. 17 Abs. 2 lit. a DSGVO"],
        ["E2E-Patientendaten", "10 Jahre", "Art. 9 Abs. 2 lit. h DSGVO"],
        ["Backups", "90 Tage", "Art. 6 Abs. 1 lit. f DSGVO"],
    ]
    s.append(build_table(loesch, [40*mm, 28*mm, pw - 68*mm]))
    s.append(sp(2))
    s.append(Paragraph(
        "Cron-Jobs taeglich 02:00 UTC. Jeder Durchlauf protokolliert "
        "(Art. 5 Abs. 2 DSGVO). Ausnahmen: Rechtsstreitigkeiten, behoerdliche "
        "Anordnungen (Art. 17 Abs. 3 lit. e DSGVO).", SMALL))
    s.append(sp(3))

    # 7. Rechte
    s.append(Paragraph("7.  Rechte der betroffenen Personen", H1))
    s.append(Paragraph(
        "Auftraggeber: allein verantwortlich (Art. 12-22 DSGVO). "
        "Auftragnehmer: leitet Anfragen weiter, fuehrt Berichtigungen/Loeschungen auf "
        "Weisung durch.", BODY))
    s.append(sp(3))

    # 8. Meldung
    s.append(Paragraph("8.  Meldung von Datenschutzverletzungen", H1))
    s.append(Paragraph(
        "Unverzuegliche Meldung an Auftraggeber. Unterstuetzung bei Art. 33/34 DSGVO. "
        "Meldungen an Aufsichtsbehoerden nur nach Weisung.", BODY))
    s.append(sp(3))

    # 9. Subunternehmer
    s.append(Paragraph("9.  Subunternehmer", H1))
    sub = [
        ["Empfaenger", "Sitz", "Taetigkeit"],
        ["Netcup GmbH", "Wien (EU)", "Server-/Datenbankhosting; kein Drittlandtransfer; AVV Art. 28"],
        ["Apple Inc. (APNs)", "USA", "Push iOS; technische Bezeichner; EU-US DPF"],
        ["Google LLC (FCM)", "USA", "Push Android; technische Bezeichner; EU-US DPF"],
    ]
    s.append(build_table(sub, [32*mm, 20*mm, pw - 52*mm]))
    s.append(Paragraph(
        "Kein externer E-Mail-Dienst. Eigener SMTP-Server in der EU.", SMALL))

    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Datenschutzkonzept"),
              onLaterPages=lambda c,d: footer(c,d,"Datenschutzkonzept"))
    print("OK: 02_Datenschutzkonzept.pdf")


# ═══════════════════════════════════════════════════════════════════════════
# 03 — TOMs
# ═══════════════════════════════════════════════════════════════════════════
def build_03():
    doc = make_doc(f"{OUT_DIR}/03_TOMs_Anhang.pdf", "TOMs")
    s = []
    s.append(Paragraph("Technische und organisatorische Massnahmen (TOMs)", H1))
    s.append(Paragraph("SchulSaniApp  ·  Stand: " + TODAY, COVER_SMALL))
    s.append(rule("30%", 0.5))
    s.append(sp(2))
    s.append(Paragraph(
        "Massnahmen beim Auftragnehmer fuer die Verarbeitung personenbezogener "
        "Daten im Rahmen der SchulSaniApp.", BODY))
    s.append(sp(3))

    sections = [
        ("1.  Zutrittskontrolle (Art. 32 Abs. 1 lit. a DSGVO)",
         ["EU-Rechenzentrum: gegen unberechtigten physischen Zutritt gesichert",
          "Administrativer Zugriff nur ueber SSH mit Schluessel-Authentifizierung"]),
        ("2.  Zugangskontrolle (Art. 32 Abs. 1 lit. b DSGVO)",
         ["OIDC-Anmeldewege (IServ, Google, Microsoft, Apple) oder lokale Konten",
          "Passwoerter als Argon2id-Hashes; Einmal-Passwort-Mechanismus",
          "Serverseitige Sitzungen mit httpOnly-Cookies",
          "Rollenbasierte Zugriffsrechte"]),
        ("3.  Zugriffskontrolle (Art. 32 Abs. 1 lit. c DSGVO)",
         ["Zugriffe auf Einsatzprotokolle protokolliert (Rechenschaftsnachweis)",
          "Rollen-Aenderungen protokolliert (12 Monate)"]),
        ("4.  Verschluesselung",
         ["TLS fuer gesamte Kommunikation",
          "E2E-Verschluesselung der Einsatzprotokoll-Inhalte (crypto_secretbox)",
          "Passwoerter nur als Hash"]),
        ("5.  Verfuegbarkeit (Art. 32 Abs. 1 lit. b DSGVO)",
         ["Regelmaessige Backups mit festen Loeschfristen",
          "Automatisierte Loesch-Jobs (siehe DSK Abschnitt 6)",
          "Jeder Durchlauf protokolliert (Art. 5 Abs. 2 DSGVO)"]),
        ("6.  Trennungsgebot",
         ["Mandantenfaehige Datenhaltung; strikte Trennung"]),
        ("7.  Ueberpruefung",
         ["Jaehrliche Evaluierung der Wirksamkeit (Art. 32 Abs. 1 lit. d DSGVO)",
          "Ergebnis wird dem Auftraggeber mitgeteilt"]),
        ("8.  Subunternehmer",
         ["Netcup (Wien, EU): Server-Hosting, AVV Art. 28 abgeschlossen",
          "Apple APNs (USA): Push iOS, EU-US Data Privacy Framework",
          "Google FCM (USA): Push Android, EU-US Data Privacy Framework",
          "Kein externer E-Mail-Dienst: eigener SMTP in der EU"]),
    ]
    for heading, items in sections:
        s.append(Paragraph(heading, H2))
        for item in items:
            s.append(Paragraph(f"\u2022  {item}", BULLET))
        s.append(sp(2))

    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"TOMs"),
              onLaterPages=lambda c,d: footer(c,d,"TOMs"))
    print("OK: 03_TOMs_Anhang.pdf")


# ═══════════════════════════════════════════════════════════════════════════
# 04 — AVV
# ═══════════════════════════════════════════════════════════════════════════
def build_04():
    doc = make_doc(f"{OUT_DIR}/04_AVV.pdf", "AVV")
    s = []
    s.append(Paragraph("Auftragsverarbeitungsvertrag", H1))
    s.append(Paragraph("nach Art. 28 Abs. 3 DSGVO", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(3))

    # Parties
    s.append(Paragraph(
        f"{b('Auftraggeber (Verantwortlicher):')} Gymnasium Blankenese, "
        "Oesterleystr. 27, 22587 Hamburg, Schulleiter Michael Koops, "
        "Tel. +49 40 428 971-0, gymnasium-blankenese@bsfb.hamburg.de", BODY))
    s.append(sp(1))
    s.append(Paragraph(
        f"{b('Auftragnehmer (Auftragsverarbeiter):')} Kremena Teofilova Todorova, "
        "Blankeneser Landstr. 64, 22587 Hamburg "
        "(Weisungsempfaenger: Viktor Gnjatic, support@schulsaniapp.com, 0160 96245201)", BODY))
    s.append(sp(4))

    pw = A4[0] - 50*mm

    # §1
    s.append(Paragraph("1.  Gegenstand und Dauer", H2))
    s.append(Paragraph(
        f"{b('Gegenstand:')} Bereitstellung und Betrieb der {b('SchulSaniApp')} "
        "fuer den Schulsanitaetsdienst des Gymnasiums Blankenese.", BODY))
    for item in [
        "Dienstplan und Bereitschaftsstatus",
        "Einsatzannahme und -dokumentation (PDF-Export)",
        "Neuigkeiten und Push-Benachrichtigungen",
        "Nutzerverwaltung mit rollenbasierten Zugriffsrechten",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Ausschliesslich in der EU erbracht (derzeit Oesterreich). "
        "Verlagerung in Drittland nur mit Zustimmung (Art. 44 ff. DSGVO).", BODY))
    s.append(Paragraph(
        f"{b('Dauer:')} 1 Jahr ab Unterzeichnung. Verlaengerung um 1 Jahr bei fehlender "
        "Kuendigung (3 Monate Frist). Auserordentliche Kuendigung bei Datenschutzverstoess.", BODY))
    s.append(sp(3))

    # §2
    s.append(Paragraph("2.  Art und Zweck der Verarbeitung", H2))
    s.append(Paragraph(
        f"{b('Zweck:')} Betrieb des Schulsanitaetsdienstes: Organisation, Dokumentation, "
        "Kommunikation, Information der Schulleitung.", BODY))
    s.append(Paragraph(
        f"{b('Art:')} Erhebung, Speicherung, Verwendung, Abruf, Uebermittlung, "
        "Einschraenkung, Loeschung (SaaS).", BODY))
    s.append(Paragraph(b("Personenbezogene Daten:"), BOLD))
    for label, text in [
        ("Stammdaten:", "Vorname, Nachname, E-Mail, Telefon, Benutzername, Rolle"),
        ("Einsatz-/Gesundheitsdaten (Art. 9 DSGVO):", "Patientenangaben, Vitalwerte, "
         "Verletzungen, Behandlungsmassnahmen, Einsatzverlauf"),
        ("Organisationsdaten:", "Dienstplan, Bereitschaftsstatus, Beurlaubungen, Neuigkeiten"),
        ("Technische Daten:", "Push-Tokens, Geraetekennungen, IP-Adressen, Logs"),
        ("E-Mail-Metadaten:", "Adressen, Versand-/Empfangszeitpunkte"),
    ]:
        s.append(Paragraph(f"\u2022  {b(label)} {text}", BULLET))
    s.append(Paragraph(
        "Technische Daten sind personenbezogen (Art. 4 Nr. 1 DSGVO). "
        "Gesundheitsbezogene Daten werden an Dritte nicht uebermittelt.", SMALL))
    s.append(Paragraph(
        f"{b('Betroffene:')} Schueler (Patienten/Sanitaeter), Lehrkraefte, "
        "Schulpersonal, Besucher (als Patienten).", BODY))
    s.append(sp(3))

    # §3
    s.append(Paragraph("3.  Rechte und Pflichten des Auftraggebers", H2))
    s.append(Paragraph(
        "Allein verantwortlich fuer Zulaessigkeit (Art. 6 DSGVO) und Betroffenenrechte "
        "(Art. 12-22 DSGVO). Aenderungen gemeinsam abstimmen. Pruefungsrecht "
        "(Art. 28 Abs. 3 Satz 2 lit. h DSGVO).", BODY))
    s.append(sp(3))

    # §4
    s.append(Paragraph("4.  Weisungsberechtigte", H2))
    s.append(Paragraph(
        f"{b('Auftraggeber:')} Michael Koops, +49 40 428 971-0", BODY))
    s.append(Paragraph(
        f"{b('Auftragnehmer:')} Viktor Gnjatic, 0160 96245201, support@schulsaniapp.com", BODY))
    s.append(Paragraph(
        "Muendliche Weisungen: unverzueglich schriftlich bestaetigen. "
        "Aufbewahrung: Geltungsdauer + 3 Kalenderjahre.", BODY))
    s.append(sp(3))

    # §5
    s.append(Paragraph("5.  Pflichten des Auftragnehmers", H2))
    pflichten = [
        "Verarbeitung nur nach Weisungen (Art. 28 Abs. 3 Satz 2 lit. a DSGVO)",
        "Keine Verwendung fuer eigene Zwecke; keine Kopien ohne Wissen",
        "Strikte Trennung der Daten des Auftraggebers",
        "Ueberpruefung: TOMs, Zugriffsrechte, Loeschfristen",
        "Unterstuetzung bei Betroffenenrechten, Verarbeitungsverzeichnis (Art. 28 Abs. 3 lit. e, f)",
        "Hinweis bei rechtswidrigen Weisungen (Art. 28 Abs. 3 Satz 3 DSGVO)",
        "Berichtigung/Loeschung/Einschraenkung auf Weisung",
        "Auskuenfte nur nach Weisung",
        "Jaehrliches Audit mit Bericht (Art. 32 Abs. 1 lit. d DSGVO)",
        "Vertraulichkeit (auch nach Vertragsende)",
        "Verpflichtung der Beschaeftigten zur Verschwiegenheit (Art. 28 Abs. 3 lit. b, Art. 29 DSGVO)",
    ]
    for p in pflichten:
        s.append(Paragraph(f"\u2022  {p}", BULLET))
    s.append(sp(3))

    # §6
    s.append(Paragraph("6.  Datenschutzverletzungen", H2))
    s.append(Paragraph(
        "Unverzuegliche Meldung an Auftraggeber. Unterstuetzung bei Art. 33/34 DSGVO. "
        "Meldungen an Aufsichtsbehoerden nur nach Weisung.", BODY))
    s.append(sp(3))

    # §7
    s.append(Paragraph("7.  Subunternehmer (Art. 28 Abs. 3 lit. d DSGVO)", H2))
    s.append(Paragraph(
        "Beauftragung nur mit Genehmigung. Auftragnehmer haftet.", BODY))
    sub = [
        ["Empfaenger", "Sitz", "Taetigkeit"],
        ["Netcup GmbH", "Wien (EU)", "Server-/Datenbankhosting; kein Drittland; AVV Art. 28"],
        ["Apple Inc. (APNs)", "USA", "Push iOS; technische Bezeichner; EU-US DPF"],
        ["Google LLC (FCM)", "USA", "Push Android; technische Bezeichner; EU-US DPF"],
    ]
    s.append(build_table(sub, [32*mm, 20*mm, pw - 52*mm]))
    s.append(Paragraph(
        "Apple/Google: eigene Verantwortliche. EU-US DPF. "
        "Kein externer E-Mail-Dienst: SMTP in der EU.", SMALL))
    s.append(sp(3))

    # §8
    s.append(Paragraph("8.  TOMs (Art. 32 DSGVO)", H2))
    s.append(Paragraph("Vollstaendiger Anhang: Dokument 03.", BODY))
    s.append(sp(3))

    # §9
    s.append(Paragraph("9.  Beendigung (Art. 28 Abs. 3 lit. g DSGVO)", H2))
    s.append(Paragraph(
        "Herausgabe oder Loeschung aller Daten/Unterlagen. Loeschung spaetestens "
        "3 Monate nach Beendigung. Bestaetigung mit Datumsangabe.", BODY))
    s.append(sp(3))

    # §10
    s.append(Paragraph("10.  Verguetung", H2))
    s.append(Paragraph("Vorerst unentgeltlich. Spaetere Verguetung gesondert.", BODY))
    s.append(sp(3))

    # §11
    s.append(Paragraph("11.  Haftung", H2))
    s.append(Paragraph(
        "Nach Art. 82 DSGVO. Ausschluss bei leichter Fahrlaessigkeit ohne Datenverstoss.", BODY))
    s.append(sp(3))

    # §12
    s.append(Paragraph("12.  Vertragsstrafe", H2))
    s.append(Paragraph("Keine vereinbart.", BODY))
    s.append(sp(3))

    # §13
    s.append(Paragraph("13.  Sonstiges", H2))
    s.append(Paragraph(
        "Aufbewahrung: Geltungsdauer + 3 Jahre. Schriftform fuer Nebenabreden. "
        "Salvatorische Klausel.", BODY))
    s.append(sp(3))

    # §14
    s.append(Paragraph("14.  Vertragsuebernahme (Viktor Gnjatic)", H2))
    s.append(Paragraph(
        "Weisungsempfaenger Viktor Gnjatic ist minderjaehrig. Er beabsichtigt, "
        "nach familiengerichtlicher Genehmigung (paragraph 112 BGB) ein Gewerbe zu "
        "gruenden und die Vertragsposition zu uebernehmen.", BODY))
    s.append(Paragraph(
        f"{b('Voraussetzungen:')} (a) Gewerbegrundung, (b) Genehmigung paragraph 112 BGB. "
        "Uebernahme erst nach 12 Monaten moeglich.", BODY))
    s.append(Paragraph(
        f"{b('Durchfuehrung:')} Schriftliche Vereinbarung (paragraph 415 BGB), "
        "wirksam mit Unterschrift. Bis dahin: Kremena Teofilova Todorova als Auftragnehmerin.", BODY))
    s.append(sp(8))

    # Signatures — KeepTogether ensures both blocks stay on the same page
    sig_block = []
    sig_block.append(Paragraph("Unterschriften", H2))
    sig_block.append(sp(4))
    sig_block.append(Paragraph("Hamburg, den ____________________", BODY))
    sig_block.append(sp(6))
    sig_block.append(Paragraph(f"{b('Auftraggeber (Gymnasium Blankenese):')}", BODY))
    sig_block.append(Paragraph("______________________________________", BODY))
    sig_block.append(Paragraph("Michael Koops, Schulleiter", SMALL))
    sig_block.append(sp(10))
    sig_block.append(Paragraph("Hamburg, den ____________________", BODY))
    sig_block.append(sp(6))
    sig_block.append(Paragraph(f"{b('Auftragnehmer:')}", BODY))
    sig_block.append(Paragraph("______________________________________", BODY))
    sig_block.append(Paragraph("Kremena Teofilova Todorova", SMALL))
    sig_block.append(Paragraph("(gesetzliche Vertreterin des minderjaehrigen Viktor Gnjatic)", SMALL))
    s.append(KeepTogether(sig_block))

    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"AVV"),
              onLaterPages=lambda c,d: footer(c,d,"AVV"))
    print("OK: 04_AVV.pdf")


# ═══════════════════════════════════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════════════════════════════════
if __name__ == "__main__":
    print(f"Output: {OUT_DIR}")
    build_00()
    build_01()
    build_02()
    build_03()
    build_04()
    print("\nFertig. Alle 5 PDFs in", OUT_DIR)
