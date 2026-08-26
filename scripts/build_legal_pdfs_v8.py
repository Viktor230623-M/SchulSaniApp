#!/usr/bin/env python3
"""
SchulSaniApp Legal PDF Builder v8 — Abschlussdurchgang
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
    d = dict(fontName="AU", fontSize=9, leading=13,
             spaceAfter=0, textColor=C_DARK)
    d.update(kw)
    return ParagraphStyle(name, **d)


CT = S("ct", fontName="AUB", fontSize=28, leading=34,
       alignment=TA_CENTER, textColor=C_BLACK, spaceAfter=2*mm)
CS = S("cs", fontSize=13, leading=17, alignment=TA_CENTER,
       textColor=C_MID, spaceAfter=3*mm)
H1 = S("h1", fontName="AUB", fontSize=12, leading=16,
       spaceBefore=10*mm, spaceAfter=4*mm, textColor=C_BLACK)
H2 = S("h2", fontName="AUB", fontSize=10, leading=14,
       spaceBefore=6*mm, spaceAfter=3*mm, textColor=C_DARK)
BODY = S("body", alignment=TA_JUSTIFY, spaceAfter=2.5*mm)
BODY_L = S("bodyl", alignment=TA_LEFT, spaceAfter=2.5*mm)
BOLD = S("bold", fontName="AUB", spaceAfter=1.5*mm)
BULLET = S("bullet", leftIndent=12, bulletIndent=0,
           spaceAfter=1.5*mm)
SUB = S("sub", leftIndent=22, bulletIndent=10, fontSize=8.5,
        leading=11.5, spaceAfter=1*mm)
SMALL = S("small", fontSize=8, leading=10.5, textColor=C_MID)
SENDER = S("sender", fontSize=8.5, leading=11.5,
           alignment=TA_RIGHT, textColor=C_MID)
RECIP = S("recip", fontSize=9, leading=12.5,
          alignment=TA_LEFT, textColor=C_DARK)
DATE_R = S("dater", fontSize=9, leading=12,
           alignment=TA_RIGHT, textColor=C_DARK)
SUBJECT = S("subj", fontName="AUB", fontSize=13, leading=17,
            spaceBefore=3*mm, spaceAfter=5*mm, textColor=C_BLACK)
CLOSING = S("closing", spaceBefore=12*mm, spaceAfter=2*mm)
SIG = S("sig", spaceAfter=0.5*mm)
TH = S("th", fontName="AUB", fontSize=8, leading=10.5,
       textColor=C_WHITE)
TD = S("td", fontSize=8, leading=11)


def b(t):
    return f"<b>{t}</b>"


def rule(w="100%", t=0.4):
    return HRFlowable(width=w, thickness=t, color=C_RULE,
                      spaceAfter=3*mm, spaceBefore=2*mm)


def sp(h=3):
    return Spacer(1, h*mm)


def build_table(rows, cw=None):
    if not rows:
        return None
    pw = A4[0] - 50*mm
    if not cw:
        n = len(rows[0])
        cw = [pw / n] * n
    data = [[Paragraph(c, TH if r == 0 else TD) for c in row]
            for r, row in enumerate(rows)]
    t = Table(data, colWidths=cw, repeatRows=1)
    t.setStyle(TableStyle([
        ("LINEBELOW", (0, 0), (-1, 0), 0.8, C_BLACK),
        ("LINEBELOW", (0, 1), (-1, -1), 0.3, C_RULE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5*mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4*mm),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5*mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5*mm),
    ]))
    return t


def footer(canvas, doc, label=""):
    canvas.saveState()
    canvas.setStrokeColor(C_RULE)
    canvas.setLineWidth(0.3)
    canvas.line(25*mm, A4[1] - 20*mm,
                A4[0] - 25*mm, A4[1] - 20*mm)
    canvas.setFont("AU", 7)
    canvas.setFillColor(C_LIGHT)
    canvas.drawString(25*mm, 14*mm,
                      f"SchulSaniApp  ·  {label}  ·  {TODAY}")
    canvas.drawRightString(A4[0] - 25*mm, 14*mm, str(doc.page))
    canvas.restoreState()


def make_doc(path, label):
    return SimpleDocTemplate(
        path, pagesize=A4,
        leftMargin=25*mm, rightMargin=25*mm,
        topMargin=24*mm, bottomMargin=24*mm,
        title=f"SchulSaniApp — {label}",
        author="SchulSaniApp",
    )


OUT = os.path.expanduser(
    "~/Desktop/SchulSaniApp_Datenschutzunterlagen_FINAL")
os.makedirs(OUT, exist_ok=True)
pw = A4[0] - 50*mm


# ═══════════════════════════════════════════════════════════════
# 00 — LESEHINWEIS (Klammer fix, Ziffer 14, 5 Dokumente)
# ═══════════════════════════════════════════════════════════════
def build_00():
    doc = make_doc(f"{OUT}/00_LESEHINWEIS.pdf", "Lesehinweis")
    s = []
    s.append(sp(30))
    s.append(Paragraph("SchulSaniApp", CT))
    s.append(sp(3))
    s.append(Paragraph("Datenschutzrechtliche Unterlagen", CS))
    s.append(rule("40%", 0.6))
    s.append(sp(8))
    s.append(Paragraph("Dokumentenuebersicht", H1))
    s.append(Paragraph(
        "Dieses Paket enthaelt die datenschutzrechtlichen "
        "Unterlagen fuer den Einsatz der SchulSaniApp am "
        "Gymnasium Blankenese.", BODY))
    s.append(sp(4))
    rows = [
        ["Nr.", "Dokument", "Typ", "Beschreibung"],
        ["01", "Anschreiben", "Korrespondenz",
         "Einfuehrung, Uebersicht, naechste Schritte"],
        ["02", "Datenschutzkonzept", "Pruefdokument",
         "Verarbeitung, Rechtsgrundlagen, Loeschkonzept, "
         "Verschluesselung, BYOD, Art. 13, DSFA"],
        ["03", "TOMs", "Anhang",
         "Technische und organisatorische Massnahmen"],
        ["04", "AVV", "Vertrag",
         "Auftragsverarbeitungsvertrag nach Art. 28 DSGVO"],
        ["05", "Leistungsvertrag", "Vertrag",
         "Verfuegbarkeit, Support, Verguetung, "
         "Papier-Rueckfallverfahren"],
    ]
    s.append(build_table(rows, [10*mm, 28*mm, 22*mm,
                                pw - 60*mm]))
    s.append(sp(6))
    s.append(Paragraph("Vertragspartner", H2))
    s.append(Paragraph(
        f"{b('Auftraggeber (Verantwortlicher):')} "
        "Gymnasium Blankenese, "
        "Oesterleystrasse 27, 22587 Hamburg, "
        "Schulleiter Michael Koops", BODY))
    s.append(Paragraph(
        f"{b('Auftragnehmer (Auftragsverarbeiter):')} "
        "Kremena Teofilova Todorova, "
        "Blankeneser Landstrasse 64, 22587 Hamburg",
        BODY))
    s.append(sp(1))
    s.append(Paragraph(
        "Weisungsempfaenger und technischer Betreiber: "
        "Viktor Gnjatic. "
        "Kremena Teofilova Todorova bleibt "
        "Auftragnehmerin. Viktor Gnjatic handelt als "
        "vertretungsberechtigter Stellvertreter "
        "(paragraph 165 BGB).", BODY))
    s.append(sp(4))
    s.append(Paragraph(
        "Hinweis zur Vertragsuebernahme (AVV Ziffer 14)",
        H2))
    s.append(Paragraph(
        "Kremena Teofilova Todorova beabsichtigt, ein "
        "Gewerbe zum Betrieb der SchulSaniApp "
        "anzumelden. Nach Erteilung der "
        "familiengerichtlichen Genehmigung nach "
        "paragraph 112 BGB kann die Vertragsposition "
        "im Wege eines dreiseitigen Vertrages "
        "(analog paragraphs 398, 414 f. BGB) auf "
        "Viktor Gnjatic uebergehen. "
        "Details siehe AVV, Ziffer 14.", BODY))
    s.append(sp(4))
    s.append(Paragraph(
        "Nicht-versicherte Personen (z. B. Besucher) "
        "werden ausschliesslich auf Papier "
        "dokumentiert; eine Speicherung in der App "
        "erfolgt nicht.", SMALL))
    s.append(sp(4))
    s.append(Paragraph(
        f"Stand: {TODAY}. Bei Fragen: "
        "support@schulsaniapp.com, "
        "Tel. 0160 96245201", SMALL))
    doc.build(
        s,
        onFirstPage=lambda c, d: footer(c, d, "Lesehinweis"),
        onLaterPages=lambda c, d: footer(c, d, "Lesehinweis"))
    print("OK: 00_LESEHINWEIS.pdf")


# ═══════════════════════════════════════════════════════════════
# 01 — ANSCHREIBEN (Besucher raus, Anlagen 5, Vollmacht)
# ═══════════════════════════════════════════════════════════════
def build_01():
    doc = make_doc(f"{OUT}/01_Anschreiben.pdf", "Anschreiben")
    s = []
    for line in [b("SchulSaniApp"), "Viktor Gnjatic",
                 "Blankeneser Landstrasse 64", "22587 Hamburg",
                 "support@schulsaniapp.com",
                 "0160 96245201"]:
        s.append(Paragraph(line, SENDER))
    s.append(sp(10))
    for line in ["Gymnasium Blankenese",
                 "z. Hd. Herrn Michael Koops, Schulleiter",
                 "Oesterleystrasse 27", "22587 Hamburg"]:
        s.append(Paragraph(line, RECIP))
    s.append(sp(6))
    s.append(Paragraph(f"Hamburg, den {TODAY}", DATE_R))
    s.append(sp(10))
    s.append(Paragraph(
        b("SchulSaniApp — Einsatz an Ihrer Schule"),
        SUBJECT))
    s.append(rule())
    s.append(Paragraph("Sehr geehrter Herr Koops,", BODY_L))
    s.append(sp(3))
    s.append(Paragraph(
        "wir freuen uns, der Schulsanitaetsgruppe des "
        f"Gymnasiums Blankenese mit der "
        f"{b('SchulSaniApp')} eine Software zur "
        "Verfuegung zu stellen.", BODY))
    s.append(sp(2))
    s.append(Paragraph(
        "Damit die App datenschutzkonform eingesetzt "
        "werden kann, uebersenden wir:", BODY))
    s.append(sp(2))
    for idx, txt in enumerate([
        (f"{b('Auftragsverarbeitungsvertrag (AVV)')} "
         "nach Art. 28 DSGVO"),
        (f"{b('Datenschutzkonzept mit TOMs')} "
         "als Pruefungsgrundlage"),
        (f"{b('Leistungsvertrag')} "
         "mit Verfuegbarkeitsregelung und "
         "Papier-Rueckfallverfahren"),
    ], 1):
        s.append(Paragraph(f"{idx}.  {txt}", BODY))
    s.append(sp(4))
    s.append(Paragraph(
        b("Datenschutzrechtliche Eckpunkte:"), BOLD))
    for label, text in [
        ("Verarbeitete Daten:",
         "Stammdaten sowie Einsatz- und "
         "Gesundheitsdaten (Art. 9 DSGVO)."),
        ("Rechtsgrundlage:",
         "Art. 6 Abs. 1 lit. e DSGVO i. V. m. "
         "paragraph 98 HmbSG; "
         "Art. 9 Abs. 2 lit. b DSGVO i. V. m. "
         "SGB VII und paragraph 24 Abs. 6 DGUV V1 "
         "(Dokumentationspflicht aus dem Recht der "
         "sozialen Sicherheit); "
         "Art. 9 Abs. 2 lit. c DSGVO "
         "(akute Hilfeleistung im Notfall)."),
        ("Nicht-versicherte Personen:",
         "Werden ausschliesslich auf Papier "
         "dokumentiert, keine Speicherung in der App."),
        ("Serverstandort:",
         "EU (Rechenzentrum Wien; Umzug innerhalb "
         "der EU zulaessig)."),
        ("Push:",
         "Apple APNs (SCC) und Google FCM (DPF); "
         "kein Gesundheitsdaten-Payload."),
        ("E-Mail:",
         "Eigener SMTP-Server in der EU, "
         "kein externer Dienst."),
    ]:
        s.append(Paragraph(f"{b(label)} {text}", BULLET))
    s.append(sp(3))
    s.append(Paragraph(
        b("Loeschkonzept (feste, automatisierte "
          "Fristen):"), BOLD))
    fristen = [
        ("Eingereichte Einsatzprotokolle:",
         "5 Jahre", "paragraph 24 Abs. 6 DGUV V1"),
        ("Protokollentwuerfe:",
         "30 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Abwesenheitsantraege:",
         "Schuljahresende + 1 J.",
         "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Dienstplaene:",
         "1 Jahr", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Bereitschaftsstatus:",
         "30 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Neuigkeiten:",
         "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Push-Metadaten:",
         "30 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Zugriffsprotokolle:",
         "12 Monate", "Art. 5 Abs. 2 DSGVO"),
        ("Konsolenprotokolle:",
         "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Sitzungen:",
         "Widerruf / 30 Tage",
         "Art. 6 Abs. 1 lit. e DSGVO"),
        ("E-Mail-Metadaten:",
         "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
        ("Kontodaten:",
         "Loeschung / 2 J.",
         "Art. 17 Abs. 1 lit. a DSGVO"),
        ("Backups:",
         "90 Tage", "Art. 6 Abs. 1 lit. e DSGVO"),
    ]
    for label, frist, zusatz in fristen:
        s.append(Paragraph(
            f"\u2022  {b(label)} {b(frist)}  ({zusatz})",
            SUB))
    s.append(sp(2))
    s.append(Paragraph(
        f"{b('Verschluesselung:')} Serverseitige "
        "Verschluesselung ruhender Daten mit "
        "mandantenbezogenen Schluesseln (AES-256-GCM). "
        f"{b('Verguetung:')} Vorerst unentgeltlich "
        "(mindestens 12 Monate).", BODY))
    s.append(sp(6))
    s.append(Paragraph(b("Naechste Schritte:"), BOLD))
    for idx, step in enumerate([
        "AVV durch den schulischen "
        "Datenschutzbeauftragten pruefen lassen.",
        "Falls die Schule ein eigenes "
        "Pruefverfahren (BSFB — Behoerde fuer "
        "Schule, Familie und Berufsbildung) "
        "vorsieht: bitte mitteilen, damit wir die "
        "Unterlagen anpassen.",
        "Zeichnungsbefugnis klaeren: Ist der "
        "Schulleiter allein zeichnungsbefugt, oder "
        "ist ein Freigabeverfahren der BSFB fuer "
        "Schulsoftware vorgeschaltet?",
        "Nach Freigabe: Unterzeichnung (Schule "
        "und Anbieterin), gerne im Gespraech.",
        "Einrichtung der Nutzung und Einfuehrung "
        "der Sanitaetsgruppe.",
    ], 1):
        s.append(Paragraph(f"{idx}.  {step}", BODY))
    s.append(sp(3))
    s.append(Paragraph(
        f"Bei Fragen: {b('support@schulsaniapp.com')}, "
        f"{b('0160 96245201')}.", BODY))
    s.append(sp(10))
    s.append(Paragraph("Mit freundlichen Gruessen",
                       CLOSING))
    s.append(sp(14))
    s.append(Paragraph("Viktor Gnjatic", SIG))
    s.append(Paragraph("fuer die SchulSaniApp", SMALL))
    s.append(Paragraph(
        "(Weisungsempfaenger / technischer Betreiber, "
        "paragraph 165 BGB)", SMALL))
    s.append(Paragraph(
        "(Vertragspartnerin: Kremena Teofilova "
        "Todorova)", SMALL))
    doc.build(
        s,
        onFirstPage=lambda c, d: footer(c, d,
                                         "Anschreiben"),
        onLaterPages=lambda c, d: footer(c, d,
                                          "Anschreiben"))
    print("OK: 01_Anschreiben.pdf")


# ═══════════════════════════════════════════════════════════════
# 02 — DATENSCHUTZKONZEPT (A1/A2/A3/A6/A7/A8)
# ═══════════════════════════════════════════════════════════════
def build_02():
    doc = make_doc(f"{OUT}/02_Datenschutzkonzept.pdf",
                   "Datenschutzkonzept")
    s = []
    s.append(Paragraph("Datenschutzkonzept", H1))
    s.append(Paragraph("SchulSaniApp", CS))
    s.append(rule("30%", 0.5))
    meta = [
        ["", ""],
        ["Stand", TODAY],
        ["Anbieterin",
         "Kremena Teofilova Todorova, "
         "Blankeneser Landstr. 64, 22587 Hamburg"],
        ["Weisungsempfaenger",
         "Viktor Gnjatic, "
         "support@schulsaniapp.com, 0160 96245201"],
        ["Auftraggeber",
         "Gymnasium Blankenese, "
         "Oesterleystr. 27, 22587 Hamburg"],
    ]
    s.append(build_table(meta, [32*mm, pw - 32*mm]))
    s.append(sp(3))
    s.append(Paragraph(
        "Vertragsuebernahme (AVV Ziffer 14): Nach "
        "Erteilung der familiengerichtlichen "
        "Genehmigung nach paragraph 112 BGB und "
        "schriftlicher Zustimmung des Auftraggebers "
        "kann die Vertragsposition im Wege eines "
        "dreiseitigen Vertrages (analog "
        "paragraphs 398, 414 f. BGB) auf Viktor "
        "Gnjatic uebergehen.", SMALL))
    s.append(sp(2))
    s.append(Paragraph(
        "Dieses Konzept dient als Grundlage fuer die "
        "datenschutzrechtliche Pruefung durch den "
        "schulischen Datenschutzbeauftragten "
        "(Art. 28 DSGVO).", BODY))
    s.append(sp(4))

    # 1
    s.append(Paragraph("1.  Die Software", H1))
    s.append(Paragraph(
        "SchulSaniApp: Verwaltungs- und "
        "Einsatzsoftware fuer den "
        "Schulsanitaetsdienst.", BODY))
    for item in [
        "Dienstplan und Bereitschaftsstatus",
        "Einsatzannahme und -dokumentation "
        "(PDF-Export)",
        "Neuigkeiten und Push-Benachrichtigungen",
        "Nutzerverwaltung mit rollenbasierten "
        "Zugriffsrechten",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Expo/React-Native (auch Web-PWA), "
        "Express-Backend, PostgreSQL. "
        "Anmeldung ueber OIDC (IServ) oder "
        "loesale Konten.", SMALL))
    s.append(sp(3))

    # 2
    s.append(Paragraph("2.  Verarbeitete Daten", H1))
    rows = [
        ["Kategorie", "Beispiele"],
        ["Stammdaten",
         "Vorname, Nachname, E-Mail, Telefon, "
         "Benutzername, Rolle"],
        ["Einsatz- und Gesundheits-\ndaten "
         "(Art. 9 DSGVO)",
         "Patientenangaben, Vitalwerte, "
         "Verletzungen, Behandlungsmassnahmen, "
         "Einsatzverlauf"],
        ["Organisationsdaten",
         "Dienstplan, Bereitschaftsstatus, "
         "Beurlaubungen, Neuigkeiten"],
        ["Technische Daten",
         "Push-Tokens, Geraetekennungen, "
         "IP-Adressen, Logs"],
        ["E-Mail-Metadaten",
         "Adressen, Versand-/Empfangszeitpunkte"],
    ]
    s.append(build_table(rows, [35*mm, pw - 35*mm]))
    s.append(sp(2))
    s.append(Paragraph(
        f"{b('Betroffene:')} Schueler (Patienten und "
        "Sanitaeter), Lehrkraefte, Schulpersonal, "
        "Sorgeberechtigte der minderjaehrigen "
        "Schulsanitaeter, betreuende Lehrkraefte. "
        "Nicht-versicherte Personen (Besucher) "
        "werden ausschliesslich auf Papier "
        "dokumentiert.", BODY))
    s.append(sp(3))

    # 3 — Rechtsgrundlagen (A1: Besucher = Papier-only)
    s.append(Paragraph("3.  Rechtsgrundlagen", H1))
    s.append(Paragraph(
        f"{b('Verantwortlicher:')} "
        "Gymnasium Blankenese "
        "(paragraph 98 HmbSG).", BODY))
    s.append(Paragraph(b("Art. 6 DSGVO:"), BOLD))
    s.append(Paragraph(
        "Art. 6 Abs. 1 lit. e DSGVO: Verarbeitung zur "
        "Erfuellung einer Aufgabe oeffentlichen "
        "Interesses. Ergaenzend: paragraph 98 HmbSG "
        "i. V. m. Hamburger Schul-DSVO.", BODY))
    s.append(Paragraph(b("Art. 9 DSGVO:"), BOLD))
    s.append(Paragraph(
        "Art. 9 Abs. 2 lit. b DSGVO: Verarbeitung "
        "ist noetig fuer die Verpflichtungen aus dem "
        "Recht der sozialen Sicherheit. "
        "Schuelerinnen und Schueler sind nach "
        "paragraph 2 Abs. 1 Nr. 8 lit. b SGB VII "
        "gesetzlich unfallversichert. Die "
        "Dokumentationspflicht folgt aus dem Recht "
        "der sozialen Sicherheit; die "
        "Vertraulichkeitsanordnung des "
        "paragraph 24 Abs. 6 DGUV V1 liefert die "
        "erforderlichen Garantien fuer den Schutz "
        "der Gesundheitsdaten. "
        "Lehrkraefte sind ueber ihre jeweiligen "
        "Unfalltraeger versichert.", BODY))
    s.append(Paragraph(
        "Art. 9 Abs. 2 lit. c DSGVO: Verarbeitung "
        "noetig zum Schutz lebenswichtiger "
        "Interessen (akute Hilfeleistung im "
        "Notfall).", BODY))
    s.append(Paragraph(
        "Nicht-versicherte Personen (Besucher): "
        "Werden ausschliesslich auf Papier "
        "dokumentiert. Eine Speicherung in der App "
        "erfolgt nicht. Das Papierformular wird der "
        "Person ausgehaendigt.", BODY))
    s.append(Paragraph(
        "Hinweis: Art. 9 Abs. 2 lit. h DSGVO ist "
        "nicht einschlaegig (berufsrechtliche "
        "Schweigepflicht noetig, Art. 9 Abs. 3 "
        "DSGVO).", SMALL))
    s.append(sp(3))

    # 4
    s.append(Paragraph("4.  Zwecke", H1))
    for z in [
        "Organisation des Schulsanitaetsdienstes",
        "Annahme und Dokumentation von Einsaetzen",
        "Kommunikation innerhalb der Gruppe",
        "Information der Schulleitung",
    ]:
        s.append(Paragraph(f"\u2022  {z}", BULLET))
    s.append(sp(3))

    # 5
    s.append(Paragraph(
        "5.  Server und Infrastruktur", H1))
    s.append(Paragraph(
        f"{b('Serverstandort:')} EU, Rechenzentrum "
        "Wien (netcup GmbH, Sitz Karlsruhe/DE). "
        "Umzug innerhalb der EU zulaessig.", BODY))
    s.append(Paragraph(
        f"{b('Push (Drittland):')} "
        "Apple Inc. (APNs): SCC "
        "(Art. 46 Abs. 2 lit. c DSGVO), "
        "Transfer Impact Assessment. "
        "Google LLC (FCM): EU-US DPF zertifiziert "
        "(Active, naechste Rezertifizierung "
        "09/2026). Push-Payload: generischer Text "
        "ohne personenbezogene Daten.", BODY))
    s.append(Paragraph(
        f"{b('E-Mail:')} Eigener SMTP-Server in "
        "der EU; kein externer Dienst.", BODY))
    s.append(sp(3))

    # 6
    s.append(Paragraph(
        "6.  Technische und organisatorische "
        "Massnahmen", H1))
    s.append(Paragraph(
        "Vollstaendiger Anhang: Dokument 03.",
        SMALL))
    for label, text in [
        ("Zutrittskontrolle:",
         "EU-Rechenzentrum (netcup, zertifiziert); "
         "SSH mit Schluessel-Auth."),
        ("Zugangskontrolle:",
         "OIDC (IServ) oder lokale Konten; "
         "Argon2id; httpOnly-Cookies; "
         "MFA fuer Admins."),
        ("Zugriffskontrolle:",
         "Rollenbasiert; protokolliert "
         "(12 Monate)."),
        ("Eingabekontrolle:",
         "Aenderungshistorie bei "
         "Gesundheitsdaten."),
        ("Verschluesselung:",
         "TLS + serverseitige Verschluesselung "
         "ruhender Daten (AES-256-GCM)."),
        ("Pseudonymisierung:",
         "Wo moeglich (z. B. interne Logs); "
         "bei Einsatzprotokollen nicht "
         "anwendbar."),
        ("Verfuegbarkeit:",
         "Backups; automatisierte Loesch-Jobs; "
         "getestete Wiederherstellung (Ziel: 4h)."),
        ("Trennungsgebot:",
         "Mandantenfaehige Datenhaltung."),
    ]:
        s.append(Paragraph(
            f"{b(label)} {text}", BULLET))
    s.append(sp(3))

    # 7 — Loeschkonzept (keine Besucher-Zeile)
    s.append(Paragraph(
        "7.  Loesch- und Aufbewahrungskonzept",
        H1))
    s.append(Paragraph(
        "Automatisierte Loesch-Jobs loeschen Daten "
        "routinemaessig nach Ablauf der Fristen. "
        "Bei Beendigung des Vertragsverhaeltnisses: "
        "Herausgabe an den Auftraggeber vor "
        "Loeschung; Loeschung erst nach "
        "schriftlicher Bestaetigung der "
        "vollstaendigen Herausgabe "
        "(AVV Ziffer 10).", BODY))
    loesch = [
        ["Datenkategorie", "Frist", "Grundlage"],
        ["Eingereichte Einsatzprotokolle",
         "5 Jahre",
         "paragraph 24 Abs. 6 DGUV V1"],
        ["Protokollentwuerfe",
         "30 Tage",
         "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Abwesenheitsantraege",
         "Schulj. + 1 J.",
         "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Dienstplaene",
         "1 Jahr",
         "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Bereitschaftsstatus",
         "30 Tage",
         "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Neuigkeiten",
         "90 Tage",
         "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Push-Metadaten",
         "30 Tage",
         "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Zugriffsprotokolle",
         "12 Monate",
         "Art. 5 Abs. 2 DSGVO"],
        ["Konsolenprotokolle",
         "90 Tage",
         "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Sitzungen",
         "Widerruf / 30 T.",
         "Art. 6 Abs. 1 lit. e DSGVO"],
        ["E-Mail-Metadaten",
         "90 Tage",
         "Art. 6 Abs. 1 lit. e DSGVO"],
        ["Kontodaten",
         "Loeschung / 2 J.",
         "Art. 17 Abs. 1 lit. a DSGVO"],
        ["Backups",
         "90 Tage",
         "Art. 6 Abs. 1 lit. e DSGVO"],
    ]
    s.append(build_table(loesch,
                        [40*mm, 28*mm, pw - 68*mm]))
    s.append(Paragraph(
        "Cron-Jobs taeglich 02:00 UTC. Jeder "
        "Durchlauf protokolliert "
        "(Art. 5 Abs. 2 DSGVO).", SMALL))
    s.append(sp(3))

    # 8
    s.append(Paragraph(
        "8.  Rechte der betroffenen Personen", H1))
    s.append(Paragraph(
        "Auftraggeber: allein verantwortlich "
        "(Art. 12-22 DSGVO). "
        "Auftragnehmer: leitet Anfragen "
        "unverzueglich weiter.", BODY))
    s.append(sp(3))

    # 9
    s.append(Paragraph(
        "9.  Meldung von Datenschutzverletzungen",
        H1))
    s.append(Paragraph(
        "Meldung innerhalb von 24 Stunden an den "
        "Auftraggeber. "
        "Unterstuetzung bei Art. 33-36 DSGVO "
        "inkl. DSFA nach Art. 35.", BODY))
    s.append(sp(3))

    # 10
    s.append(Paragraph(
        "10.  Subunternehmer und Empfaenger", H1))
    sub = [
        ["Empfaenger", "Sitz", "Taetigkeit"],
        ["netcup GmbH",
         "Karlsruhe (DE)\nRZ Wien (EU)",
         "Server-/Datenbankhosting; AVV Art. 28"],
        ["Apple Inc. (APNs)",
         "USA",
         "Push iOS; SCC "
         "(Art. 46 Abs. 2 lit. c DSGVO)"],
        ["Google LLC (FCM)",
         "USA",
         "Push Android; "
         "EU-US DPF zertifiziert"],
        ["IServ (OIDC)",
         "Deutschland",
         "Authentifizierung; "
         "kein Drittlandtransfer"],
    ]
    s.append(build_table(sub,
                        [32*mm, 22*mm, pw - 54*mm]))
    s.append(Paragraph(
        "Push-Payload: generischer Text ohne "
        "personenbezogene Daten. IServ: "
        "EU-Anbieter, kein Drittlandtransfer.",
        SMALL))
    s.append(sp(3))

    # 11
    s.append(Paragraph(
        "11.  Verzeichnis von "
        "Verarbeitungstaetigkeiten", H1))
    s.append(Paragraph(
        "Gemaess Art. 30 Abs. 2 DSGVO fuehrt der "
        "Auftragnehmer ein Verzeichnis aller im "
        "Auftrag durchgefuehrten "
        "Verarbeitungstaetigkeiten.", BODY))
    s.append(sp(3))

    # 12 — Verschluesselung (A3: organisatorisch)
    s.append(Paragraph(
        "12.  Verschluesselung ruhender Daten", H1))
    s.append(Paragraph(
        "Die Gesundheitsinhalte der "
        "Einsatzprotokolle werden serverseitig mit "
        "AES-256-GCM verschluesselt, bevor sie in "
        "der PostgreSQL-Datenbank gespeichert "
        "werden. Pro Schule existiert ein "
        "mandantenbezogener Hauptschluessel.",
        BODY))
    s.append(Paragraph(
        b("Schluesselverwaltung und Governance:"),
        BOLD))
    for item in [
        "Der mandantenbezogene Schluessel wird in "
        "einem Vault auf einem von der Datenbank "
        "getrennten Server verwaltet",
        "Der Vault-Schluessel liegt als Datei mit "
        "eingeschraenkten Dateirechten auf dem "
        "Vault-Host (nur fuer den Dienst-Account "
        "lesbar). "
        "Die Verschluesselung ruhender Daten "
        "schuetzt gegen Diebstahl von "
        "Datentraegern und Abfluss von Backups, "
        "nicht gegen die Kompromittierung eines "
        "laufenden Hosts",
        "Kompensierende Massnahmen: SSH nur ueber "
        "Bastion (kein Internetzugang), "
        "eingeschaenkter ausgehender "
        "Datenverkehr, restriktive Dateirechte "
        "(chmod 600), Integritaetsueberwachung, "
        "Alarmierung bei Vault-Zugriff",
        "Namentlich benannter, eng begrenzter "
        "Kreis mit Vault-Zugriff "
        "(maximal zwei Personen)",
        "Protokollierung jedes Vault-Zugriffs "
        "mit Zeitstempel und Benutzer-ID; "
        "Auswertung durch den Auftraggeber "
        "auf Anforderung",
        "Vier-Augen-Prinzip fuer den "
        "administrativen Notfall-Zugriff "
        "(Break-Glass) auf den "
        "Vault-Schluessel: "
        "Dies ist eine organisatorische "
        "Kontrolle (verfahrensmaessig "
        "verbindlich, protokolliert, pruefbar), "
        "keine technische Unmoeglichkeit. "
        "Ein Administrator mit SSH- und "
        "Root-Zugriff kann die Datei "
        "tatsaechlich lesen. "
        "Eine Haelfte des "
        "Freischaltungsprozesses wird dem "
        "Auftraggeber uebertragen "
        "(z. B. Entsperrcode). "
        "Der automatische Dienst-Account hat "
        "den Vault-Zugriff im laufenden Betrieb "
        "fuer den PDF-Export; "
        "das Vier-Augen-Prinzip regelt "
        "ausschliesslich den manuellen Zugriff "
        "durch Menschen",
        "Auftraggeber-Seite: benannte Person "
        "(Schulleitung oder "
        "Datenschutzbeauftragter); "
        "bei Verhinderung: Vertretung durch "
        "die benannte Vertreterin oder den "
        "benannten Vertreter; "
        "Reaktionszeit innerhalb eines "
        "Werktages",
        "Unterzeichnete "
        "Verschwiegenheitsverpflichtung aller "
        "Zugriffsberechtigten, beim "
        "Auftragnehmer hinterlegt",
    ]:
        s.append(Paragraph(
            f"\u2022  {item}", BULLET))
    s.append(Paragraph(b("PDF-Export:"), BOLD))
    s.append(Paragraph(
        "Der Export erfolgt serverseitig im "
        "Arbeitsspeicher. Die entschluesselte "
        "Datei wird nur erzeugt, dem Benutzer "
        "zur Verfuegung gestellt und danach "
        "sofort verworfen. "
        "Eine persistente Speicherung auf dem "
        "Server erfolgt nicht.", BODY))
    s.append(Paragraph(b("Loeschung:"), BOLD))
    s.append(Paragraph(
        "Die Loeschung verschluesselter "
        "Einsatzprotokolle erfolgt durch satzweise "
        "Loeschung der Datensaetze in der "
        "Datenbank (5 Jahre). Der "
        "mandantenbezogene Schluessel wird nicht "
        "vernichtet, da er fuer die "
        "verschluesselten Daten anderer "
        "Datensaetze benoetigt wird.", BODY))
    s.append(Paragraph(
        "Hinweis: Da die Entschluesselung auf dem "
        "Server erfolgt, liegt keine "
        "Ende-zu-Ende-Verschluesselung im "
        "engeren Sinne vor.", SMALL))
    s.append(sp(3))

    # 13 — BYOD (A6: PDF-Export verbindlich)
    s.append(Paragraph(
        "13.  BYOD und lokale "
        "Zwischenspeicherung", H1))
    s.append(Paragraph(
        "Die App laeuft auf privaten Endgeraeten "
        "der Schuelerschaft:", BODY))
    for item in [
        "Lokale Zwischenspeicherung nur im "
        "verschluesselten App-Sandbox",
        "Automatische Sperrung nach 5 Minuten "
        "Inaktivitaet",
        "Geraete-Biometrie oder PIN fuer jeden "
        "App-Zugriff",
        "Automatische Abmeldung nach 30 Tagen "
        "Inaktivitaet",
        "Loeschung aller lokalen Daten bei "
        "Passwort-Reset (serverseitig ausgeloest)",
        "Exportierte PDFs duerfen den App-Sandbox "
        "nicht verlassen und sind nach "
        "Ueberpruefung durch den Nutzer "
        "unverzueglich zu loeschen. "
        "Dies ist in der "
        "Verpflichtungserklaerung der "
        "Schulsanitaeter als verbindliche "
        "Nutzungsregel aufzunehmen.",
        "Push-Token wird bei App-Deinstallation "
        "serverseitig geloescht",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(sp(3))

    # 14 — DSFA (A7: "erforderlich")
    s.append(Paragraph(
        "14.  Datenschutz-Folgenabschaetzung "
        "(Art. 35 DSGVO)", H1))
    s.append(Paragraph(
        "Vorschlag zur Bestaetigung durch den "
        "schulischen Datenschutzbeauftragten:",
        BODY))
    s.append(Paragraph(
        "Pruefung der WP248-Kriterien:", BODY))
    for item in [
        "Sensible Daten (Art. 9 DSGVO): Ja — "
        "Einsatzprotokolle mit Gesundheitsdaten",
        "Schutzbeduerftige Betroffene: Ja — "
        "Minderjaehrige",
        "Neuartige Technologie: Ja — "
        "mobile Gesundheitsdokumentation durch "
        "Minderjaehrige auf privaten "
        "Endgeraeten mit serverseitiger "
        "Verschluesselung",
        "Systematische Bewertung: Nein — "
        "kein Profiling",
        "Grossflaechige Verarbeitung: Nein — "
        "begrenzte Nutzerzahl (eine Schule)",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Ergebnis: Drei von fuenf Kriterien "
        "erfuellt. Zwei erfuellte Kriterien "
        "stellen bereits die Schwelle dar "
        "(WP248). "
        "Eine Datenschutz-Folgenabschaetzung "
        "ist erforderlich. "
        "Die Entscheidungshoheit des "
        "Verantwortlichen bleibt unberuehrt. "
        "Unterstuetzung durch den Auftragnehmer "
        "nach Art. 28 Abs. 3 lit. f DSGVO.",
        BODY))
    s.append(sp(3))

    # 15 — Art. 13 (keine Besucher)
    s.append(Paragraph(
        "15.  Datenschutzhinweis fuer "
        "Patientinnen und Patienten", H1))
    s.append(Paragraph(
        "Fuer versorgte Personen "
        "(Art. 13 DSGVO). Aushang im "
        "Sanitaetsraum sowie nachtraegliche "
        "Aushaendigung bei bewusstlosen "
        "Personen:", BODY))
    for item in [
        "Verantwortlicher: Gymnasium Blankenese, "
        "Oesterleystr. 27, 22587 Hamburg",
        "Datenschutzbeauftragter: [Name, "
        "Kontaktdaten — beim Verantwortlichen "
        "erfragen]",
        "Zweck: Dokumentation der "
        "Erste-Hilfe-Massnahme "
        "(Art. 9 Abs. 2 lit. b DSGVO i. V. m. "
        "SGB VII und "
        "paragraph 24 Abs. 6 DGUV V1)",
        "Rechtsgrundlage: "
        "Art. 6 Abs. 1 lit. e DSGVO i. V. m. "
        "paragraph 98 HmbSG",
        "Empfaenger: Schulsanitaeter, "
        "Schulleitung; Unterauftragsverarbeiter: "
        "netcup GmbH (Hosting)",
        "Speicherdauer: 5 Jahre "
        "(paragraph 24 Abs. 6 DGUV V1)",
        "Rechte: Auskunft (Art. 15), "
        "Berichtigung (Art. 16), "
        "Loeschung (Art. 17), "
        "Einschraenkung (Art. 18), "
        "Widerspruch (Art. 21) — "
        "bei lit.-e-Verarbeitung "
        "zwingend anzugeben",
        "Beschwerderecht: "
        "Hamburger Beauftragter fuer Datenschutz "
        "und Informationsfreiheit (HmbBfDI)",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Verfahren bei bewusstlosen Patienten: "
        "Aushang wird bei Gesundwerden "
        "nachtraeglich ausgehaendigt und "
        "Bestaetigung eingeholt.", SMALL))

    doc.build(
        s,
        onFirstPage=lambda c, d: footer(
            c, d, "Datenschutzkonzept"),
        onLaterPages=lambda c, d: footer(
            c, d, "Datenschutzkonzept"))
    print("OK: 02_Datenschutzkonzept.pdf")


# ═══════════════════════════════════════════════════════════════
# 03 — TOMs (A3/A5: organisatorisch, Papier-Rueckfall)
# ═══════════════════════════════════════════════════════════════
def build_03():
    doc = make_doc(f"{OUT}/03_TOMs_Anhang.pdf", "TOMs")
    s = []
    s.append(Paragraph(
        "Technische und organisatorische "
        "Massnahmen (TOMs)", H1))
    s.append(Paragraph(
        "SchulSaniApp  ·  Stand: " + TODAY, SMALL))
    s.append(rule("30%", 0.5))
    s.append(Paragraph(
        "Massnahmen beim Auftragnehmer fuer die "
        "Verarbeitung personenbezogener Daten "
        "im Rahmen der SchulSaniApp.", BODY))
    s.append(sp(3))
    sections = [
        ("1.  Zutrittskontrolle "
         "(Art. 32 Abs. 1 lit. a DSGVO)",
         ["EU-Rechenzentrum (netcup, zertifiziert): "
          "gegen unberechtigten physischen Zutritt "
          "gesichert",
          "Administrativer Zugriff nur ueber SSH "
          "mit Schluessel-Authentifizierung"]),
        ("2.  Zugangskontrolle "
         "(Art. 32 Abs. 1 lit. b DSGVO)",
         ["OIDC-Anmeldung ueber IServ oder "
          "loesale Konten",
          "Passwoerter als Argon2id-Hashes",
          "Serverseitige Sitzungen mit "
          "httpOnly-Cookies",
          "Rollenbasierte Zugriffsrechte",
          "Multi-Faktor-Authentifizierung (MFA) "
          "fuer administrative Zugaenge"]),
        ("3.  Zugriffskontrolle "
         "(Art. 32 Abs. 1 lit. c DSGVO)",
         ["Zugriffe auf Einsatzprotokolle "
          "protokolliert (Rechenschaftsnachweis)",
          "Rollen-Aenderungen protokolliert "
          "(12 Monate)",
          "Aenderungshistorie bei "
          "Gesundheitsdaten"]),
        ("4.  Eingabekontrolle",
         ["Protokollierung aller Aenderungen an "
          "Einsatzprotokollen",
          "Versionierung von Gesundheitsdaten"]),
        ("5.  Verschluesselung",
         ["TLS fuer gesamte Kommunikation",
          "Serverseitige Verschluesselung "
          "ruhender Daten (AES-256-GCM, "
          "mandantenbezogene Schluessel)",
          "Schluessel in Vault auf getrenntem "
          "Server verwaltet; Dateizugriff auf "
          "Dienst-Account beschraenkt",
          "Vault-Zugriff: max. 2 namentlich "
          "benannte Personen; "
          "Vier-Augen-Prinzip fuer "
          "administrativen Zugriff "
          "(organisatorische Kontrolle, "
          "nicht technische Unmoeglichkeit); "
          "Auftraggeber-Beteiligung am "
          "Break-Glass-Verfahren; "
          "bei Verhinderung: Vertretung",
          "Protokollierung aller "
          "Vault-Zugriffe",
          "Passwoerter nur als Hash"]),
        ("6.  Pseudonymisierung",
         ["Wo moeglich (z. B. interne Logs, "
          "Fehlerberichte)",
          "Bei Einsatzprotokollen nicht "
          "anwendbar (Vollstaendigkeit noetig)"]),
        ("7.  Verfuegbarkeit, Belastbarkeit und "
         "Wiederherstellung",
         ["Regelmaessige Backups mit festen "
          "Loeschfristen",
          "Automatisierte Loesch-Jobs",
          "Getestete Wiederherstellung aus "
          "Backup",
          "Ziel-Wiederherstellungszeit: "
          "4 Stunden",
          "Jeder Durchlauf protokolliert "
          "(Art. 5 Abs. 2 DSGVO)",
          "Papier-Rueckfallverfahren: Bei "
          "Ausfall waehrend eines Einsatzes "
          "wird der Einsatz auf dem "
          "Papier-Standardformular "
          "dokumentiert. Das Formular wird "
          "im Schulsanitaetsraum aufbewahrt. "
          "Die betreuende Lehrkraft sorgt "
          "fuer die Nacherfassung in der App "
          "innerhalb von 24 Stunden nach "
          "Einsatzende. Nach Nacherfassung "
          "wird das Papierformular "
          "vernichtet."]),
        ("8.  Trennungsgebot",
         ["Mandantenfaehige Datenhaltung; "
          "strenge Trennung"]),
        ("9.  Vertraulichkeit und Schulung",
         ["Alle zugriffsberechtigten Personen "
          "sind zur Vertraulichkeit verpflichtet",
          "Unterzeichnete "
          "Verschwiegenheitsverpflichtung beim "
          "Auftragnehmer hinterlegt",
          "Jaehrliche Datenschutz-Schulung",
          "Verpflichtungserklaerung bei "
          "Aufnahme der Taetigkeit"]),
        ("10.  Ueberpruefung "
         "(Art. 32 Abs. 1 lit. d DSGVO)",
         ["Jaehrliche Evaluierung der "
          "Wirksamkeit",
          "Ergebnis wird dem Auftraggeber "
          "mitgeteilt"]),
        ("11.  Subunternehmer",
         ["netcup (Karlsruhe/DE, RZ Wien/EU): "
          "Server-Hosting, AVV Art. 28",
          "Apple APNs (USA): Push iOS, SCC, "
          "Transfer Impact Assessment",
          "Google FCM (USA): Push Android, "
          "EU-US DPF",
          "IServ (Deutschland): "
          "OIDC-Authentifizierung, "
          "kein Drittlandtransfer",
          "Kein externer E-Mail-Dienst: "
          "eigener SMTP in der EU"]),
    ]
    for heading, items in sections:
        s.append(Paragraph(heading, H2))
        for item in items:
            s.append(Paragraph(
                f"\u2022  {item}", BULLET))
        s.append(sp(2))
    doc.build(
        s,
        onFirstPage=lambda c, d: footer(c, d, "TOMs"),
        onLaterPages=lambda c, d: footer(c, d, "TOMs"))
    print("OK: 03_TOMs_Anhang.pdf")


# ═══════════════════════════════════════════════════════════════
# 04 — AVV (Querverweise Ziffer 14, Vollmacht)
# ═══════════════════════════════════════════════════════════════
def build_04():
    doc = make_doc(f"{OUT}/04_AVV.pdf", "AVV")
    s = []
    s.append(Paragraph(
        "Auftragsverarbeitungsvertrag", H1))
    s.append(Paragraph(
        "nach Art. 28 Abs. 3 DSGVO", CS))
    s.append(rule("30%", 0.5))
    s.append(sp(3))
    s.append(Paragraph(
        f"{b('Auftraggeber (Verantwortlicher):')} "
        "Gymnasium Blankenese, "
        "Oesterleystr. 27, 22587 Hamburg, "
        "Schulleiter Michael Koops, "
        "Tel. +49 40 428 971-0, "
        "gymnasium-blankenese@bsfb.hamburg.de",
        BODY))
    s.append(sp(1))
    s.append(Paragraph(
        f"{b('Auftragnehmer (Auftragsverarbeiter):')} "
        "Kremena Teofilova Todorova, "
        "Blankeneser Landstr. 64, 22587 Hamburg "
        "(Weisungsempfaenger: Viktor Gnjatic, "
        "support@schulsaniapp.com, "
        "0160 96245201)", BODY))
    s.append(sp(4))

    # 1
    s.append(Paragraph(
        "1.  Gegenstand und Dauer", H2))
    s.append(Paragraph(
        f"{b('Gegenstand:')} Bereitstellung und "
        f"Betrieb der {b('SchulSaniApp')} fuer den "
        "Schulsanitaetsdienst des "
        "Gymnasiums Blankenese. "
        "Leistungsbedingungen siehe Dokument 05 "
        "(Leistungsvertrag). "
        "Nicht-versicherte Personen werden "
        "ausschliesslich auf Papier dokumentiert.",
        BODY))
    for item in [
        "Dienstplan und Bereitschaftsstatus",
        "Einsatzannahme und -dokumentation "
        "(PDF-Export)",
        "Neuigkeiten und Push-Benachrichtigungen",
        "Nutzerverwaltung mit rollenbasierten "
        "Zugriffsrechten",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(Paragraph(
        "Ausschliesslich in der EU erbracht "
        "(Rechenzentrum Wien). "
        "Verlagerung in Drittland nur mit "
        "Zustimmung (Art. 44 ff. DSGVO).",
        BODY))
    s.append(Paragraph(
        f"{b('Dauer:')} 1 Jahr ab Unterzeichnung. "
        "Verlaengerung um 1 Jahr bei fehlender "
        "Kuendigung (3 Monate Frist). "
        "Automatisches Ende mit dem "
        "Leistungsvertrag (Dokument 05).",
        BODY))
    s.append(sp(3))

    # 2
    s.append(Paragraph(
        "2.  Art und Zweck der Verarbeitung", H2))
    s.append(Paragraph(
        f"{b('Zweck:')} Betrieb des "
        "Schulsanitaetsdienstes.", BODY))
    s.append(Paragraph(
        b("Personenbezogene Daten:"), BOLD))
    for label, text in [
        ("Stammdaten:",
         "Vorname, Nachname, E-Mail, Telefon, "
         "Benutzername, Rolle"),
        ("Einsatz-/Gesundheitsdaten "
         "(Art. 9 DSGVO):",
         "Patientenangaben, Vitalwerte, "
         "Verletzungen, "
         "Behandlungsmassnahmen, "
         "Einsatzverlauf"),
        ("Organisationsdaten:",
         "Dienstplan, Bereitschaftsstatus, "
         "Beurlaubungen, Neuigkeiten"),
        ("Technische Daten:",
         "Push-Tokens, Geraetekennungen, "
         "IP-Adressen, Logs"),
        ("E-Mail-Metadaten:",
         "Adressen, "
         "Versand-/Empfangszeitpunkte"),
    ]:
        s.append(Paragraph(
            f"\u2022  {b(label)} {text}", BULLET))
    s.append(Paragraph(
        b("Kategorien betroffener Personen:"),
        BOLD))
    for item in [
        "Schulsanitaeterinnen und -sanitaeter "
        "(als Nutzer der App)",
        "Patientinnen und Patienten "
        "(Schuelerschaft, Lehrkraefte)",
        "Betreuende Lehrkraefte",
        "Schulleitung",
        "Sorgeberechtigte der "
        "minderjaehrigen Schulsanitaeter",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(sp(3))

    # 3
    s.append(Paragraph(
        "3.  Rechte und Pflichten des "
        "Auftraggebers", H2))
    s.append(Paragraph(
        "Der Auftraggeber ist allein fuer die "
        "Beurteilung der Zulaessigkeit der "
        "Verarbeitung und die Wahrung der Rechte "
        "der betroffenen Personen verantwortlich. "
        "Aenderungen des "
        "Verarbeitungsgegenstandes beduerfen "
        "seiner vorherigen Zustimmung.", BODY))
    s.append(sp(3))

    # 4
    s.append(Paragraph(
        "4.  Weisungsberechtigte", H2))
    s.append(Paragraph(
        f"{b('Auftraggeber:')} Michael Koops, "
        "+49 40 428 971-0", BODY))
    s.append(Paragraph(
        f"{b('Auftragnehmer:')} Viktor Gnjatic, "
        "0160 96245201, "
        "support@schulsaniapp.com", BODY))
    s.append(Paragraph(
        "Muendliche Weisungen: unverzueglich "
        "schriftlich bestaetigen. "
        "Aufbewahrung: Geltungsdauer + 3 "
        "Kalenderjahre.", BODY))
    s.append(sp(3))

    # 5
    s.append(Paragraph(
        "5.  Pflichten des Auftragnehmers", H2))
    for p in [
        "Verarbeitung nur nach Weisungen "
        "(Art. 28 Abs. 3 Satz 2 lit. a DSGVO)",
        "Keine Verwendung fuer eigene Zwecke; "
        "keine Kopien ohne Wissen",
        "Strikte Trennung der Daten des "
        "Auftraggebers",
        "Unterstuetzung bei Betroffenenrechten "
        "(Art. 28 Abs. 3 lit. e DSGVO)",
        "Unterstuetzung bei DSFA "
        "(Art. 35 DSGVO) nach "
        "Art. 28 Abs. 3 lit. f DSGVO",
        "Unterstuetzung bei Art. 32-36 DSGVO",
        "Hinweis bei rechtswidrigen Weisungen "
        "(Art. 28 Abs. 3 Satz 3 DSGVO)",
        "Berichtigung/Loeschung/"
        "Einschraenkung auf Weisung",
        "Auskuenfte nur nach Weisung",
        "Jaehrliches Audit mit Bericht "
        "(Art. 32 Abs. 1 lit. d DSGVO)",
        "Vertraulichkeit (auch nach "
        "Vertragsende)",
        "Verpflichtung aller "
        "zugriffsberechtigten Personen auf "
        "Vertraulichkeit "
        "(Art. 28 Abs. 3 lit. b, "
        "Art. 29 DSGVO)",
    ]:
        s.append(Paragraph(f"\u2022  {p}", BULLET))
    s.append(sp(3))

    # 6
    s.append(Paragraph(
        "6.  Kontrollrecht des Auftraggebers "
        "(Art. 28 Abs. 3 lit. h DSGVO)", H2))
    s.append(Paragraph(
        "Der Auftraggeber ist berechtigt, die "
        "Einhaltung der Vorschriften selbst "
        "oder durch von ihm beauftragte Dritte "
        "zu kontrollieren.", BODY))
    for item in [
        "Anforderung von Nachweisen zur "
        "Wirksamkeit der TOMs",
        "Vor-Ort-Kontrollen beim Auftragnehmer "
        "oder bei Unterauftragsverarbeitern",
        "Beauftragung eines unabhaengigen "
        "Dritten mit der Ueberpruefung",
        "Duldungs- und Mitwirkungspflicht des "
        "Auftragnehmers",
        "Kontrollrecht gilt auch bei "
        "Unterauftragsverarbeitern "
        "(Art. 28 Abs. 4 DSGVO)",
    ]:
        s.append(Paragraph(f"\u2022  {item}", BULLET))
    s.append(sp(3))

    # 7
    s.append(Paragraph(
        "7.  Datenschutzverletzungen", H2))
    s.append(Paragraph(
        "Meldung innerhalb von 24 Stunden an "
        "den Auftraggeber. "
        "Unterstuetzung bei Art. 33-36 DSGVO. "
        "Meldungen an Aufsichtsbehoerden nur "
        "nach Weisung.", BODY))
    s.append(sp(3))

    # 8 — Subunternehmer (A4c: Kopplung, Sonderkuendigung)
    s.append(Paragraph(
        "8.  Subunternehmer "
        "(Art. 28 Abs. 2-4 DSGVO)", H2))
    s.append(Paragraph(
        "Beauftragung von Subunternehmern "
        "bedarf der vorherigen schriftlichen "
        "Genehmigung durch den Auftraggeber. "
        "Die in der nachstehenden Tabelle "
        "gefuehrten Unterauftragsverarbeiter "
        "gelten mit Vertragsschluss als "
        "genehmigt.", BODY))
    s.append(Paragraph(
        "Der Auftragnehmer hat dafuer Sorge zu "
        "tragen, dass die identischen "
        "Datenschutzpflichten aus diesem Vertrag "
        "auch gegenueber den "
        "Unterauftragsverarbeitern durchgesetzt "
        "werden (Art. 28 Abs. 4 DSGVO). "
        "Der Auftragnehmer haftet fuer die "
        "Einhaltung durch "
        "Unterauftragsverarbeiter.", BODY))
    s.append(Paragraph(
        "Lehnt der Auftraggeber einen neuen "
        "Unterauftragsverarbeiter ab, so kann "
        "der Auftragnehmer nicht auf dessen "
        "Nutzung bestehen. "
        "Dem Auftraggeber steht ein "
        "Sonderkuendigungsrecht zu.", BODY))
    sub = [
        ["Empfaenger", "Sitz", "Taetigkeit"],
        ["netcup GmbH",
         "Karlsruhe (DE)\nRZ Wien (EU)",
         "Server-/Datenbankhosting; "
         "AVV Art. 28"],
        ["Apple Inc. (APNs)",
         "USA",
         "Push iOS; SCC "
         "(Art. 46 Abs. 2 lit. c DSGVO)"],
        ["Google LLC (FCM)",
         "USA",
         "Push Android; "
         "EU-US DPF zertifiziert"],
        ["IServ (OIDC)",
         "Deutschland",
         "Authentifizierung; "
         "kein Drittlandtransfer"],
    ]
    s.append(build_table(sub,
                        [32*mm, 22*mm, pw - 54*mm]))
    s.append(Paragraph(
        "Push-Payload: generischer Text ohne "
        "personenbezogene Daten.", SMALL))
    s.append(sp(3))

    # 9
    s.append(Paragraph(
        "9.  TOMs (Art. 32 DSGVO)", H2))
    s.append(Paragraph(
        "Die dem Auftragnehmer obliegenden "
        "technischen und organisatorischen "
        "Massnahmen sind in der Anlage "
        "(Dokument 03) sowie im "
        "Datenschutzkonzept (Dokument 02) "
        "beschrieben und werden Bestandteil "
        "dieses Vertrages.", BODY))
    s.append(sp(3))

    # 10 — Beendigung
    s.append(Paragraph(
        "10.  Beendigung "
        "(Art. 28 Abs. 3 lit. g DSGVO)", H2))
    s.append(Paragraph(
        "Nach Beendigung des "
        "Vertragsverhaeltnisses hat der "
        "Auftragnehmer samtliche Daten und "
        "Unterlagen an den Auftraggeber "
        "herauszuegeben. "
        "Folgende Alternativen stehen zur "
        "Verfuegung:", BODY))
    s.append(Paragraph(
        f"{b('Variante A (bevorzugt):')} "
        "Herausgabe eines entschluesselten, "
        "maschinenlesbaren Exports "
        "(PDF/A sowie strukturierter Export). "
        "Keine Uebermittlung des Schluessels "
        "erforderlich.", BODY))
    s.append(Paragraph(
        f"{b('Variante B:')} "
        "Herausgabe des mandantenbezogenen "
        "Schluessels zur Entschluesselung der "
        "ruhenden Daten. Der Schluessel wird "
        "verschluesselt auf einem "
        "verschluesselten Datentraeger mit "
        "persoenlicher Uebergabe uebermittelt; "
        "die Passphrase wird ueber einen "
        "zweiten Kanal mitgeteilt.", BODY))
    s.append(Paragraph(
        "Nach schriftlicher Bestaetigung des "
        "Auftraggebers ueber den "
        "vollstaendigen Erhalt erfolgt die "
        "Loeschung spaetestens 3 Monate nach "
        "Vertragsende. "
        "Loeschung mit Datumsangabe "
        "bestaetigen.", BODY))
    s.append(sp(3))

    # 11
    s.append(Paragraph(
        "11.  Verguetung", H2))
    s.append(Paragraph(
        "Vorerst unentgeltlich (mindestens "
        "12 Monate). Ueberleitung auf "
        "entgeltliche Nutzung nach "
        "schriftlicher Vereinbarung.", BODY))
    s.append(sp(3))

    # 12
    s.append(Paragraph(
        "12.  Haftung und Gerichtsstand", H2))
    s.append(Paragraph(
        "Art. 82 DSGVO regelt die Haftung "
        "gegenueber betroffenen Personen. "
        "Im Innenverhaeltnis haftet der "
        "Auftragnehmer fuer Schaeden aus "
        "Verstoessen gegen diesen Vertrag "
        "oder die DSGVO. "
        "Der Ausschluss der Haftung bei "
        "leichter Fahrlaessigkeit gilt nicht "
        "bei Verstoessen gegen "
        "Kardinalpflichten "
        "(insbesondere Gesundheits- und "
        "Lebensschutz). "
        "Koerper- und Gesundheitsschaeden "
        "sind nicht ausschliessbar. "
        "Rechtswahl: Bundesrepublik "
        "Deutschland. "
        "Gerichtsstand: Hamburg. "
        "Salvatorische Klausel: Sollten "
        "einzelne Bestimmungen unwirksam "
        "sein, bleibt die Wirksamkeit der "
        "uebrigen Bestimmungen unberuehrt.",
        BODY))
    s.append(sp(3))

    # 13
    s.append(Paragraph(
        "13.  Sonstiges", H2))
    s.append(Paragraph(
        "Aufbewahrung von Vereinbarungen und "
        "Pruefungsunterlagen: "
        "Geltungsdauer + 3 Kalenderjahre. "
        "Schriftform fuer Nebenabreden.", BODY))
    s.append(sp(3))

    # 14 — Vertragsuebernahme (Ziffer 14, nicht 15!)
    s.append(Paragraph(
        "14.  Vertragsuebernahme "
        "(Viktor Gnjatic)", H2))
    s.append(Paragraph(
        "Weisungsempfaenger Viktor Gnjatic ist "
        "minderjaehrig. Er beabsichtigt, "
        "nachfolgende Voraussetzungen zu "
        "erfuellen und die Vertragsposition des "
        "Auftragnehmers zu uebernehmen:", BODY))
    s.append(Paragraph(
        f"{b('Voraussetzungen:')} "
        "(a) Ermachtigung der gesetzlichen "
        "Vertreter (paragraph 112 Abs. 1 BGB), "
        "(b) familiengerichtliche Genehmigung "
        "des Erwerbsgeschaefts "
        "(paragraph 112 Abs. 2 BGB), "
        "(c) tatsaechliche Gruendung und "
        "Anmeldung des Gewerbes, "
        "(d) schriftliche Zustimmung des "
        "Auftraggebers "
        "(Art. 28 Abs. 1 DSGVO).", BODY))
    s.append(Paragraph(
        f"{b('Durchfuehrung:')} "
        "Dreiseitiger Vertrag zwischen "
        "Auftraggeber (Gymnasium Blankenese), "
        "bisherigem Auftragnehmer "
        "(Kremena Teofilova Todorova) und "
        "neuem Auftragnehmer (Viktor Gnjatic). "
        "Vertragsuebernahme im Wege des "
        "dreiseitigen Vertrages (analog "
        "paragraphs 398, 414 f. BGB). "
        "Die ausscheidende Auftragnehmerin "
        "ist Partei der Vereinbarung und "
        "uebertraegt ihre Vertragsposition "
        "ausdruecklich. "
        "Wirksam mit Unterzeichnung aller "
        "drei Parteien. "
        "Bis zur Uebernahme bleibt Kremena "
        "Teofilova Todorova Auftragnehmerin.",
        BODY))
    s.append(Paragraph(
        f"{b('Haftung:')} Viktor Gnjatic haftet "
        "persoenlich ab Aufnahme der "
        "Gewerbetaetigkeit. "
        "paragraph 1629a BGB begrenzt die "
        "Haftung Minderjaehriger auf den "
        "Bestand des bei Eintritt der "
        "Volljaehrigkeit vorhandenen "
        "Vermoegens. "
        "Haftpflichtversicherung wird "
        "empfohlen.", BODY))
    s.append(sp(8))

    # Unterschriften
    sig_block = []
    sig_block.append(Paragraph(
        "Unterschriften", H2))
    sig_block.append(sp(4))
    sig_block.append(Paragraph(
        "Hamburg, den ____________________",
        BODY))
    sig_block.append(sp(6))
    sig_block.append(Paragraph(
        f"{b('Auftraggeber (Gymnasium Blankenese):')}", BODY))
    sig_block.append(Paragraph(
        "______________________________________",
        BODY))
    sig_block.append(Paragraph(
        "Michael Koops, Schulleiter", SMALL))
    sig_block.append(sp(10))
    sig_block.append(Paragraph(
        "Hamburg, den ____________________",
        BODY))
    sig_block.append(sp(6))
    sig_block.append(Paragraph(
        f"{b('Auftragnehmer:')}", BODY))
    sig_block.append(Paragraph(
        "______________________________________",
        BODY))
    sig_block.append(Paragraph(
        "Kremena Teofilova Todorova", SMALL))
    sig_block.append(Paragraph(
        "(vertreten durch Viktor Gnjatic, "
        "technischer Betreiber, "
        "paragraph 165 BGB)", SMALL))
    s.append(KeepTogether(sig_block))

    doc.build(
        s,
        onFirstPage=lambda c, d: footer(c, d, "AVV"),
        onLaterPages=lambda c, d: footer(c, d, "AVV"))
    print("OK: 04_AVV.pdf")


# ═══════════════════════════════════════════════════════════════
# 05 — LEISTUNGSVERTRAG (A4: Support, Haftung, Kopplung)
# ═══════════════════════════════════════════════════════════════
def build_05():
    doc = make_doc(f"{OUT}/05_Leistungsvertrag.pdf",
                   "Leistungsvertrag")
    s = []
    s.append(Paragraph(
        "Leistungs- und Nutzungsvertrag", H1))
    s.append(Paragraph("SchulSaniApp", CS))
    s.append(rule("30%", 0.5))
    s.append(sp(3))
    s.append(Paragraph(
        f"{b('Vertragsparteien:')} "
        "Dieser Vertrag wird geschlossen zwischen",
        BODY))
    s.append(Paragraph(
        f"{b('Nutzende Partei:')} "
        "Gymnasium Blankenese, "
        "Oesterleystrasse 27, 22587 Hamburg, "
        "vertreten durch den Schulleiter "
        "Michael Koops", BODY))
    s.append(Paragraph(
        f"{b('Anbietende Partei:')} "
        "Kremena Teofilova Todorova, "
        "Blankeneser Landstrasse 64, "
        "22587 Hamburg, "
        "vertreten durch den technischen "
        "Betreiber Viktor Gnjatic "
        "(paragraph 165 BGB)", BODY))
    s.append(sp(4))

    # 1
    s.append(Paragraph("1.  Gegenstand", H2))
    s.append(Paragraph(
        "Die anbietende Partei stellt der "
        "nutzenden Partei die SchulSaniApp "
        "zur Verfuegung. "
        "Art und Umfang der Datenverarbeitung "
        "regelt der gesonderte "
        "Auftragsverarbeitungsvertrag "
        "(Dokument 04).", BODY))
    s.append(sp(3))

    # 2
    s.append(Paragraph("2.  Verfuegbarkeit", H2))
    s.append(Paragraph(
        f"{b('Zielverfuegbarkeit:')} "
        "99 Prozent pro Kalendermonat, "
        "gerechnet ueber die auf den "
        "Nutzer ausgelieferte Anwendung "
        "(Web und API). "
        "Geplante Wartungsfenster werden "
        "mindestens 48 Stunden im Voraus "
        "angekuendigt.", BODY))
    s.append(Paragraph(
        f"{b('Wiederherstellungszeit (RTO):')} "
        "4 Stunden bei Ausfall der "
        "Hauptkomponente.", BODY))
    s.append(sp(3))

    # 3
    s.append(Paragraph("3.  Support", H2))
    s.append(Paragraph(
        "Fehlermeldungen und Anfragen werden "
        "an support@schulsaniapp.com oder "
        "telefonisch unter 0160 96245201 "
        "entgegengenommen. "
        f"{b('Erreichbarkeit:')} Schultage "
        "08:00 bis 18:00 Uhr.", BODY))
    rows = [
        ["Schweregrad", "Reaktionszeit",
         "Loesungsziel"],
        ["Kritisch\n(App nicht nutzbar)",
         "4 Stunden\n(Werktags 08-18)",
         "Naechster Werktag"],
        ["Hoch\n(Einzelne Funktion betroffen)",
         "1 Werktag", "5 Werktage"],
        ["Normal\n(Begrenzte Auswirkung)",
         "3 Werktage", "10 Werktage"],
        ["Niedrig\n(Kosmetisches Thema)",
         "5 Werktage", "n. a."],
    ]
    s.append(build_table(rows,
                        [35*mm, 30*mm, pw - 65*mm]))
    s.append(sp(3))

    # 4 — Papier-Rueckfall (wortgleich mit TOMs)
    s.append(Paragraph(
        "4.  Papier-Rueckfallverfahren", H2))
    s.append(Paragraph(
        "Bei Ausfall der Anwendung waehrend "
        "eines Einsatzes gilt:", BODY))
    for idx, step in enumerate([
        "Der Einsatz wird auf dem "
        "Papier-Standardformular "
        "dokumentiert.",
        "Das Papierformular wird im "
        "Schul-Sanitaetsraum aufbewahrt.",
        "Die betreuende Lehrkraft sorgt "
        "fuer die Nacherfassung in der App "
        "innerhalb von 24 Stunden nach "
        "Einsatzende.",
        "Nach Nacherfassung wird das "
        "Papierformular vernichtet.",
    ], 1):
        s.append(Paragraph(f"{idx}.  {step}", BODY))
    s.append(Paragraph(
        "Die anbietende Partei stellt das "
        "Papierformular als druckbare "
        "PDF-Vorlage zur Verfuegung.", BODY))
    s.append(sp(3))

    # 5 — Verguetung + Kopplungsklausel
    s.append(Paragraph(
        "5.  Verguetung und Laufzeit", H2))
    s.append(Paragraph(
        "Der Vertrag ist vorerst unentgeltlich. "
        "Die Anbietende Partei kann nach "
        "Ablauf von mindestens 12 Monaten "
        "eine Ueberleitung auf eine "
        "entgeltliche Nutzung vorschlagen. "
        "Eine solche Aenderung bedarf der "
        "schriftlichen Vereinbarung beider "
        "Parteien.", BODY))
    s.append(Paragraph(
        f"{b('Laufzeit:')} "
        "12 Monate ab Unterzeichnung. "
        "Verlaengerung um jeweils 12 Monate "
        "bei fehlender Kuendigung "
        "(Kuendigungsfrist: 3 Monate "
        "zum Ende der Laufzeit).", BODY))
    s.append(Paragraph(
        f"{b('Kopplung:')} Dieser Vertrag "
        "endet automatisch mit Beendigung des "
        "Auftragsverarbeitungsvertrages "
        "(Dokument 04) und ueberdauert ihn "
        "nicht.", BODY))
    s.append(sp(3))

    # 6
    s.append(Paragraph("6.  Aenderungen", H2))
    s.append(Paragraph(
        "Funktionserweiterungen werden der "
        "nutzenden Partei rechtzeitig "
        "mitgeteilt. "
        "Funktionsausweitungen, die "
        "personenbezogene Daten betreffen, "
        "beduerfen der Zustimmung der "
        "nutzenden Partei "
        "(vgl. AVV Ziffer 3).", BODY))
    s.append(sp(3))

    # 7 — Haftung (A4b: angleichen mit AVV)
    s.append(Paragraph(
        "7.  Haftung und Gerichtsstand", H2))
    s.append(Paragraph(
        "Rechtswahl: Bundesrepublik "
        "Deutschland. "
        "Gerichtsstand: Hamburg. "
        "Art. 82 DSGVO regelt die Haftung "
        "gegenueber betroffenen Personen. "
        "Im Innenverhaeltnis haftet die "
        "Anbietende Partei fuer Schaeden "
        "aus Verstoessen gegen diesen "
        "Vertrag. "
        "Der Ausschluss der Haftung bei "
        "leichter Fahrlaessigkeit gilt nicht "
        "bei Verstoessen gegen "
        "Kardinalpflichten "
        "(insbesondere Gesundheits- und "
        "Lebensschutz). "
        "Koerper- und Gesundheitsschaeden "
        "sind nicht ausschliessbar.", BODY))
    s.append(sp(3))

    # 8
    s.append(Paragraph(
        "8.  Salvatorische Klausel", H2))
    s.append(Paragraph(
        "Sollten einzelne Bestimmungen "
        "dieses Vertrages unwirksam sein, "
        "bleibt die Wirksamkeit der "
        "uebrigen Bestimmungen unberuehrt. "
        "Anstelle der unwirksamen "
        "Bestimmung tritt eine wirksame "
        "Regelung, die dem wirtschaftlichen "
        "Zweck am naechsten kommt.", BODY))
    s.append(sp(8))

    # Unterschriften
    sig_block = []
    sig_block.append(Paragraph(
        "Unterschriften", H2))
    sig_block.append(sp(4))
    sig_block.append(Paragraph(
        "Hamburg, den ____________________",
        BODY))
    sig_block.append(sp(6))
    sig_block.append(Paragraph(
        f"{b('Nutzende Partei (Gymnasium Blankenese):')}", BODY))
    sig_block.append(Paragraph(
        "______________________________________",
        BODY))
    sig_block.append(Paragraph(
        "Michael Koops, Schulleiter", SMALL))
    sig_block.append(sp(10))
    sig_block.append(Paragraph(
        "Hamburg, den ____________________",
        BODY))
    sig_block.append(sp(6))
    sig_block.append(Paragraph(
        f"{b('Anbietende Partei:')}", BODY))
    sig_block.append(Paragraph(
        "______________________________________",
        BODY))
    sig_block.append(Paragraph(
        "Kremena Teofilova Todorova", SMALL))
    sig_block.append(Paragraph(
        "(vertreten durch Viktor Gnjatic, "
        "technischer Betreiber, "
        "paragraph 165 BGB)", SMALL))
    s.append(KeepTogether(sig_block))

    doc.build(
        s,
        onFirstPage=lambda c, d: footer(
            c, d, "Leistungsvertrag"),
        onLaterPages=lambda c, d: footer(
            c, d, "Leistungsvertrag"))
    print("OK: 05_Leistungsvertrag.pdf")


# ═══════════════════════════════════════════════════════════════
if __name__ == "__main__":
    print(f"Output: {OUT}")
    build_00()
    build_01()
    build_02()
    build_03()
    build_04()
    build_05()
    print("\nFertig. Alle 6 PDFs in", OUT)
