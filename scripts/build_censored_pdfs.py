#!/usr/bin/env python3
"""
Erzeugt zensierte Versionen aller rechtlichen PDFs.
Persoenliche Daten werden durch Schwaerzungen (schwarze Balken) ersetzt.
"""
import os
import re
from datetime import date
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.enums import TA_LEFT, TA_RIGHT, TA_CENTER, TA_JUSTIFY
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    HRFlowable, KeepTogether,
)
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ARIAL = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
pdfmetrics.registerFont(TTFont("AU", ARIAL))
pdfmetrics.registerFont(TTFont("AUB", ARIAL))

# Colors
C_BLACK = colors.Color(0.05, 0.05, 0.05)
C_DARK = colors.Color(0.15, 0.15, 0.15)
C_MID = colors.Color(0.40, 0.40, 0.40)
C_LIGHT = colors.Color(0.70, 0.70, 0.70)
C_RULE = colors.Color(0.82, 0.82, 0.82)
C_WHITE = colors.white
C_REDACT = colors.Color(0.1, 0.1, 0.1)  # Black for redaction

TODAY = date.today().strftime("%d.%m.%Y")

def S(name, **kw):
    defaults = dict(fontName="AU", fontSize=9, leading=13, spaceAfter=0, textColor=C_DARK)
    defaults.update(kw)
    return ParagraphStyle(name, **defaults)

# Styles
COVER_TITLE = S("ct", fontName="AUB", fontSize=28, leading=34, alignment=TA_CENTER, textColor=C_BLACK, spaceAfter=2*mm)
COVER_SUB = S("cs", fontSize=13, leading=17, alignment=TA_CENTER, textColor=C_MID, spaceAfter=3*mm)
H1 = S("h1", fontName="AUB", fontSize=12, leading=16, spaceBefore=10*mm, spaceAfter=4*mm, textColor=C_BLACK)
H2 = S("h2", fontName="AUB", fontSize=10, leading=14, spaceBefore=6*mm, spaceAfter=3*mm, textColor=C_DARK)
BODY = S("body", alignment=TA_JUSTIFY, spaceAfter=2.5*mm)
BODY_L = S("bodyl", alignment=TA_LEFT, spaceAfter=2.5*mm)
BOLD = S("bold", fontName="AUB", spaceAfter=1.5*mm)
BULLET = S("bullet", leftIndent=12, bulletIndent=0, spaceAfter=1.5*mm)
SUB = S("sub", leftIndent=22, bulletIndent=10, fontSize=8.5, leading=11.5, spaceAfter=1*mm)
SMALL = S("small", fontSize=8, leading=10.5, textColor=C_MID)
SENDER = S("sender", fontSize=8.5, leading=11.5, alignment=TA_RIGHT, textColor=C_MID)
RECIP = S("recip", fontSize=9, leading=12.5, alignment=TA_LEFT, textColor=C_DARK)
DATE_R = S("dater", fontSize=9, leading=12, alignment=TA_RIGHT, textColor=C_DARK)
SUBJECT = S("subj", fontName="AUB", fontSize=13, leading=17, spaceBefore=3*mm, spaceAfter=5*mm, textColor=C_BLACK)
CLOSING = S("closing", spaceBefore=12*mm, spaceAfter=2*mm)
SIG = S("sig", spaceAfter=0.5*mm)
TH = S("th", fontName="AUB", fontSize=8, leading=10.5, textColor=C_WHITE)
TD = S("td", fontSize=8, leading=11)

def b(t): return f"<b>{t}</b>"

def redact(text):
    """Replace sensitive info with black bars."""
    # Names
    text = text.replace("Viktor Gnjatic", "[REDACTED]")
    text = text.replace("Kremena Teofilova Todorova", "[REDACTED]")
    text = text.replace("Michael Koops", "[REDACTED]")
    # Addresses
    text = text.replace("Blankeneser Landstrasse 64", "[REDACTED]")
    text = text.replace("Blankeneser Landstr. 64", "[REDACTED]")
    text = text.replace("Oesterleystrasse 27", "[REDACTED]")
    text = text.replace("Oesterleystr. 27", "[REDACTED]")
    text = text.replace("22587 Hamburg", "[REDACTED]")
    # Contact
    text = text.replace("support@schulsaniapp.com", "[REDACTED]")
    text = text.replace("0160 96245201", "[REDACTED]")
    text = text.replace("+49 40 428 971-0", "[REDACTED]")
    text = text.replace("+49 40 428 971 - 0", "[REDACTED]")
    text = text.replace("michael.koops@bsfb.hamburg.de", "[REDACTED]")
    text = text.replace("gymnasium-blankenese@bsb.hamburg.de", "[REDACTED]")
    # Also redact names in legal clauses
    text = text.replace("Viktor Gnjatic", "[REDACTED]")
    text = text.replace("Kremena Teofilova Todorova", "[REDACTED]")
    text = text.replace("Michael Koops", "[REDACTED]")
    return text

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
        data.append([Paragraph(redact(c), style) for c in row])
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
    canvas.setStrokeColor(C_RULE)
    canvas.setLineWidth(0.3)
    canvas.line(25*mm, A4[1] - 20*mm, A4[0] - 25*mm, A4[1] - 20*mm)
    canvas.setFont("AU", 7)
    canvas.setFillColor(C_LIGHT)
    canvas.drawString(25*mm, 14*mm, f"SchulSaniApp  ·  {label}  ·  {TODAY}  ·  ZENSURIERT")
    canvas.drawRightString(A4[0] - 25*mm, 14*mm, str(doc.page))
    canvas.restoreState()

