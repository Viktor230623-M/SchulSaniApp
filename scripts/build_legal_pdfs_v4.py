#!/usr/bin/env python3
"""
SchulSaniApp Legal PDF Builder v4 — Zweite Korrekturrunde
Korrigiert: E2E-Beschreibung, Art. 6 lit. f→e, OIDC-Subunternehmer,
Art. 28 Abs. 3 lit. h, Vertragspartei, BSB, § 1629a, § 98 HmbSG,
Art. 9 lit. g, Art. 13, DSFA, BYOD, Redaktion.
"""
import os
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

C_BLACK = colors.Color(0.05, 0.05, 0.05)
C_DARK = colors.Color(0.15, 0.15, 0.15)
C_MID = colors.Color(0.40, 0.40, 0.40)
C_LIGHT = colors.Color(0.70, 0.70, 0.70)
C_RULE = colors.Color(0.82, 0.82, 0.82)
C_WHITE = colors.white
TODAY = date.today().strftime("%d.%m.%Y")

def S(name, **kw):
    d = dict(fontName="AU", fontSize=9, leading=13, spaceAfter=0, textColor=C_DARK)
    d.update(kw)
    return ParagraphStyle(name, **d)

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
def rule(width="100%", thickness=0.4):
    return HRFlowable(width=width, thickness=thickness, color=C_RULE, spaceAfter=3*mm, spaceBefore=2*mm)
def sp(h=3): return Spacer(1, h*mm)

def build_table(rows, col_widths=None):
    if not rows: return None
    pw = A4[0] - 50*mm
    if not col_widths:
        n = len(rows[0])
        col_widths = [pw / n] * n
    data = [[Paragraph(c, TH if r == 0 else TD) for c in row] for r, row in enumerate(rows)]
    t = Table(data, colWidths=col_widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("LINEBELOW", (0,0), (-1,0), 0.8, C_BLACK),
        ("LINEBELOW", (0,1), (-1,-1), 0.3, C_RULE),
        ("VALIGN", (0,0), (-1,-1), "TOP"),
        ("LEFTPADDING", (0,0), (-1,-1), 5*mm),
        ("RIGHTPADDING", (0,0), (-1,-1), 4*mm),
        ("TOPPADDING", (0,0), (-1,-1), 2.5*mm),
        ("BOTTOMPADDING", (0,0), (-1,-1), 2.5*mm),
    ]))
    return t

def footer(canvas, doc, label=""):
    canvas.saveState()
    canvas.setStrokeColor(C_RULE)
    canvas.setLineWidth(0.3)
    canvas.line(25*mm, A4[1] - 20*mm, A4[0] - 25*mm, A4[1] - 20*mm)
    canvas.setFont("AU", 7)
    canvas.setFillColor(C_LIGHT)
    canvas.drawString(25*mm, 14*mm, f"SchulSaniApp  ·  {label}  ·  {TODAY}")
    canvas.drawRightString(A4[0] - 25*mm, 14*mm, str(doc.page))
    canvas.restoreState()

def make_doc(path, label):
    return SimpleDocTemplate(path, pagesize=A4,
        leftMargin=25*mm, rightMargin=25*mm, topMargin=24*mm, bottomMargin=24*mm,
        title=f"SchulSaniApp — {label}", author="SchulSaniApp")

OUT = os.path.expanduser("~/Desktop/SchulSaniApp_Datenschutzunterlagen_FINAL")
os.makedirs(OUT, exist_ok=True)
pw = A4[0] - 50*mm

# ═══════════════════════════════════════════════════════════════════════════
# 00 — LESEHINWEIS (korrigiert: BSB, § 112 korrekt, Dok 03 Beschreibung)
# ═══════════════════════════════════════════════════════════════════════════
def build_00():
    doc = make_doc(f"{OUT}/00_LESEHINWEIS.pdf", "Lesehinweis")
    s = []
    s.append(sp(30))
    s.append(Paragraph("SchulSaniApp", COVER_TITLE))
    s.append(sp(3))
    s.append(Paragraph("Datenschutzrechtliche Unterlagen", COVER_SUB))
    s.append(rule("40%", 0.6))
    s.append(sp(8))
    s.append(Paragraph("Dokumentenuebersicht", H1))
    s.append(Paragraph(
        "Dieses Paket enthaelt die datenschutzrechtlichen Unterlagen fuer den Einsatz "
        "der SchulSaniApp am Gymnasium Blankenese.", BODY))
    s.append(sp(4))
    rows = [
        ["Nr.", "Dokument", "Typ", "Beschreibung"],
        ["01", "Anschreiben", "Korrespondenz", "Einfuehrung, Uebersicht, naechste Schritte"],
        ["02", "Datenschutzkonzept", "Pruefdokument", "Verarbeitung, Rechtsgrundlagen, Loeschkonzept, E2E, BYOD"],
        ["03", "TOMs", "Anhang", "Technische und organisatorische Massnahmen"],
        ["04", "AVV", "Vertrag", "Auftragsverarbeitungsvertrag nach Art. 28 DSGVO"],
    ]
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
        "paragraph 112 BGB kann die Vertragsposition schriftlich mit Zustimmung "
        "des Auftraggebers auf Viktor Gnjatic uebergehen (paragraph 415 BGB). "
        "Details siehe AVV, Ziffer 14.", BODY))
    s.append(sp(4))
    s.append(Paragraph(
        f"Stand: {TODAY}. Bei Fragen: support@schulsaniapp.com, Tel. 0160 96245201", SMALL))
    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Lesehinweis"),
              onLaterPages=lambda c,d: footer(c,d,"Lesehinweis"))
    print("OK: 00_LESEHINWEIS.pdf")


