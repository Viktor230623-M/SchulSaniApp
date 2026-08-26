#!/usr/bin/env python3
"""Erzeugt das Anschreiben als gut formatiertes PDF-Geschaeftsbrief."""
import sys
from datetime import date
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.enums import TA_LEFT, TA_RIGHT, TA_JUSTIFY
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ARIAL = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
pdfmetrics.registerFont(TTFont("AU", ARIAL))
pdfmetrics.registerFont(TTFont("AUB", ARIAL))

st_sender   = ParagraphStyle("sender",   fontName="AU",  fontSize=9,   leading=12, alignment=TA_RIGHT)
st_recip    = ParagraphStyle("recip",    fontName="AU",  fontSize=9.5, leading=13, alignment=TA_LEFT)
st_date     = ParagraphStyle("date",     fontName="AU",  fontSize=9.5, leading=12, alignment=TA_RIGHT)
st_subject  = ParagraphStyle("subject",  fontName="AUB", fontSize=11,  leading=14, alignment=TA_LEFT, spaceBefore=4, spaceAfter=6)
st_body     = ParagraphStyle("body",     fontName="AU",  fontSize=9.5, leading=13.5, alignment=TA_JUSTIFY, spaceAfter=4)
st_body_l   = ParagraphStyle("body_l",   fontName="AU",  fontSize=9.5, leading=13.5, alignment=TA_LEFT, spaceAfter=4)
st_bold     = ParagraphStyle("bold",     fontName="AUB", fontSize=9.5, leading=13.5, alignment=TA_LEFT, spaceAfter=2)
st_bullet   = ParagraphStyle("bullet",   fontName="AU",  fontSize=9.5, leading=13.5, alignment=TA_LEFT, leftIndent=12, bulletIndent=0, spaceAfter=2)
st_sub      = ParagraphStyle("sub",      fontName="AU",  fontSize=9,   leading=12.5, alignment=TA_LEFT, leftIndent=20, bulletIndent=8, spaceAfter=1.5)
st_greeting = ParagraphStyle("greet",    fontName="AU",  fontSize=9.5, leading=13.5, alignment=TA_LEFT, spaceAfter=6)
st_closing  = ParagraphStyle("closing",  fontName="AU",  fontSize=9.5, leading=13.5, alignment=TA_LEFT, spaceBefore=16, spaceAfter=2)
st_sig      = ParagraphStyle("sig",      fontName="AU",  fontSize=9.5, leading=13.5, alignment=TA_LEFT)
st_small    = ParagraphStyle("small",    fontName="AU",  fontSize=8.5, leading=11.5, alignment=TA_LEFT, spaceAfter=1.5)


def b(text):
    return f"<b>{text}</b>"

def inline(text):
    import re
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    return text