def make_doc(path, label):
    return SimpleDocTemplate(
        path, pagesize=A4,
        leftMargin=25*mm, rightMargin=25*mm,
        topMargin=24*mm, bottomMargin=24*mm,
        title=f"SchulSaniApp — {label} (zensiert)",
        author="SchulSaniApp",
    )

OUT_DIR = os.path.expanduser("~/Desktop/SchulSaniApp_Datenschutzunterlagen_ZENSIERT")
os.makedirs(OUT_DIR, exist_ok=True)
pw = A4[0] - 50*mm


def build_00():
    doc = make_doc(f"{OUT_DIR}/00_LESEHINWEIS.pdf", "Lesehinweis")
    s = []
    s.append(sp(30))
    s.append(Paragraph("SchulSaniApp", COVER_TITLE))
    s.append(sp(3))
    s.append(Paragraph("Datenschutzrechtliche Unterlagen", COVER_SUB))
    s.append(rule("40%", 0.6))
    s.append(sp(4))
    s.append(Paragraph("[DOKUMENT IST ZENSIERT]", S("redact", fontName="AUB", fontSize=14, leading=18, alignment=TA_CENTER, textColor=C_REDACT)))
    s.append(sp(4))
    s.append(Paragraph("Alle personenbezogenen Daten wurden geschwaerzt.", S("redactnote", fontSize=10, leading=14, alignment=TA_CENTER, textColor=C_MID)))
    s.append(sp(8))
    s.append(Paragraph("Dokumentenuebersicht", H1))
    s.append(sp(2))
    s.append(Paragraph(
        "Dieses Paket enthaelt die datenschutzrechtlichen Unterlagen fuer den Einsatz "
        "der SchulSaniApp am Gymnasium Blankenese.", BODY))
    s.append(sp(4))
    rows = [
        ["Nr.", "Dokument", "Typ", "Beschreibung"],
        ["01", "Anschreiben", "Korrespondenz", "Einfuehrung, Uebersicht, naechste Schritte"],
        ["02", "Datenschutzkonzept", "Pruefdokument", "Verarbeitung, Rechtsgrundlagen, Loeschkonzept"],
        ["03", "TOMs", "Anhang", "Technische und organisatorische Massnahmen"],
        ["04", "AVV", "Vertrag", "Auftragsverarbeitungsvertrag nach Art. 28 DSGVO"],
        ["05", "Leistungsvertrag", "Vertrag", "Verfuegbarkeit, Support, Verguetung"],
        ["06", "DSFA-Entwurf", "Pruef-Entwurf", "Datenschutz-Folgenabschaetzung nach Art. 35"],
        ["07", "Vollmacht", "Anlage", "Vollmacht fuer Viktor Gnjatic"],
        ["08", "Verpflichtungserklaerung", "Anlage", "Datenschutz-Verpflichtung der Sanitaeter"],
        ["09", "TIA (Apple SCC)", "Anhang", "Transfer Impact Assessment fuer Apple SCC"],
        ["10", "Art. 13 Aushang", "Aushangsblatt", "Datenschutzhinweis fuer Patienten"],
    ]
    pw = A4[0] - 50*mm
    s.append(build_table(rows, [10*mm, 30*mm, 25*mm, pw - 65*mm]))
    s.append(sp(4))
    s.append(Paragraph(
        f"Stand: {TODAY}. Bei Fragen: [REDACTED]", SMALL))
    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Lesehinweis"),
              onLaterPages=lambda c,d: footer(c,d,"Lesehinweis"))
    print("OK: 00_LESEHINWEIS.pdf")