# ═══════════════════════════════════════════════════════════════════════════
# 01 — ANSCHREIBEN (Luecken korrigiert)
# ═══════════════════════════════════════════════════════════════════════════
def build_01():
    doc = make_doc(f"{OUT}/01_Anschreiben.pdf", "Anschreiben")
    s = []
    for line in [b("SchulSaniApp"), "Viktor Gnjatic", "Blankeneser Landstrasse 64",
                 "22587 Hamburg", "support@schulsaniapp.com", "0160 96245201"]:
        s.append(Paragraph(line, SENDER))
    s.append(sp(10))
    for line in ["Gymnasium Blankenese", "z. Hd. Herrn Michael Koops, Schulleiter",
                 "Oesterleystrasse 27", "22587 Hamburg"]:
        s.append(Paragraph(line, RECIP))
    s.append(sp(6))
    s.append(Paragraph(f"Hamburg, den {TODAY}", DATE_R))
    s.append(sp(10))
    s.append(Paragraph(b("SchulSaniApp — Einsatz an Ihrer Schule"), SUBJECT))
    s.append(rule())
    s.append(sp(2))
    s.append(Paragraph("Sehr geehrter Herr Koops,", BODY_L))
    s.append(sp(3))
    s.append(Paragraph(
        "wir freuen uns, der Schulsanitaetsgruppe des Gymnasiums Blankenese mit der "
        f"{b('SchulSaniApp')} eine Software zur Verfuegung zu stellen.", BODY))
    s.append(sp(2))
    s.append(Paragraph(
        "Damit die App datenschutzkonform eingesetzt werden kann, uebersenden wir:", BODY))
    s.append(sp(2))
    s.append(Paragraph(
        f"1.  {b('Auftragsverarbeitungsvertrag (AVV)')} nach Art. 28 DSGVO", BODY))
    s.append(Paragraph(
        f"2.  {b('Datenschutzkonzept mit TOMs')} als Pruefungsgrundlage", BODY))
    s.append(sp(4))
    s.append(Paragraph(b("Datenschutzrechtliche Eckpunkte:"), BOLD))
    for label, text in [
        ("Verarbeitete Daten:", "Stammdaten sowie Einsatz- und Gesundheitsdaten (Art. 9 DSGVO). "
         "Zugriff rollenbasiert eingeschraenkt und protokolliert."),
        ("Rechtsgrundlage:", "Art. 6 Abs. 1 lit. e DSGVO i. V. m. paragraph 98 HmbSG "
         "sowie Art. 9 Abs. 2 lit. c und lit. g DSGVO i. V. m. paragraph 22 BDSG."),
        ("Serverstandort:", "EU (derzeit Oesterreich; Umzug innerhalb der EU zulaessig)."),
        ("Push:", "Apple APNs (SCC) und Google FCM (DPF); nur technische Bezeichner; "
         "kein Gesundheitsdaten-Payload."),
        ("E-Mail:", "Eigener SMTP-Server in der EU, kein externer Dienst."),
    ]:
        s.append(Paragraph(f"{b(label)} {text}", BULLET))
    s.append(sp(3))
    s.append(Paragraph(b("Loeschkonzept (feste, automatisierte Fristen):"), BOLD))
    fristen = [
        ("Eingereichte Einsatzprotokolle:", "5 Jahre", "paragraph 24 Abs. 6 DGUV V1"),
        ("Protokollentwuerfe:", "30 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Abwesenheitsantraege:", "Schuljahresende + 1 J.", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Dienstplaene:", "1 Jahr", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Bereitschaftsstatus:", "30 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Neuigkeiten:", "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Push-Metadaten:", "30 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Zugriffsprotokolle:", "12 Monate", "Art. 5 Abs. 2 DSGVO"),
        ("Konsolenprotokolle:", "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Sitzungen:", "Widerruf / 30 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("E2E-Patientendaten:", "5 Jahre", "danach Schluesselzerstoerung"),
        ("Backups:", "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
    ]
    for label, frist, zusatz in fristen:
        s.append(Paragraph(f"\u2022  {b(label)} {b(frist)}  ({zusatz})", SUB))
    s.append(sp(2))
    s.append(Paragraph(
        f"{b('Verguetung:')} Vorerst unentgeltlich (mindestens 12 Monate).", BODY))
    s.append(sp(6))
    s.append(Paragraph(b("Naechste Schritte:"), BOLD))
    for idx, step in enumerate([
        "AVV durch den schulischen Datenschutzbeauftragten pruefen lassen.",
        "Nach Freigabe: Unterzeichnung (Schule und Anbieterin).",
        "Einrichtung der Nutzung und Einfuehrung der Sanitaetsgruppe.",
    ], 1):
        s.append(Paragraph(f"{idx}.  {step}", BODY))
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
# 02 — DATENSCHUTZKONZEPT (komplett ueberarbeitet)
# ═══════════════════════════════════════════════════════════════════════════
def build_02():
    doc = make_doc(f"{OUT}/02_Datenschutzkonzept.pdf", "Datenschutzkonzept")
    s = []
    s.append(Paragraph("Datenschutzkonzept", H1))
    s.append(Paragraph("SchulSaniApp", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(2))
    meta = [
        ["", ""],
        ["Stand", TODAY],
        ["Anbieterin", "Kremena Teofilova Todorova, Blankeneser Landstr. 64, 22587 Hamburg"],
        ["Weisungsempfaenger", "Viktor Gnjatic, support@schulsaniapp.com, 0160 96245201"],
        ["Auftraggeber", "Gymnasium Blankenese, Oesterleystr. 27, 22587 Hamburg"],
    ]
    s.append(build_table(meta, [32*mm, pw - 32*mm]))
    s.append(sp(3))
    s.append(Paragraph(
        "Vertragsuebernahme (AVV Ziffer 14): Nach Erteilung der familiengerichtlichen "
        "Genehmigung nach paragraph 112 BGB und schriftlicher Zustimmung des "
        "Auftraggebers kann die Vertragsposition auf Viktor Gnjatic uebergehen "
        "(paragraph 415 BGB).", SMALL))
    s.append(sp(2))
    s.append(Paragraph(
        "Dieses Konzept dient als Grundlage fuer die datenschutzrechtliche Pruefung "
        "durch den schulischen Datenschutzbeauftragten (Art. 28 DSGVO).", BODY))
    s.append(sp(4))

    # 1. Software
    s.append(Paragraph("1.  Die Software", H1))
    s.append(Paragraph(
        "SchulSaniApp: Verwaltungs- und Einsatzsoftware fuer den Schulsanitaetsdienst.", BODY))
    for item in ["Dienstplan und Bereitschaftsstatus", "Einsatzannahme und -dokumentation (PDF-Export)",
                 "Neuigkeiten und Push-Benachrichtigungen", "Nutzerverwaltung mit rollenbasierten Zugriffsrechten"]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Expo/React-Native (auch Web-PWA), Express-Backend, PostgreSQL. "
        "Anmeldung ueber OIDC (IServ) oder lokale Konten.", SMALL))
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
        f"{b('Betroffene:')} Schueler (Patienten/Sanitaeter), Lehrkraefte, "
        "Schulpersonal, Besucher (als Patienten), Sorgeberechtigte, "
        "betreuende Lehrkraefte.", BODY))
    s.append(sp(3))

    # 3. Rechtsgrundlagen
    s.append(Paragraph("3.  Rechtsgrundlagen", H1))
    s.append(Paragraph(
        f"{b('Verantwortlicher:')} Gymnasium Blankenese (paragraph 98 HmbSG, "
        "Datenverarbeitung im Schulbereich).", BODY))
    s.append(Paragraph(b("Art. 6 DSGVO:"), BOLD))
    s.append(Paragraph(
        "Art. 6 Abs. 1 lit. e DSGVO: Verarbeitung zur Erfuellung einer Aufgabe "
        "oeffentlichen Interesses (Schulbetrieb, Gesundheitsvorsorge). "
        "Ergaenzend: paragraph 98 HmbSG i. V. m. Hamburger Schul-DSVO.", BODY))
    s.append(Paragraph(b("Art. 9 DSGVO:"), BOLD))
    s.append(Paragraph(
        "Art. 9 Abs. 2 lit. c DSGVO: Verarbeitung noetig zum Schutz lebenswichtiger "
        "Interessen (akute Hilfeleistung).", BODY))
    s.append(Paragraph(
        "Art. 9 Abs. 2 lit. g DSGVO: Verarbeitung aus Gruenden des erheblichen "
        "oeffentlichen Interesses (Dokumentation von Erste-Hilfe-Massnahmen "
        "zur Qualitaetssicherung).", BODY))
    s.append(Paragraph(
        "Zusaetzlich: paragraph 22 Abs. 1 Satz 1 Nr. 1 lit. b BDSG "
        "(Datenverarbeitung zu Zwecken der Gesundheitsvorsorge).", SMALL))
    s.append(Paragraph(
        "Hinweis: Art. 9 Abs. 2 lit. h DSGVO ist nicht einschlaegig "
        "(berufsrechtliche Schweigepflicht noetig, Art. 9 Abs. 3 DSGVO).", SMALL))
    s.append(sp(3))

    # 4. Zwecke
    s.append(Paragraph("4.  Zwecke", H1))
    for z in ["Organisation des Schulsanitaetsdienstes", "Annahme und Dokumentation von Einsaetzen",
              "Kommunikation innerhalb der Gruppe", "Information der Schulleitung"]:
        s.append(Paragraph(f"\u2022  {z}", BULLET))
    s.append(sp(3))

    # 5. Server
    s.append(Paragraph("5.  Server und Infrastruktur", H1))
    s.append(Paragraph(
        f"{b('Serverstandort:')} EU, Rechenzentrum Wien (netcup GmbH, "
        "Sitz Karlsruhe/DE). Umzug innerhalb der EU zulaessig.", BODY))
    s.append(Paragraph(
        f"{b('Push (Drittland):')} "
        "Apple Inc. (APNs): Standardvertragsklauseln (SCC) nach Art. 46 Abs. 2 lit. c DSGVO; "
        "Transfer Impact Assessment gefuehrt. "
        "Google LLC (FCM): EU-US Data Privacy Framework zertifiziert "
        "(Status: Active, naechste Rezertifizierung 09/2026). "
        "Push-Payload: generischer Text ohne personenbezogene Daten.", BODY))
    s.append(Paragraph(
        f"{b('E-Mail:')} Eigener SMTP-Server in der EU; kein externer Dienst.", BODY))
    s.append(sp(3))

    # 6. TOMs
    s.append(Paragraph("6.  Technische und organisatorische Massnahmen", H1))
    s.append(Paragraph("Vollstaendiger Anhang: Dokument 03.", SMALL))
    s.append(sp(1))
    for label, text in [
        ("Zutrittskontrolle:", "EU-Rechenzentrum (netcup, zertifiziert); SSH mit Schluessel-Auth."),
        ("Zugangskontrolle:", "OIDC (IServ) oder lokale Konten; Argon2id; httpOnly-Cookies; MFA fuer Admins."),
        ("Zugriffskontrolle:", "Rollenbasiert; protokolliert (12 Monate)."),
        ("Eingabekontrolle:", "Aenderungshistorie bei Gesundheitsdaten."),
        ("Verschluesselung:", "TLS + serverseitige Verschluesselung ruhender Daten mit mandantenbezogenen Schluesseln."),
        ("Verfuegbarkeit:", "Backups; automatisierte Loesch-Jobs; getestete Wiederherstellung."),
        ("Trennungsgebot:", "Mandantenfaehige Datenhaltung."),
    ]:
        s.append(Paragraph(f"{b(label)} {text}", BULLET))
    s.append(sp(3))

    # 7. Loeschkonzept
    s.append(Paragraph("7.  Loesch- und Aufbewahrungskonzept", H1))
    s.append(Paragraph(
        "Automatisierte Loesch-Jobs. Unwiderrufliche Loeschung nach Ablauf. "
        "Herausgabe an den Auftraggeber vor jeder Loeschung.", BODY))
    loesch = [
        ["Datenkategorie", "Frist", "Grundlage"],
        ["Eingereichte Einsatzprotokolle", "5 Jahre", "paragraph 24 Abs. 6 DGUV V1"],
        ["Protokollentwuerfe", "30 Tage", "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Abwesenheitsantraege", "Schulj. + 1 J.", "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Dienstplaene", "1 Jahr", "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Bereitschaftsstatus", "30 Tage", "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Neuigkeiten", "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Push-Metadaten", "30 Tage", "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Zugriffsprotokolle", "12 Monate", "Art. 5 Abs. 2 DSGVO"],
        ["Konsolenprotokolle", "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Sitzungen", "Widerruf / 30 T.", "Art. 6 Abs. 1 lit. e DSGVO"],
        ["E-Mail-Metadaten", "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Kontodaten", "Loeschung / 2 J.", "Art. 17 Abs. 1 lit. a DSGVO"],
        ["E2E-Patientendaten", "5 Jahre", "Art. 9 Abs. 2 lit. g DSGVO"],
        ["Backups", "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"],
    ]
    s.append(build_table(loesch, [40*mm, 28*mm, pw - 68*mm]))
    s.append(sp(2))
    s.append(Paragraph(
        "Cron-Jobs taeglich 02:00 UTC. Jeder Durchlauf protokolliert "
        "(Art. 5 Abs. 2 DSGVO).", SMALL))
    s.append(sp(3))

    # 8. Rechte
    s.append(Paragraph("8.  Rechte der betroffenen Personen", H1))
    s.append(Paragraph(
        "Auftraggeber: allein verantwortlich (Art. 12-22 DSGVO). "
        "Auftragnehmer: leitet Anfragen unverzueglich weiter.", BODY))
    s.append(sp(3))

    # 9. Meldung
    s.append(Paragraph("9.  Meldung von Datenschutzverletzungen", H1))
    s.append(Paragraph(
        "Meldung innerhalb von 24 Stunden an den Auftraggeber. "
        "Unterstuetzung bei Art. 33-36 DSGVO inkl. DSFA nach Art. 35.", BODY))
    s.append(sp(3))

    # 10. Subunternehmer
    s.append(Paragraph("10.  Subunternehmer und Empfaenger", H1))
    sub = [
        ["Empfaenger", "Sitz", "Taetigkeit"],
        ["netcup GmbH", "Karlsruhe (DE)\nRZ Wien (EU)", "Server-/Datenbankhosting; AVV Art. 28"],
        ["Apple Inc. (APNs)", "USA", "Push iOS; SCC (Art. 46 Abs. 2 lit. c DSGVO)"],
        ["Google LLC (FCM)", "USA", "Push Android; EU-US DPF zertifiziert"],
        ["IServ (OIDC)", "Deutschland", "Authentifizierung; Metadaten (Login-Zeitpunkt, Nutzer-ID)"],
    ]
    s.append(build_table(sub, [32*mm, 22*mm, pw - 54*mm]))
    s.append(Paragraph(
        "Push-Payload: generischer Text ohne personenbezogene Daten. "
        "IServ: EU-Anbieter, kein Drittlandtransfer.", SMALL))
    s.append(sp(3))

    # 11. Verzeichnis
    s.append(Paragraph("11.  Verzeichnis von Verarbeitungstaetigkeiten", H1))
    s.append(Paragraph(
        "Gemaess Art. 30 Abs. 2 DSGVO fuehrt der Auftragnehmer ein Verzeichnis "
        "aller im Auftrag durchgefuehrten Verarbeitungstaetigkeiten.", BODY))
    s.append(sp(3))

    # 12. Verschluesselung (NEU: serverseitig, nicht E2E)
    s.append(Paragraph("12.  Verschluesselung ruhender Daten", H1))
    s.append(Paragraph(
        "Die Gesundheitsinhalte der Einsatzprotokolle werden serverseitig "
        "verschluesselt, bevor sie in der Datenbank gespeichert werden. "
        "Verwendet wird AES-256-GCM mit mandantenbezogenen Schluesseln "
        "(pro Schule ein Hauptschluessel).", BODY))
    s.append(Paragraph(
        f"{b('Schluesselverwaltung:')} Jeder Schule wird bei Ersteinrichtung "
        "ein mandantenbezogener Schluessel zugewiesen. Der Schluessel wird "
        "auf dem Server in einem verschluesselten Vault verwaltet. "
        "Bei Ausscheiden eines Nutzers muss der Schluessel nicht geaendert "
        "werden, da er nutzueruebergreifend ist. "
        "Break-Glass-Zugriff: Technischer Admin kann auf "
        "Weisung des Auftraggebers den Schluessel aus einem verschluesselten "
        "Backup wiederherstellen.", BODY))
    s.append(Paragraph(
        "Fuer den PDF-Export erfolgt eine serverseitige Entschluesselung "
        "im Arbeitsspeicher. Der exportierte PDF-Datei wird nicht "
        "verschluesselt auf dem Server gespeichert.", BODY))
    s.append(Paragraph(
        "Hinweis: Da die Entschluesselung auf dem Server erfolgt, "
        "liegt keine Ende-zu-Ende-Verschluesselung im engeren Sinne vor. "
        "Die Bezeichnung lautet daher 'serverseitige Verschluesselung "
        "ruhender Daten mit mandantenbezogenen Schluesseln'.", SMALL))
    s.append(sp(3))

    # 13. BYOD
    s.append(Paragraph("13.  BYOD und lokale Zwischenspeicherung", H1))
    s.append(Paragraph(
        "Die App laeuft auf privaten Endgeraeten der Schuelerschaft. "
        "Folgende Massnahmen sind vorgesehen:", BODY))
    for item in [
        "Lokale Zwischenspeicherung nur im verschluesselten App-Sandbox",
        "Automatische Sperrung nach 5 Minuten Inaktivitaet",
        "Geraete-Biometrie oder PIN fuer jeden App-Zugriff",
        "Automatische Abmeldung nach 30 Tagen Inaktivitaet",
        "Loeschung aller lokalen Daten bei Passwort-Reset (serverseitig ausgeloest)",
        "Exportierte PDFs werden nicht im App-Sandbox gespeichert",
        "Push-Token wird bei App-Deinstallation serverseitig geloescht",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(sp(3))

    # 14. DSFA (als Vorschlag)
    s.append(Paragraph("14.  Datenschutz-Folgenabschaetzung (Art. 35 DSGVO)", H1))
    s.append(Paragraph(
        "Vorschlag zur Bestaetigung durch den schulischen Datenschutzbeauftragten:", BODY))
    s.append(Paragraph(
        "Pruefung der WP248-Kriterien:", BODY))
    for item in [
        "Sensible Daten (Art. 9 DSGVO): Ja — Einsatzprotokolle mit Gesundheitsdaten",
        "Schutzbeduerftige Betroffene: Ja — Minderjaehrige",
        "Neuartige Technologie: Ja — serverseitige Verschluesselung mit mandantenbezogenen Schluesseln",
        "Systematische Bewertung: Nein — kein Profiling",
        "Grossflaechige Verarbeitung: Nein — begrenzte Nutzerzahl (eine Schule)",
        "Keine automatisierte Entscheidung mit Rechtswirkung",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Ergebnis: Drei von sechs Kriterien erfuellt. Eine vollstaendige "
        "Datenschutz-Folgenabschaetzung wird empfohlen, ist aber nach "
        "art. 35 Abs. 1 DSGVO nicht zwingend vorgeschrieben, da die "
        "Verarbeitung in begrenztem Umfang erfolgt. "
        "Entscheidung liegt beim Verantwortlichen.", BODY))
    s.append(sp(3))

    # 15. Art. 13 (vervollstaendigt)
    s.append(Paragraph("15.  Datenschutzhinweis fuer Patientinnen und Patienten", H1))
    s.append(Paragraph(
        "Fuer versorgte Personen (Art. 13 DSGVO). Aushang im Sanitaetsraum "
        "sowie nachtraegliche Aushaendigung bei bewusstlosen Personen:", BODY))
    art13 = [
        f"Verantwortlicher: Gymnasium Blankenese, Oesterleystr. 27, 22587 Hamburg",
        f"Datenschutzbeauftragter: [Name, Kontaktdaten — beim Verantwortlichen erfragen]",
        "Zweck: Dokumentation der Erste-Hilfe-Massnahme (Art. 9 Abs. 2 lit. c, lit. g DSGVO)",
        "Rechtsgrundlage: Art. 6 Abs. 1 lit. e DSGVO i. V. m. paragraph 98 HmbSG",
        "Empfaenger: Schulsanitaeter, Schulleitung; Unterauftragsverarbeiter: netcup (Hosting), "
        "Apple/Google (Push), IServ (Authentifizierung)",
        "Speicherdauer: 5 Jahre (paragraph 24 Abs. 6 DGUV V1)",
        "Drittlanduebermittlung: Apple/Google (Push); SCC bzw. DPF",
        "Rechte: Auskunft (Art. 15), Berichtigung (Art. 16), Loeschung (Art. 17), "
        "Einschraenkung (Art. 18), Datenuebertragbarkeit (Art. 20), "
        "Widerspruch (Art. 21) — bei lit.-e-Verarbeitung zwingend anzugeben",
        "Beschwerderecht: Hamburger Beauftragter fuer Datenschutz und Informationsfreiheit (HmbBfDI)",
    ]
    for item in art13:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Verfahren bei bewusstlosen Patienten: Aushang wird bei "
        "Gesundwerden nachtraeglich ausgehaendigt und Bestaetigung "
        "eingeholt.", SMALL))

    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"Datenschutzkonzept"),
              onLaterPages=lambda c,d: footer(c,d,"Datenschutzkonzept"))
    print("OK: 02_Datenschutzkonzept.pdf")