def build():
    W = A4[0] - 40*mm
    today = date.today().strftime("%d.%m.%Y")

    story = []

    # Absender oben rechts
    sender = [
        Paragraph(b("SchulSaniApp"), st_sender),
        Paragraph("Viktor Gnjatić", st_sender),
        Paragraph("Blankeneser Landstraße 64", st_sender),
        Paragraph("22587 Hamburg", st_sender),
        Paragraph("support@schulsaniapp.com", st_sender),
        Paragraph("0160 96245201", st_sender),
    ]
    story.extend(sender)
    story.append(Spacer(1, 10))

    # Empfänger links
    recip = [
        Paragraph("Gymnasium Blankenese", st_recip),
        Paragraph("z. Hd. Herrn Michael Koops, Schulleiter", st_recip),
        Paragraph("Oesterleystraße 27", st_recip),
        Paragraph("22587 Hamburg", st_recip),
    ]
    story.extend(recip)
    story.append(Spacer(1, 6))

    # Datum rechts
    story.append(Paragraph(f"Hamburg, den {today}", st_date))
    story.append(Spacer(1, 14))

    # Betreff
    story.append(Paragraph(b("SchulSaniApp – Einsatz an Ihrer Schule / datenschutzrechtliche Freigabe"), st_subject))
    story.append(HRFlowable(width="100%", thickness=0.5, color="#999999", spaceAfter=8))

    # Anrede
    story.append(Paragraph("Sehr geehrter Herr Koops,", st_body_l))
    story.append(Spacer(1, 4))

    # Einleitung
    story.append(Paragraph(
        "wir freuen uns, der Schulsanitätsgruppe des Gymnasiums Blankenese mit der "
        f"{b('SchulSaniApp')} eine Software zur Verfügung zu stellen, die den laufenden Betrieb "
        "eines Schulsanitätsdienstes abbildet:", st_body))
    story.append(Spacer(1, 2))

    # Aufzählung Funktionen
    for item in [
        "Dienstplan und Bereitschaftsstatus der Sanitäterinnen und Sanitäter",
        "Einsatzannahme und Einsatzdokumentation (Einsatzprotokolle mit PDF-Export)",
        "Neuigkeiten aus der Leitung und Benachrichtigungen (Push)",
        "Nutzerverwaltung mit rollenbasierten Zugriffsrechten",
    ]:
        story.append(Paragraph(f"• {item}", st_bullet))

    story.append(Spacer(1, 4))

    # Unterlagen
    story.append(Paragraph(
        "Damit die App datenschutzkonform eingesetzt werden kann, übersenden wir Ihnen die "
        "folgenden Unterlagen:", st_body))
    story.append(Spacer(1, 2))

    story.append(Paragraph(
        f"1. {b('Auftragsverarbeitungsvertrag (AVV)')} nach Art. 28 DS-GVO auf Grundlage des "
        "offiziellen Musters der Freien und Hansestadt Hamburg (Anlage 2 des "
        'Dienstleistungsvertrags, \u201eMuster des FHH-Auftragsverarbeitungsvertrags\u201c). '
        'Auftraggeber ist die Schule, Auftragnehmer die Anbieterin der App.', st_body))
    story.append(Spacer(1, 2))
    story.append(Paragraph(
        f"2. {b('Datenschutzkonzept mit technischen und organisatorischen Maßnahmen (TOMs)')} "
        "– als Grundlage für die Prüfung durch den schulischen Datenschutzbeauftragten.", st_body))
    story.append(Spacer(1, 6))

    # Datenschutzpunkte
    story.append(Paragraph(b("Kurz zu den wichtigsten datenschutzrechtlichen Punkten:"), st_bold))
    story.append(Spacer(1, 2))

    # Verarbeitete Daten
    story.append(Paragraph(f"{b('Verarbeitete Daten:')} Stammdaten der Nutzer sowie Einsatz- und Gesundheitsdaten "
        "(Patientenangaben, Vitalwerte, Behandlungsmaßnahmen) – Letztere als besondere "
        "Kategorien nach Art. 9 DSGVO. Zugriff darauf ist rollenbasiert eingeschränkt und "
        "wird protokolliert.", st_body))
    story.append(Spacer(1, 2))

    # Serverstandort
    story.append(Paragraph(f"{b('Serverstandort:')} Die Daten werden auf einem Server in der EU gehostet "
        "(derzeit Österreich; ein Umzug innerhalb der EU ist zulässig).", st_body))
    story.append(Spacer(1, 2))

    # Push
    story.append(Paragraph(f"{b('Push-Benachrichtigungen:')} Für die Zustellung auf Mobilgeräte werden die "
        "Dienste von Apple (APNs) und Google (FCM) genutzt. Beide sind nach dem EU-US "
        "Data Privacy Framework zertifiziert; übermittelt werden ausschließlich "
        "technische Bezeichner (Push-Tokens, Gerätekennungen, IP-Adressen), keine "
        "inhaltlichen oder gesundheitsbezogenen Daten.", st_body))
    story.append(Spacer(1, 2))

    # E-Mail
    story.append(Paragraph(f"{b('E-Mail-Versand:')} Erfolgt über einen eigenen SMTP-Server in der EU – ein "
        "externer E-Mail-Dienst (z. B. Resend) wird nicht eingesetzt.", st_body))
    story.append(Spacer(1, 2))

    # Löschkonzept
    story.append(Paragraph(f"{b('Löschkonzept:')} Feste, automatisierte Löschfristen nach festgelegten "
        "Aufbewahrungsfristen (Art. 5 Abs. 1 lit. e DSGVO):", st_body))
    story.append(Spacer(1, 1))

    loeschfristen = [
        ("Eingereichte Einsatzprotokolle:", "10 Jahre", "(§ 147 AO, § 257 HGB)"),
        ("Protokollentwürfe:", "30 Tage", "nach letzter Änderung"),
        ("Abwesenheitsanträge:", "Schuljahresende + 1 Jahr", "(max. 2 Jahre)"),
        ("Dienstpläne:", "1 Jahr", "nach Ende der planenden Periode"),
        ("Bereitschaftsstatus:", "30 Tage", ""),
        ("Neuigkeiten / Anouncements:", "90 Tage", ""),
        ("Push-Benachrichtigungen:", "30 Tage", "(Metadaten)"),
        ("Zugriffsprotokolle:", "12 Monate", "(API-Logs, Audit-Trails)"),
        ("Konsolenprotokolle:", "12 Monate", "(Server-Logs)"),
        ("Sitzungen:", "Nach Widerruf oder 30 Tagen Inaktivität", ""),
        ("E2E-verschlüsselte Patientendaten:", "10 Jahre", "; danach Zerstörung des Schlüssels"),
        ("Backups:", "90 Tage", "; danach Überschreiben"),
    ]
    for label, frist, zusatz in loeschfristen:
        txt = f"• {b(label)} {b(frist)}"
        if zusatz:
            txt += f" {zusatz}"
        story.append(Paragraph(txt, st_sub))

    story.append(Spacer(1, 2))
    story.append(Paragraph(
        "Die Löschung erfolgt automatisiert über Cron-Jobs (täglich um 02:00 UTC); "
        "jeder Löschdurchlauf wird mit Zeitstempel und Anzahl gelöschter Datensätze "
        "protokolliert (Art. 5 Abs. 2 DSGVO – Rechenschaftsnachweis).", st_small))
    story.append(Spacer(1, 2))

    # Vergütung
    story.append(Paragraph(f"{b('Vergütung:')} Der Einsatz der App ist vorerst unentgeltlich; die Laufzeit "
        "beträgt ein Jahr ab Unterzeichnung mit Verlängerungsoption.", st_body))
    story.append(Spacer(1, 8))

    # Nächste Schritte
    story.append(Paragraph(b("Nächste Schritte:"), st_bold))
    story.append(Spacer(1, 2))

    next_steps = [
        "Bitte lassen Sie den beigefügten Auftragsverarbeitungsvertrag durch den "
        "schulischen Datenschutzbeauftragten prüfen.",
        "Nach Freigabe wird der Vertrag von Ihnen (für die Schule) und der Anbieterin "
        "unterzeichnet – gerne im Rahmen eines kurzen Gesprächs, in dem wir die App auch "
        "direkt vorstellen können.",
        "Anschließend richten wir die Nutzung für Ihre Schule ein und führen die "
        "Sanitätsgruppe in die Bedienung ein.",
    ]
    for i, step in enumerate(next_steps, 1):
        story.append(Paragraph(f"{i}. {step}", st_body))
        story.append(Spacer(1, 2))

    story.append(Spacer(1, 4))

    # Hinweis BSFB
    story.append(Paragraph(
        "Falls Ihre Schule ein eigenes Formular oder ein behördliches Prüfverfahren "
        "(BSFB) für digitale Anwendungen vorsieht, teilen Sie uns das bitte mit – wir "
        "passen die Unterlagen entsprechend an.", st_body))
    story.append(Spacer(1, 4))

    # Kontakt
    story.append(Paragraph(
        f"Bei Fragen erreichen Sie uns unter {b('support@schulsaniapp.com')} oder "
        f"{b('0160 96245201')}.", st_body))
    story.append(Spacer(1, 10))

    # Grußformel
    story.append(Paragraph("Mit freundlichen Grüßen", st_closing))
    story.append(Spacer(1, 14))
    story.append(Paragraph("Viktor Gnjatić", st_sig))
    story.append(Paragraph("für die SchulSaniApp", st_sig))
    story.append(Paragraph("(Weisungsempfänger und technischer Betreiber)", st_small))
    story.append(Paragraph("(Vertragspartnerin: Kremena Teofilova Todorova, gesetzliche Vertreterin)", st_small))

    doc = SimpleDocTemplate(
        "Anschreiben_SchulSaniApp_Gymnasium_Blankenese.pdf",
        pagesize=A4,
        leftMargin=25*mm, rightMargin=25*mm,
        topMargin=20*mm, bottomMargin=20*mm,
        title="Anschreiben SchulSaniApp – Gymnasium Blankenese"
    )
    doc.build(story)
    print("OK")


if __name__ == "__main__":
    build()