def build_01():
    doc = make_doc(f"{OUT_DIR}/01_Anschreiben.pdf", "Anschreiben")
    s = []
    for line in [b("SchulSaniApp"), "[REDACTED]", "[REDACTED]", "[REDACTED]", "[REDACTED]", "[REDACTED]"]:
        s.append(Paragraph(line, SENDER))
    s.append(sp(10))
    for line in ["[REDACTED]", "[REDACTED]", "[REDACTED]", "[REDACTED]"]:
        s.append(Paragraph(line, RECIP))
    s.append(sp(6))
    s.append(Paragraph(f"Hamburg, den {TODAY}", DATE_R))
    s.append(sp(10))
    s.append(Paragraph(b("SchulSaniApp — Einsatz an Ihrer Schule"), SUBJECT))
    s.append(rule())
    s.append(sp(2))
    s.append(Paragraph("Sehr geehrte Damen und Herren,", BODY_L))
    s.append(sp(3))
    s.append(Paragraph(
        "wir freuen uns, der Schulsanitaetsgruppe des Gymnasiums Blankenese mit der "
        f"{b('SchulSaniApp')} eine Software zur Verfuegung zu stellen.", BODY))
    s.append(sp(3))
    s.append(Paragraph(
        "Damit die App datenschutzkonform eingesetzt werden kann, uebersenden wir:", BODY))
    s.append(sp(2))
    s.append(Paragraph(
        f"1.  {b('Auftragsverarbeitungsvertrag (AVV)')} nach Art. 28 DSGVO", BODY))
    s.append(Paragraph(
        f"2.  {b('Datenschutzkonzept mit TOMs')} als Pruefungsgrundlage", BODY))
    s.append(sp(6))
    s.append(Paragraph(
        f"Bei Fragen: {b('[REDACTED]')}, {b('[REDACTED]')}.", BODY))
    s.append(sp(10))
    s.append(Paragraph("Mit freundlichen Gruessen", CLOSING))
    s.append(sp(14))
    s.append(Paragraph("[REDACTED]", SIG))
    s.append(Paragraph("fuer die SchulSaniApp", SMALL))
    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Anschreiben"),
              onLaterPages=lambda c,d: footer(c,d,"Anschreiben"))
    print("OK: 01_Anschreiben.pdf")