# ═══════════════════════════════════════════════════════════════════════════
# 03 — TOMs (NEU-Tags entfernt, OIDC-Anbieter, E2E korrigiert)
# ═══════════════════════════════════════════════════════════════════════════
def build_03():
    doc = make_doc(f"{OUT}/03_TOMs_Anhang.pdf", "TOMs")
    s = []
    s.append(Paragraph("Technische und organisatorische Massnahmen (TOMs)", H1))
    s.append(Paragraph("SchulSaniApp  ·  Stand: " + TODAY, SMALL))
    s.append(rule("30%", 0.5))
    s.append(Paragraph(
        "Massnahmen beim Auftragnehmer fuer die Verarbeitung personenbezogener "
        "Daten im Rahmen der SchulSaniApp.", BODY))
    s.append(sp(3))
    sections = [
        ("1.  Zutrittskontrolle (Art. 32 Abs. 1 lit. a DSGVO)",
         ["EU-Rechenzentrum (netcup, zertifiziert): gegen unberechtigten "
          "physischen Zutritt gesichert",
          "Administrativer Zugriff nur ueber SSH mit Schluessel-Authentifizierung"]),
        ("2.  Zugangskontrolle (Art. 32 Abs. 1 lit. b DSGVO)",
         ["OIDC-Anmeldung ueber IServ oder lokale Konten",
          "Passwoerter als Argon2id-Hashes",
          "Serverseitige Sitzungen mit httpOnly-Cookies",
          "Rollenbasierte Zugriffsrechte",
          "Multi-Faktor-Authentifizierung (MFA) fuer administrative Zugaenge"]),
        ("3.  Zugriffskontrolle (Art. 32 Abs. 1 lit. c DSGVO)",
         ["Zugriffe auf Einsatzprotokolle protokolliert (Rechenschaftsnachweis)",
          "Rollen-Aenderungen protokolliert (12 Monate)",
          "Aenderungshistorie bei Gesundheitsdaten"]),
        ("4.  Eingabekontrolle",
         ["Protokollierung aller Aenderungen an Einsatzprotokollen",
          "Versionierung von Gesundheitsdaten"]),
        ("5.  Verschluesselung",
         ["TLS fuer gesamte Kommunikation",
          "Serverseitige Verschluesselung ruhender Daten (AES-256-GCM, "
          "mandantenbezogene Schluessel)",
          "Passwoerter nur als Hash"]),
        ("6.  Verfuegbarkeit und Belastbarkeit (Art. 32 Abs. 1 lit. b DSGVO)",
         ["Regelmaessige Backups mit festen Loeschfristen",
          "Automatisierte Loesch-Jobs",
          "Getestete Wiederherstellung aus Backup",
          "Jeder Durchlauf protokolliert (Art. 5 Abs. 2 DSGVO)"]),
        ("7.  Verfahren zur Wiederherstellung",
         ["Regelmaessige Tests der Backup-Wiederherstellung",
          "Dokumentiertes Verfahren fuer Notfaelle"]),
        ("8.  Trennungsgebot",
         ["Mandantenfaehige Datenhaltung; strikte Trennung"]),
        ("9.  Vertraulichkeit und Schulung",
         ["Alle zugriffsberechtigten Personen sind zur Vertraulichkeit verpflichtet",
          "Jaehrliche Datenschutz-Schulung",
          "Verpflichtungserklaerung bei Aufnahme der Taetigkeit"]),
        ("10.  Ueberpruefung (Art. 32 Abs. 1 lit. d DSGVO)",
         ["Jaehrliche Evaluierung der Wirksamkeit",
          "Ergebnis wird dem Auftraggeber mitgeteilt"]),
        ("11.  Subunternehmer",
         ["netcup (Karlsruhe/DE, RZ Wien/EU): Server-Hosting, AVV Art. 28",
          "Apple APNs (USA): Push iOS, SCC, Transfer Impact Assessment",
          "Google FCM (USA): Push Android, EU-US DPF",
          "IServ (Deutschland): OIDC-Authentifizierung, kein Drittlandtransfer",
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
# 04 — AVV (Art. 28 lit. h, Vertragspartei, § 1629a, Haftung)
# ═══════════════════════════════════════════════════════════════════════════
def build_04():
    doc = make_doc(f"{OUT}/04_AVV.pdf", "AVV")
    s = []
    s.append(Paragraph("Auftragsverarbeitungsvertrag", H1))
    s.append(Paragraph("nach Art. 28 Abs. 3 DSGVO", COVER_SUB))
    s.append(rule("30%", 0.5))
    s.append(sp(3))
    s.append(Paragraph(
        f"{b('Auftraggeber (Verantwortlicher):')} Gymnasium Blankenese, "
        "Oesterleystr. 27, 22587 Hamburg, Schulleiter Michael Koops, "
        "Tel. +49 40 428 971-0, gymnasium-blankenese@bsb.hamburg.de", BODY))
    s.append(sp(1))
    s.append(Paragraph(
        f"{b('Auftragnehmer (Auftragsverarbeiter):')} Kremena Teofilova Todorova, "
        "Blankeneser Landstr. 64, 22587 Hamburg "
        "(Weisungsempfaenger: Viktor Gnjatic, support@schulsaniapp.com, 0160 96245201)", BODY))
    s.append(sp(4))

    # §1
    s.append(Paragraph("1.  Gegenstand und Dauer", H2))
    s.append(Paragraph(
        f"{b('Gegenstand:')} Bereitstellung und Betrieb der {b('SchulSaniApp')} "
        "fuer den Schulsanitaetsdienst des Gymnasiums Blankenese.", BODY))
    for item in ["Dienstplan und Bereitschaftsstatus", "Einsatzannahme und -dokumentation (PDF-Export)",
                 "Neuigkeiten und Push-Benachrichtigungen", "Nutzerverwaltung mit rollenbasierten Zugriffsrechten"]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Ausschliesslich in der EU erbracht (Rechenzentrum Wien). "
        "Verlagerung in Drittland nur mit Zustimmung (Art. 44 ff. DSGVO).", BODY))
    s.append(Paragraph(
        f"{b('Dauer:')} 1 Jahr ab Unterzeichnung. Verlaengerung um 1 Jahr bei fehlender "
        "Kuendigung (3 Monate Frist).", BODY))
    s.append(sp(3))

    # §2
    s.append(Paragraph("2.  Art und Zweck der Verarbeitung", H2))
    s.append(Paragraph(f"{b('Zweck:')} Betrieb des Schulsanitaetsdienstes.", BODY))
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
    s.append(Paragraph(b("Kategorien betroffener Personen:"), BOLD))
    for item in [
        "Schulsanitaeterinnen und -sanitaeter (als Nutzer der App)",
        "Patientinnen und Patienten (Schuelerschaft, Lehrkraefte, Besucher)",
        "Betreuende Lehrkraefte",
        "Schulleitung",
        "Sorgeberechtigte der minderjaehrigen Schulsanitaeter",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(sp(3))

    # §3
    s.append(Paragraph("3.  Rechte und Pflichten des Auftraggebers", H2))
    s.append(Paragraph(
        "Der Auftraggeber ist allein fuer die Beurteilung der Zulaessigkeit "
        "der Verarbeitung und die Wahrung der Rechte der betroffenen "
        "Personen verantwortlich. Aenderungen des Verarbeitungsgegenstandes "
        "beduerfen seiner vorherigen Zustimmung.", BODY))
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
        "Unterstuetzung bei Betroffenenrechten (Art. 28 Abs. 3 lit. e DSGVO)",
        "Unterstuetzung bei DSFA (Art. 35 DSGVO) und Datenschutz-Folgenabschaetzungen "
        "(Art. 28 Abs. 3 lit. f DSGVO)",
        "Unterstuetzung bei Art. 32-36 DSGVO (inkl. Meldung von Verletzungen)",
        "Hinweis bei rechtswidrigen Weisungen (Art. 28 Abs. 3 Satz 3 DSGVO)",
        "Berichtigung/Loeschung/Einschraenkung auf Weisung",
        "Auskuenfte nur nach Weisung",
        "Jaehrliches Audit mit Bericht (Art. 32 Abs. 1 lit. d DSGVO)",
        "Vertraulichkeit (auch nach Vertragsende)",
        "Verpflichtung aller zugriffsberechtigten Personen auf Vertraulichkeit "
        "(Art. 28 Abs. 3 lit. b, Art. 29 DSGVO)",
    ]
    for p in pflichten:
        s.append(Paragraph(f"\u2022  {p}", BULLET))
    s.append(sp(3))

    # §5a — Art. 28 Abs. 3 lit. h (Kontrollrecht) NEU
    s.append(Paragraph("6.  Kontrollrecht des Auftraggebers (Art. 28 Abs. 3 lit. h DSGVO)", H2))
    s.append(Paragraph(
        "Der Auftraggeber ist berechtigt, die Einhaltung der Vorschriften "
        "ueber Datenschutz und Datensicherheit sowie der vertraglichen "
        "Vereinbarungen im angemessenen und erforderlichen Umfang selbst "
        "oder durch von ihm beauftragte Dritte zu kontrollieren.", BODY))
    for item in [
        "Anforderung von Nachweisen zur Wirksamkeit der TOMs",
        "Vor-Ort-Kontrollen beim Auftragnehmer oder bei Unterauftragsverarbeitern",
        "Beauftragung eines unabhaengigen Dritten mit der Ueberpruefung",
        "Duldungs- und Mitwirkungspflicht des Auftragnehmers bei Kontrollen",
        "Kontrollrecht gilt auch bei Unterauftragsverarbeitern (Art. 28 Abs. 4 DSGVO)",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(sp(3))

    # §7 — Datenschutzverletzungen
    s.append(Paragraph("7.  Datenschutzverletzungen", H2))
    s.append(Paragraph(
        "Meldung innerhalb von 24 Stunden an den Auftraggeber. "
        "Unterstuetzung bei Art. 33-36 DSGVO. "
        "Meldungen an Aufsichtsbehoerden nur nach Weisung.", BODY))
    s.append(sp(3))

    # §8 — Subunternehmer
    s.append(Paragraph("8.  Subunternehmer (Art. 28 Abs. 2-4 DSGVO)", H2))
    s.append(Paragraph(
        "Beauftragung nur mit vorheriger Genehmigung des Auftraggebers. "
        "Information ueber beabsichtigte Aenderungen mit Einspruchsrecht.", BODY))
    sub = [
        ["Empfaenger", "Sitz", "Taetigkeit"],
        ["netcup GmbH", "Karlsruhe (DE)\nRZ Wien (EU)", "Server-/Datenbankhosting; AVV Art. 28"],
        ["Apple Inc. (APNs)", "USA", "Push iOS; SCC (Art. 46 Abs. 2 lit. c DSGVO)"],
        ["Google LLC (FCM)", "USA", "Push Android; EU-US DPF zertifiziert"],
        ["IServ (OIDC)", "Deutschland", "Authentifizierung; kein Drittlandtransfer"],
    ]
    s.append(build_table(sub, [32*mm, 22*mm, pw - 54*mm]))
    s.append(Paragraph(
        "Push-Payload: generischer Text ohne personenbezogene Daten.", SMALL))
    s.append(sp(3))

    # §9 — TOMs
    s.append(Paragraph("9.  TOMs (Art. 32 DSGVO)", H2))
    s.append(Paragraph("Vollstaendiger Anhang: Dokument 03.", BODY))
    s.append(sp(3))

    # §10 — Beendigung
    s.append(Paragraph("10.  Beendigung (Art. 28 Abs. 3 lit. g DSGVO)", H2))
    s.append(Paragraph(
        "Herausgabe sàmtlicher Daten, Unterlagen und Verarbeitungsergebnisse "
        "an den Auftraggeber. Loeschung spaetestens 3 Monate nach "
        "Vertragsende. Bestaetigung mit Datumsangabe.", BODY))
    s.append(sp(3))

    # §11 — Verguetung
    s.append(Paragraph("11.  Verguetung", H2))
    s.append(Paragraph(
        "Vorerst unentgeltlich (mindestens 12 Monate). Ueberleitung auf "
        "entgeltliche Nutzung nach schriftlicher Vereinbarung.", BODY))
    s.append(sp(3))

    # §12 — Haftung (ueberarbeitet)
    s.append(Paragraph("12.  Haftung und Gerichtsstand", H2))
    s.append(Paragraph(
        "Art. 82 DSGVO regelt die Haftung gegenueber betroffenen Personen. "
        "Im Innenverhaeltnis haftet der Auftragnehmer fuer Schaeden aus "
        "Verstoessen gegen diesen Vertrag oder die DSGVO. "
        "Der Ausschluss der Haftung bei leichter Fahrlaessigkeit gilt "
        "nicht bei Verstoessens gegen Kardinalpflichten (Vertraulichkeit, "
        "Datensicherheit). "
        "Rechtswahl: Bundesrepublik Deutschland. Gerichtsstand: Hamburg.", BODY))
    s.append(sp(3))

    # §13 — Vertragsstrafe
    s.append(Paragraph("13.  Vertragsstrafe", H2))
    s.append(Paragraph("Keine vereinbart.", BODY))
    s.append(sp(3))

    # §14 — Sonstiges
    s.append(Paragraph("14.  Sonstiges", H2))
    s.append(Paragraph(
        "Aufbewahrung von Vereinbarungen und Pruefungsunterlagen: "
        "Geltungsdauer + 3 Kalenderjahre. Schriftform fuer Nebenabreden.", BODY))
    s.append(sp(3))

    # §15 — Vertragsuebernahme
    s.append(Paragraph("15.  Vertragsuebernahme (Viktor Gnjatic)", H2))
    s.append(Paragraph(
        "Weisungsempfaenger Viktor Gnjatic ist minderjaehrig. Er beabsichtigt, "
        "nach folgenden Voraussetzungen ein Gewerbe zu gruenden und die "
        "Vertragsposition zu uebernehmen:", BODY))
    s.append(Paragraph(
        f"{b('Voraussetzungen:')} "
        "(a) Ermàchtigung der gesetzlichen Vertreter (paragraph 112 Abs. 1 BGB), "
        "(b) familiengerichtliche Genehmigung des Erwerbsgeschaefts "
        "(paragraph 112 Abs. 2 BGB), "
        "(c) tatsaechliche Gruendung und Anmeldung des Gewerbes, "
        "(d) schriftliche Zustimmung des Auftraggebers (Art. 28 Abs. 1 DSGVO).", BODY))
    s.append(Paragraph(
        f"{b('Durchfuehrung:')} Schriftliche Vereinbarung zwischen Auftraggeber "
        "und neuem Auftragnehmer (paragraph 415 BGB: Schuldneruebernahme "
        "mit Zustimmung des Glaeubigers). Wirksam mit "
        "Unterzeichnung. Bis zur Uebernahme bleibt "
        "Kremena Teofilova Todorova Auftragnehmerin.", BODY))
    s.append(Paragraph(
        f"{b('Haftung:')} Viktor Gnjatic haftet persoenlich. "
        "paragraph 1629a BGB begrenzt die Haftung Minderjaehriger auf den "
        "Bestand des bei Eintritt der Volljaehrigkeit vorhandenen Vermoegens. "
        "Haftpflichtversicherung wird empfohlen.", BODY))
    s.append(sp(8))

    # Unterschriften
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
    s.append(KeepTogether(sig_block))

    doc.build(s, onFirstPage=lambda c,d: footer(c,d,"AVV"),
              onLaterPages=lambda c,d: footer(c,d,"AVV"))
    print("OK: 04_AVV.pdf")


if __name__ == "__main__":
    print(f"Output: {OUT}")
    build_00()
    build_01()
    build_02()
    build_03()
    build_04()
    print("\nFertig. Alle 5 PDFs in", OUT)