def build_02():
    doc = make_doc(f"{OUT_DIR}/02_Datenschutzkonzept.pdf", "Datenschutzkonzept")
    s = []
    s.append(Paragraph("Datenschutzkonzept", H1))
    s.append(Paragraph("SchulSaniApp", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(2))
    meta = [
        ["", ""],
        ["Stand", TODAY],
        ["Anbieterin", "[REDACTED]"],
        ["Weisungsempfaenger", "[REDACTED]"],
        ["Auftraggeber", "[REDACTED]"],
    ]
    pw = A4[0] - 50*mm
    s.append(build_table(meta, [32*mm, pw - 32*mm]))
    s.append(sp(3))
    s.append(Paragraph(
        "Vertragsuebernahme (AVV Ziffer 14): Nach Genehmigung des Familiengerichts "
        "Hamburg (paragraph 112 BGB) kann die Vertragsposition auf [REDACTED] "
        "uebergehen (paragraph 415 BGB).", SMALL))
    s.append(sp(2))
    s.append(Paragraph(
        "Dieses Konzept dient als Grundlage fuer die datenschutzrechtliche Pruefung "
        "durch den schulischen Datenschutzbeauftragten (Art. 28 DSGVO).", BODY))
    s.append(sp(4))

    s.append(Paragraph("1.  Die Software", H1))
    s.append(Paragraph(
        "SchulSaniApp: Verwaltungs- und Einsatzsoftware fuer den Schulsanitaetsdienst.", BODY))
    for item in ["Dienstplan und Bereitschaftsstatus", "Einsatzannahme und -dokumentation (PDF-Export)",
                 "Neuigkeiten und Push-Benachrichtigungen", "Nutzerverwaltung mit rollenbasierten Zugriffsrechten"]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(sp(3))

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
    s.append(sp(3))

    s.append(Paragraph("3.  Zwecke", H1))
    for z in ["Organisation des Schulsanitaetsdienstes", "Annahme und Dokumentation von Einsaetzen",
              "Kommunikation innerhalb der Gruppe", "Information der Schulleitung"]:
        s.append(Paragraph(f"\u2022  {z}", BULLET))
    s.append(sp(3))

    s.append(Paragraph("4.  Server und Infrastruktur", H1))
    s.append(Paragraph(f"{b('Serverstandort:')} EU, derzeit Oesterreich.", BODY))
    s.append(Paragraph(f"{b('Push (Drittland/USA):')} Apple APNs, Google FCM. EU-US Data Privacy Framework.", BODY))
    s.append(Paragraph(f"{b('E-Mail:')} Eigener SMTP-Server in der EU.", BODY))
    s.append(sp(3))

    s.append(Paragraph("5.  TOMs (Kurzfassung)", H1))
    s.append(Paragraph("Vollstaendiger Anhang: Dokument 03.", SMALL))
    s.append(sp(3))

    s.append(Paragraph("6.  Loesch- und Aufbewahrungskonzept", H1))
    loesch = [
        ["Datenkategorie", "Frist", "Grundlage"],
        ["Eingereichte Einsatzprotokolle", "10 Jahre", "paragraph 147 AO, paragraph 257 HGB"],
        ["Protokollentwuerfe", "30 Tage", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Abwesenheitsantraege", "Schulj. + 1 J.", "paragraph 40c SchulG Hamburg"],
        ["Dienstplaege", "1 Jahr", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Bereitschaftsstatus", "30 Tage", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Neuigkeiten", "90 Tage", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Zugriffsprotokolle", "12 Monate", "Art. 5 Abs. 2 DSGVO"],
        ["Konsolenprotokolle", "12 Monate", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Sitzungen", "Widerruf / 30 T.", "Art. 6 Abs. 1 lit. f DSGVO"],
        ["Kontodaten", "Loeschung / 2 J.", "Art. 17 Abs. 2 lit. a DSGVO"],
        ["E2E-Patientendaten", "10 Jahre", "Art. 9 Abs. 2 lit. h DSGVO"],
        ["Backups", "90 Tage", "Art. 6 Abs. 1 lit. f DSGVO"],
    ]
    s.append(build_table(loesch, [40*mm, 28*mm, pw - 68*mm]))
    s.append(sp(3))

    s.append(Paragraph("7.  Rechte der betroffenen Personen", H1))
    s.append(Paragraph(
        "Auftraggeber: allein verantwortlich (Art. 12-22 DSGVO). "
        "Auftragnehmer: leitet Anfragen weiter, fuehrt Berichtigungen/Loeschungen auf Weisung durch.", BODY))
    s.append(sp(3))

    s.append(Paragraph("8.  Meldung von Datenschutzverletzungen", H1))
    s.append(Paragraph(
        "Unverzuegliche Meldung an Auftraggeber. Unterstuetzung bei Art. 33/34 DSGVO.", BODY))
    s.append(sp(3))

    s.append(Paragraph("9.  Subunternehmer", H1))
    sub = [
        ["Empfaenger", "Sitz", "Taetigkeit"],
        ["Netcup GmbH", "Wien (EU)", "Server-/Datenbankhosting; kein Drittlandtransfer; AVV Art. 28"],
        ["Apple Inc. (APNs)", "USA", "Push iOS; technische Bezeichner; EU-US DPF"],
        ["Google LLC (FCM)", "USA", "Push Android; technische Bezeichner; EU-US DPF"],
    ]
    s.append(build_table(sub, [32*mm, 20*mm, pw - 52*mm]))
    s.append(Paragraph("Kein externer E-Mail-Dienst. Eigener SMTP-Server in der EU.", SMALL))

    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Datenschutzkonzept"),
              onLaterPages=lambda c,d: footer(c,d,"Datenschutzkonzept"))
    print("OK: 02_Datenschutzkonzept.pdf")


def build_03():
    doc = make_doc(f"{OUT_DIR}/03_TOMs_Anhang.pdf", "TOMs")
    s = []
    s.append(Paragraph("Technische und organisatorische Massnahmen (TOMs)", H1))
    s.append(Paragraph("SchulSaniApp  ·  Stand: " + TODAY, SMALL))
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
         ["OIDC-Anmeldewege oder lokale Konten",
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


def build_04():
    doc = make_doc(f"{OUT_DIR}/04_AVV.pdf", "AVV")
    s = []
    s.append(Paragraph("Auftragsverarbeitungsvertrag", H1))
    s.append(Paragraph("nach Art. 28 Abs. 3 DSGVO", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(3))
    s.append(Paragraph(
        f"{b('Auftraggeber (Verantwortlicher):')} [REDACTED]", BODY))
    s.append(sp(1))
    s.append(Paragraph(
        f"{b('Auftragnehmer (Auftragsverarbeiter):')} [REDACTED]", BODY))
    s.append(sp(4))
    pw = A4[0] - 50*mm

    s.append(Paragraph("1.  Gegenstand und Dauer", H2))
    s.append(Paragraph(
        f"{b('Gegenstand:')} Bereitstellung und Betrieb der {b('SchulSaniApp')} "
        "fuer den Schulsanitaetsdienst des Gymnasiums Blankenese.", BODY))
    for item in ["Dienstplan und Bereitschaftsstatus", "Einsatzannahme und -dokumentation (PDF-Export)",
                 "Neuigkeiten und Push-Benachrichtigungen", "Nutzerverwaltung mit rollenbasierten Zugriffsrechten"]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Ausschliesslich in der EU erbracht (derzeit Oesterreich). "
        "Verlagerung in Drittland nur mit Zustimmung (Art. 44 ff. DSGVO).", BODY))
    s.append(Paragraph(
        f"{b('Dauer:')} 1 Jahr ab Unterzeichnung. Verlaengerung um 1 Jahr bei fehlender "
        "Kuendigung (3 Monate Frist).", BODY))
    s.append(sp(3))

    s.append(Paragraph("2.  Art und Zweck der Verarbeitung", H2))
    s.append(Paragraph(
        f"{b('Zweck:')} Betrieb des Schulsanitaetsdienstes.", BODY))
    s.append(Paragraph(b("Personenbezogene Daten:"), BOLD))
    for label, text in [
        ("Stammdaten:", "Vorname, Nachname, E-Mail, Telefon, Benutzername, Rolle"),
        ("Einsatz-/Gesundheitsdaten (Art. 9 DSGVO):", "Patientenangaben, Vitalwerte, "
         "Verletzungen, Behandlungsmassnahmen, Einsatzverlauf"),
        ("Organisationsdaten:", "Dienstplan, Bereitschaftsstatus, Beurlaubungen, Neuigkeiten"),
        ("Technische Daten:", "Push-Tokens, Geraetekennungen, IP-Adressen, Logs"),
    ]:
        s.append(Paragraph(f"\u2022  {b(label)} {text}", BULLET))
    s.append(sp(3))

    s.append(Paragraph("3.  Rechte und Pflichten des Auftraggebers", H2))
    s.append(Paragraph(
        "Allein verantwortlich fuer Zulaessigkeit (Art. 6 DSGVO) und Betroffenenrechte "
        "(Art. 12-22 DSGVO).", BODY))
    s.append(sp(3))

    s.append(Paragraph("4.  Weisungsberechtigte", H2))
    s.append(Paragraph(f"{b('Auftraggeber:')} [REDACTED]", BODY))
    s.append(Paragraph(f"{b('Auftragnehmer:')} [REDACTED]", BODY))
    s.append(sp(3))

    s.append(Paragraph("5.  Pflichten des Auftragnehmers", H2))
    pflichten = [
        "Verarbeitung nur nach Weisungen (Art. 28 Abs. 3 Satz 2 lit. a DSGVO)",
        "Keine Verwendung fuer eigene Zwecke; keine Kopien ohne Wissen",
        "Strikte Trennung der Daten des Auftraggebers",
        "Ueberpruefung: TOMs, Zugriffsrechte, Loeschfristen",
        "Hinweis bei rechtswidrigen Weisungen (Art. 28 Abs. 3 Satz 3 DSGVO)",
        "Jaehrliches Audit mit Bericht (Art. 32 Abs. 1 lit. d DSGVO)",
        "Vertraulichkeit (auch nach Vertragsende)",
    ]
    for p in pflichten:
        s.append(Paragraph(f"\u2022  {p}", BULLET))
    s.append(sp(3))

    s.append(Paragraph("6.  Datenschutzverletzungen", H2))
    s.append(Paragraph(
        "Unverzuegliche Meldung an Auftraggeber. Unterstuetzung bei Art. 33/34 DSGVO.", BODY))
    s.append(sp(3))

    s.append(Paragraph("7.  Subunternehmer (Art. 28 Abs. 3 lit. d DSGVO)", H2))
    sub = [
        ["Empfaenger", "Sitz", "Taetigkeit"],
        ["Netcup GmbH", "Wien (EU)", "Server-/Datenbankhosting; kein Drittland; AVV Art. 28"],
        ["Apple Inc. (APNs)", "USA", "Push iOS; technische Bezeichner; EU-US DPF"],
        ["Google LLC (FCM)", "USA", "Push Android; technische Bezeichner; EU-US DPF"],
    ]
    s.append(build_table(sub, [32*mm, 20*mm, pw - 52*mm]))
    s.append(sp(3))

    s.append(Paragraph("8.  TOMs (Art. 32 DSGVO)", H2))
    s.append(Paragraph("Vollstaendiger Anhang: Dokument 03.", BODY))
    s.append(sp(3))

    s.append(Paragraph("9.  Beendigung (Art. 28 Abs. 3 lit. g DSGVO)", H2))
    s.append(Paragraph(
        "Herausgabe oder Loeschung aller Daten/Unterlagen. Loeschung spaetestens "
        "3 Monate nach Beendigung.", BODY))
    s.append(sp(3))

    s.append(Paragraph("10.  Verguetung", H2))
    s.append(Paragraph("Vorerst unentgeltlich.", BODY))
    s.append(sp(3))

    s.append(Paragraph("11.  Haftung", H2))
    s.append(Paragraph("Nach Art. 82 DSGVO.", BODY))
    s.append(sp(3))

    s.append(Paragraph("12.  Vertragsstrafe", H2))
    s.append(Paragraph("Keine vereinbart.", BODY))
    s.append(sp(3))

    s.append(Paragraph("13.  Sonstiges", H2))
    s.append(Paragraph("Aufbewahrung: Geltungsdauer + 3 Jahre. Schriftform fuer Nebenabreden.", BODY))
    s.append(sp(3))

    s.append(Paragraph("14.  Vertragsuebernahme ([REDACTED])", H2))
    s.append(Paragraph(
        "Weisungsempfaenger [REDACTED] ist minderjaehrig. Er beabsichtigt, "
        "nach familiengerichtlicher Genehmigung (paragraph 112 BGB) ein Gewerbe zu "
        "gruenden und die Vertragsposition zu uebernehmen.", BODY))
    s.append(Paragraph(
        f"{b('Voraussetzungen:')} (a) Gewerbegrundung, (b) Genehmigung paragraph 112 BGB.", BODY))
    s.append(Paragraph(
        f"{b('Durchfuehrung:')} Schriftliche Vereinbarung (paragraph 415 BGB), "
        "wirksam mit Unterschrift.", BODY))
    s.append(sp(8))

    # Signatures
    sig_block = []
    sig_block.append(Paragraph("Unterschriften", H2))
    sig_block.append(sp(4))
    sig_block.append(Paragraph("Hamburg, den ____________________", BODY))
    sig_block.append(sp(6))
    sig_block.append(Paragraph(f"{b('Auftraggeber (Gymnasium Blankenese):')}", BODY))
    sig_block.append(Paragraph("______________________________________", BODY))
    sig_block.append(Paragraph("[REDACTED]", SMALL))
    sig_block.append(sp(10))
    sig_block.append(Paragraph("Hamburg, den ____________________", BODY))
    sig_block.append(sp(6))
    sig_block.append(Paragraph(f"{b('Auftragnehmer:')}", BODY))
    sig_block.append(Paragraph("______________________________________", BODY))
    sig_block.append(Paragraph("[REDACTED]", SMALL))
    sig_block.append(Paragraph("[REDACTED]", SMALL))
    s.append(KeepTogether(sig_block))

    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"AVV"),
              onLaterPages=lambda c,d: footer(c,d,"AVV"))
    print("OK: 04_AVV.pdf")


def build_05():
    doc = make_doc(f"{OUT_DIR}/05_Leistungsvertrag.pdf", "Leistungsvertrag")
    s = []
    s.append(Paragraph("Leistungs- und Nutzungsvertrag", H1))
    s.append(Paragraph("SchulSaniApp", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(4))
    s.append(Paragraph("[DOKUMENT IST ZENSIERT]", S("redact", fontName="AUB", fontSize=14, leading=18, alignment=TA_CENTER, textColor=C_REDACT)))
    s.append(sp(4))
    s.append(Paragraph("Alle personenbezogenen Daten wurden geschwaerzt.", S("redactnote", fontSize=10, leading=14, alignment=TA_CENTER, textColor=C_MID)))
    s.append(sp(8))
    s.append(Paragraph(f"{b('Vertragsparteien:')} Dieser Vertrag wird geschlossen zwischen", BODY))
    s.append(Paragraph(f"{b('Nutzende Partei:')} [REDACTED]", BODY))
    s.append(Paragraph(f"{b('Anbietende Partei:')} [REDACTED]", BODY))
    s.append(sp(4))
    for heading, text in [
        ("1.  Gegenstand", "Die anbietende Partei stellt der nutzenden Partei die SchulSaniApp zur Verfuegung. Art und Umfang der Datenverarbeitung regelt der gesonderte Auftragsverarbeitungsvertrag (Dokument 04)."),
        ("2.  Verfuegbarkeit", f"{b('Zielverfuegbarkeit:')} 99 Prozent pro Kalendermonat."),
        ("3.  Support", f"Fehlermeldungen: [REDACTED]. {b('Erreichbarkeit:')} Werktage 08:00 bis 18:00 Uhr."),
        ("4.  Papier-Rueckfallverfahren", "Bei Ausfall der App wird der Einsatz auf Papier dokumentiert."),
        ("5.  Verguetung und Laufzeit", f"Vorerst unentgeltlich. {b('Laufzeit:')} 12 Monate. {b('Kopplung:')} Dieser Vertrag endet automatisch mit Beendigung des AVV (Dokument 04) oder Ablauf dessen Laufzeit; Ziffer 10 (Herausgabe) ueberdauert."),
        ("6.  Haftung", "Rechtswahl: BRD. Gerichtsstand: Hamburg."),
    ]:
        s.append(Paragraph(heading, H2))
        s.append(Paragraph(text, BODY))
        s.append(sp(2))
    s.append(sp(8))
    sig_block = []
    sig_block.append(Paragraph("Unterschriften", H2))
    sig_block.append(sp(4))
    sig_block.append(Paragraph("Hamburg, den ____________________", BODY))
    sig_block.append(sp(6))
    sig_block.append(Paragraph(f"{b('Nutzende Partei (Gymnasium Blankenese):')}", BODY))
    sig_block.append(Paragraph("______________________________________", BODY))
    sig_block.append(Paragraph("[REDACTED]", SMALL))
    sig_block.append(sp(10))
    sig_block.append(Paragraph("Hamburg, den ____________________", BODY))
    sig_block.append(sp(6))
    sig_block.append(Paragraph(f"{b('Anbietende Partei:')}", BODY))
    sig_block.append(Paragraph("______________________________________", BODY))
    sig_block.append(Paragraph("[REDACTED]", SMALL))
    s.append(KeepTogether(sig_block))
    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Leistungsvertrag"), onLaterPages=lambda c,d: footer(c,d,"Leistungsvertrag"))
    print("OK: 05_Leistungsvertrag.pdf")


def build_06():
    doc = make_doc(f"{OUT_DIR}/06_DSFA_Entwurf.pdf", "DSFA-Entwurf")
    s = []
    s.append(Paragraph("Datenschutz-Folgenabschaetzung", H1))
    s.append(Paragraph("Entwurf gemaess Art. 35 DSGVO", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(4))
    s.append(Paragraph("[DOKUMENT IST ZENSIERT]", S("redact", fontName="AUB", fontSize=14, leading=18, alignment=TA_CENTER, textColor=C_REDACT)))
    s.append(sp(4))
    s.append(Paragraph("Alle personenbezogenen Daten wurden geschwaerzt.", S("redactnote", fontSize=10, leading=14, alignment=TA_CENTER, textColor=C_MID)))
    s.append(sp(8))
    s.append(Paragraph("1.  Beschreibung der Verarbeitung", H2))
    s.append(Paragraph("Die SchulSaniApp ist eine Verwaltungs- und Einsatzsoftware fuer den Schulsanitaetsdienst. Verarbeitet werden Gesundheitsdaten Minderjaehriger (Art. 9 DSGVO).", BODY))
    s.append(sp(2))
    s.append(Paragraph("2.  Notwendigkeit", H2))
    s.append(Paragraph("Die Verarbeitung ist noetig zur Erfuellung der gesetzlichen Dokumentationspflicht (paragraph 24 Abs. 6 DGUV V1).", BODY))
    s.append(sp(2))
    s.append(Paragraph("3.  Risikobewertung nach WP248", H2))
    s.append(Paragraph("3 von 5 Kriterien erfuellt. DSFA ist erforderlich.", BODY))
    s.append(sp(2))
    s.append(Paragraph("4.  Massnahmen zur Risikominderung", H2))
    for item in ["Serverseitige Verschluesselung (AES-256-GCM)", "Vault mit Vier-Augen-Prinzip", "Push-Payload ohne personenbezogene Daten", "BYOD-Massnahmen", "Automatisierte Loesch-Jobs"]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(sp(2))
    s.append(Paragraph("5.  Ergebnis", H2))
    s.append(Paragraph("Die Risiken werden durch die Massnahmen auf ein angemessenes Niveau gesenkt.", BODY))
    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"DSFA"), onLaterPages=lambda c,d: footer(c,d,"DSFA"))
    print("OK: 06_DSFA_Entwurf.pdf")


def build_07():
    doc = make_doc(f"{OUT_DIR}/07_Vollmacht.pdf", "Vollmacht")
    s = []
    s.append(Paragraph("Vollmacht", H1))
    s.append(Paragraph("fuer Viktor Gnjatic (paragraph 165 BGB)", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(6))
    s.append(Paragraph("Ich, [REDACTED], bevollmaechtige hiermit", BODY))
    s.append(sp(2))
    s.append(Paragraph(b("[REDACTED]"), BODY))
    s.append(sp(2))
    s.append(Paragraph("wirksam zu handeln in allen Angelegenheiten, die den Betrieb und die Weiterentwicklung der SchulSaniApp betreffen.", BODY))
    s.append(sp(4))
    s.append(Paragraph("Diese Vollmacht gilt bis auf Widerruf.", BODY))
    s.append(sp(2))
    s.append(Paragraph("Hamburg, den " + TODAY, BODY))
    s.append(sp(12))
    s.append(Paragraph("______________________________________", BODY))
    s.append(Paragraph("[REDACTED]", SMALL))
    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Vollmacht"), onLaterPages=lambda c,d: footer(c,d,"Vollmacht"))
    print("OK: 07_Vollmacht.pdf")


def build_08():
    doc = make_doc(f"{OUT_DIR}/08_Verpflichtungserklaerung.pdf", "Verpflichtungserklaerung")
    s = []
    s.append(Paragraph("Verpflichtungserklaerung", H1))
    s.append(Paragraph("SchulSaniApp — Datenschutz", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(6))
    s.append(Paragraph("Ich, _________________________________ (Name, Unterschrift), als Schulsanitaeter/in am Gymnasium Blankenese, verpflichte mich:", BODY))
    s.append(sp(2))
    for item in ["Alle personenbezogenen Daten streng vertraulich zu behandeln", "Die Daten ausschliesslich fuer die Dokumentation von Einsaetzen zu verwenden", "Keine Daten an unbefugte Dritte weiterzugeben", "Exportierte PDFs nach Ueberpruefung unverzueglich zu loeschen"]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(sp(4))
    s.append(Paragraph("Hamburg, den " + TODAY, BODY))
    s.append(sp(12))
    s.append(Paragraph("______________________________________", BODY))
    s.append(Paragraph("Datum, Unterschrift", SMALL))
    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Verpflichtung"), onLaterPages=lambda c,d: footer(c,d,"Verpflichtung"))
    print("OK: 08_Verpflichtungserklaerung.pdf")


def build_09():
    doc = make_doc(f"{OUT_DIR}/09_TIA_Apple_SCC.pdf", "TIA Apple SCC")
    s = []
    s.append(Paragraph("Transfer Impact Assessment", H1))
    s.append(Paragraph("Apple Inc. (APNs) — SCC gem. Art. 46 Abs. 2 lit. c DSGVO", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(4))
    s.append(Paragraph("[DOKUMENT IST ZENSIERT]", S("redact", fontName="AUB", fontSize=14, leading=18, alignment=TA_CENTER, textColor=C_REDACT)))
    s.append(sp(4))
    s.append(Paragraph("Alle personenbezogenen Daten wurden geschwaerzt.", S("redactnote", fontSize=10, leading=14, alignment=TA_CENTER, textColor=C_MID)))
    s.append(sp(8))
    for heading, items in [
        ("1.  Beschreibung des Transfers", ["Apple Inc. (USA) betreibt APNs. Push-Benachrichtigungen fuer iOS-Geraete.", "Transfermechanismus: SCC (Art. 46 Abs. 2 lit. c DSGVO). Kein DPF."]),
        ("2.  Rechtsgrundlage", ["Art. 49 Abs. 1 lit. a DSGVO oder SCC als Angemessenheitsgarantie."]),
        ("3.  Rechtliche Lage in den USA", ["FISA Section 702: Am 12.06.2026 abgelaufen.", "EuGH-Verfahren Latombe (C-703/25 P) anhaengig."]),
        ("4.  Massnahmen zur Risikominderung", ["Payload-Minimierung: Keine personenbezogenen Daten im Push.", "Verschluesselung: TLS + Apple-eigene Verschluesselung.", "Kein Gesundheitsdaten-Push.", "Metadaten-Minimierung: 30 Tage Aufbewahrung."]),
        ("5.  Ergebnis", ["Restrisiko durch Supplementary Measures auf angemessenes Niveau gesenkt."]),
        ("6.  Rueckfallklausel", ["SCC und TIA aktualisieren oder Push-Abschaltung."]),
    ]:
        s.append(Paragraph(heading, H2))
        for item in items:
            s.append(Paragraph(f"\u2022  {item}", BULLET))
        s.append(sp(2))
    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"TIA Apple SCC"), onLaterPages=lambda c,d: footer(c,d,"TIA Apple SCC"))
    print("OK: 09_TIA_Apple_SCC.pdf")


def build_10():
    doc = make_doc(f"{OUT_DIR}/10_Art_13_Aushang.pdf", "Art. 13 Aushang")
    s = []
    s.append(Paragraph("Datenschutzhinweis fuer Patientinnen und Patienten", H1))
    s.append(Paragraph("SchulSaniApp — Aushang im Sanitaetsraum", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(4))
    s.append(Paragraph("[DOKUMENT IST ZENSIERT]", S("redact", fontName="AUB", fontSize=14, leading=18, alignment=TA_CENTER, textColor=C_REDACT)))
    s.append(sp(4))
    s.append(Paragraph("Alle personenbezogenen Daten wurden geschwaerzt.", S("redactnote", fontSize=10, leading=14, alignment=TA_CENTER, textColor=C_MID)))
    s.append(sp(8))
    for label, text in [
        ("Verantwortlicher:", "[REDACTED]"),
        ("Datenschutzbeauftragter:", "[REDACTED]"),
        ("Zweck:", "Dokumentation der Erste-Hilfe-Massnahme."),
        ("Rechtsgrundlage:", "Art. 6 Abs. 1 lit. e DSGVO i. V. m. paragraph 98 HmbSG."),
        ("Empfaenger:", "Schulsanitaeter, Schulleitung; Unterauftragsverarbeiter: [REDACTED]."),
        ("Speicherdauer:", "5 Jahre (paragraph 24 Abs. 6 DGUV V1)."),
        ("Rechte:", "Auskunft (Art. 15), Berichtigung (Art. 16), Loeschung (Art. 17), Einschraenkung (Art. 18), Widerspruch (Art. 21)."),
        ("Beschwerderecht:", "HmbBfDI."),
    ]:
        s.append(Paragraph(f"{b(label)} {text}", BULLET))
    s.append(sp(6))
    s.append(Paragraph(b("Verfahren bei bewusstlosen Patienten:"), BOLD))
    s.append(Paragraph("Aushang wird nachtraeglich bei Gesundwerden ausgehaendigt.", BODY))
    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Art. 13 Aushang"), onLaterPages=lambda c,d: footer(c,d,"Art. 13 Aushang"))
    print("OK: 10_Art_13_Aushang.pdf")


def build_papierformular():
    doc = make_doc(f"{OUT_DIR}/Papier_Standardformular.pdf", "Papierformular")
    s = []
    s.append(Paragraph("SchulSaniApp — Papierformular", H1))
    s.append(Paragraph("Einsatzdokumentation bei App-Ausfall", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(4))
    s.append(Paragraph("Dieses Formular ist bei Ausfall der App zu verwenden.", BODY))
    s.append(sp(6))
    rows = [
        ["Feld", "Eintrag"],
        ["Name des/der Sanitaeters/in", ""],
        ["Datum und Uhrzeit", ""],
        ["Ort des Einsatzes", ""],
        ["Vitalwerte", ""],
        ["Verletzung / Beschwerde", ""],
        ["Behandlungsmassnahme", ""],
        ["Name des/der Patienten/in", ""],
        ["Unterschrift Sanitaeter/in", ""],
        ["Unterschrift betreuende Lehrkraft", ""],
    ]
    s.append(build_table(rows, [40*mm, pw - 40*mm]))
    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Papierformular"), onLaterPages=lambda c,d: footer(c,d,"Papierformular"))
    print("OK: Papier_Standardformular.pdf")


if __name__ == "__main__":
    print(f"Output: {OUT_DIR}")
    build_00()
    build_01()
    build_02()
    build_03()
    build_04()
    build_05()
    build_06()
    build_07()
    build_08()
    build_09()
    build_10()
    build_papierformular()
    print("\nFertig. Alle 12 zensierten PDFs in", OUT_DIR)
