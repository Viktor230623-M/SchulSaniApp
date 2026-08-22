#!/usr/bin/env python3
"""Baut den ausgefuellten AVV (FHH-Muster, Anlage 2) als sauberes PDF.

Nutzt reportlab platypus (Fliesstext-Layout mit Seitenumbruch) statt
Einzelpositionen ins Original zu stempeln. Struktur und Wortlaut folgen der
offiziellen Formulierungshilfe nach Art. 28 Abs. 3 DS-GVO (Senatskanzlei
Hamburg); alle auszufuellenden Stellen sind eingesetzt.
"""
import io
from datetime import date
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.platypus import (
    BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, PageBreak,
)
from reportlab.lib import colors

OUT = "AVV_SchulSaniApp_Gymnasium_Blankenese.pdf"
ARIAL = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
pdfmetrics.registerFont(TTFont("ArialU", ARIAL))
pdfmetrics.registerFont(TTFont("ArialU-Bold", ARIAL))

PAGE_W, PAGE_H = A4

st_title = ParagraphStyle("title", fontName="ArialU-Bold", fontSize=14, leading=18,
                          alignment=TA_CENTER, spaceAfter=2)
st_sub = ParagraphStyle("sub", fontName="ArialU", fontSize=11, leading=15,
                        alignment=TA_CENTER, spaceAfter=10)
st_sec = ParagraphStyle("sec", fontName="ArialU-Bold", fontSize=11, leading=15,
                        spaceBefore=12, spaceAfter=4)
st_body = ParagraphStyle("body", fontName="ArialU", fontSize=10, leading=13.5,
                         alignment=TA_JUSTIFY, spaceAfter=5)
st_fill = ParagraphStyle("fill", parent=st_body, fontName="ArialU-Bold")
st_sig = ParagraphStyle("sig", fontName="ArialU", fontSize=10, leading=16,
                        spaceBefore=6)

def P(text, style=st_body):
    return Paragraph(text, style)

def section(text):
    return Paragraph(text, st_sec)

def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("ArialU", 8)
    canvas.setFillColor(colors.grey)
    canvas.drawString(20 * mm, 12 * mm, "SchulSaniApp – Auftragsverarbeitungsvertrag (nach FHH-Muster, Art. 28 DS-GVO)")
    canvas.restoreState()

doc = BaseDocTemplate(
    OUT, pagesize=A4,
    leftMargin=20 * mm, rightMargin=20 * mm,
    topMargin=18 * mm, bottomMargin=18 * mm,
    title="Auftragsverarbeitungsvertrag SchulSaniApp",
    author="SchulSaniApp",
)
frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="f")
doc.addPageTemplates([PageTemplate(id="p", frames=[frame], onPage=footer)])

story = []

# ---------------------------------------------------------------------------
# Kopf
# ---------------------------------------------------------------------------
story.append(P("Auftragsverarbeitungsvertrag", st_title))
story.append(P("nach Art. 28 Abs. 3 DS-GVO", st_sub))
story.append(P("<b>Auftraggeber (Verantwortlicher):</b> Gymnasium Blankenese, "
               "Oesterleystraße 27, 22587 Hamburg, vertreten durch den Schulleiter "
               "Michael Koops, Tel. +49 40 428 971-0, "
               "gymnasium-blankenese@bsb.hamburg.de", st_fill))
story.append(P("<b>Auftragnehmer (Auftragsverarbeiter):</b> Kremena Teofilova Todorova, "
               "Blankeneser Landstraße 64, 22587 Hamburg (Weisungsempfänger: Viktor "
               "Gnjatić, support@schulsaniapp.com, Tel. 0160 96245201)", st_fill))
story.append(Spacer(1, 6))

# ---------------------------------------------------------------------------
# 1. Gegenstand und Dauer
# ---------------------------------------------------------------------------
story.append(section("1. Gegenstand und Dauer der Vereinbarung"))
story.append(P("Der Auftrag umfasst Folgendes:"))
story.append(P("<b>Bereitstellung und Betrieb der Software „SchulSaniApp“ für den "
               "Schulsanitätsdienst des Gymnasiums Blankenese</b>: Dienstplan und "
               "Bereitschaftsstatus, Einsatzannahme und Einsatzdokumentation "
               "(Einsatzprotokolle mit PDF-Export), Neuigkeiten aus der Leitung und "
               "Benachrichtigungen (Push) sowie Nutzerverwaltung mit rollenbasierten "
               "Zugriffsrechten. Der Betrieb erfolgt als gehosteter Dienst (SaaS) mit "
               "Datenhaltung auf einem Server in der EU (derzeit Österreich; ein Umzug "
               "innerhalb der EU ist zulässig).", st_fill))
story.append(P("Der Auftragnehmer verarbeitet dabei personenbezogene Daten für den "
               "Auftraggeber im Sinne von Art. 4 Nr. 2 und Art. 28 DS-GVO auf Grundlage "
               "dieses Vertrages."))
story.append(P("Die vertraglich vereinbarte Dienstleistung wird ausschließlich in einem "
               "Mitgliedstaat der Europäischen Union oder in einem Vertragsstaat des "
               "Abkommens über den Europäischen Wirtschaftsraum erbracht. Jede Verlagerung "
               "der Dienstleistung oder von Teilarbeiten in ein Drittland bedarf der "
               "vorherigen Zustimmung des Auftraggebers und darf nur erfolgen, wenn die "
               "besonderen Voraussetzungen der Art. 44 ff. DS-GVO erfüllt sind."))
story.append(P("<b>Dauer des Auftrags:</b> Der Vertrag beginnt am Tag der Unterzeichnung "
               "und endet nach einem Jahr (Laufzeit bis zum Ende des Schuljahres "
               "2026/2027). Er verlängert sich jeweils um ein weiteres Jahr, sofern er "
               "nicht von einer Vertragspartei mit einer Frist von drei Monaten zum "
               "Laufzeitende gekündigt wird.", st_fill))
story.append(P("Der Auftraggeber kann den Vertrag jederzeit ohne Einhaltung einer Frist "
               "kündigen, wenn ein schwerwiegender Verstoß des Auftragnehmers gegen "
               "Datenschutzvorschriften oder die Bestimmungen dieses Vertrages vorliegt, "
               "der Auftragnehmer eine Weisung des Auftraggebers nicht ausführen kann oder "
               "will oder der Auftragnehmer Kontrollrechte des Auftraggebers vertragswidrig "
               "verweigert."))

# ---------------------------------------------------------------------------
# 2. Art und Zweck der Verarbeitung
# ---------------------------------------------------------------------------
story.append(section("2. Art und Zweck der Verarbeitung, Art der personenbezogenen Daten "
                     "sowie Kategorien betroffener Personen"))
story.append(P("<b>Zweck der Verarbeitung:</b> Betrieb des Schulsanitätsdienstes des "
               "Gymnasiums Blankenese: Organisation des Dienstbetriebs, Annahme und "
               "Dokumentation von Einsätzen, Kommunikation innerhalb der "
               "Schulsanitätsgruppe sowie Information der Schulleitung.", st_fill))
story.append(P("<b>Art der Verarbeitung:</b> Erhebung, Speicherung, Verwendung, Abruf, "
               "Übermittlung, Einschränkung und Löschung personenbezogener Daten im Rahmen "
               "des Betriebs der Software als gehosteter Dienst (SaaS), einschließlich "
               "automatisierter Verarbeitung und Benachrichtigungsversand.", st_fill))
story.append(P("<b>Art der personenbezogenen Daten:</b> Stammdaten (Vorname, Nachname, "
               "E-Mail-Adresse, Telefonnummer, Benutzername, Rolle); Einsatz- und "
               "Gesundheitsdaten als besondere Kategorien nach Art. 9 Abs. 1 DSGVO "
               "(Patientenangaben: Name, Klasse, Alter, Notfallkontakt; Vitalwerte: Puls, "
               "Sauerstoffsättigung, Atemfrequenz, Blutdruck, Bewusstseinszustand, "
               "Schmerzscore; Verletzungen, Behandlungsmaßnahmen, Einsatzverlauf und "
               "-ergebnis); Organisationsdaten (Dienstplan, Bereitschaftsstatus, "
               "Beurlaubungen, Neuigkeiten); technische Daten (Push-Tokens, "
               "Gerätekennungen, IP-Adressen, Zugriffs- und Konsolenprotokolle); "
               "E-Mail-Metadaten (E-Mail-Adressen sowie Versand- und Empfangszeitpunkte "
               "von System-E-Mails).", st_fill))
story.append(P("<b>Kategorien betroffener Personen:</b> Schülerinnen und Schüler (als "
               "Patienten sowie als Sanitäterinnen und Sanitäter), Lehrkräfte und "
               "sonstiges Schulpersonal, Besucherinnen und Besucher der Schule (als "
               "Patienten).", st_fill))

# ---------------------------------------------------------------------------
# 3. Rechte und Pflichten
# ---------------------------------------------------------------------------
story.append(section("3. Rechte und Pflichten sowie Weisungsbefugnisse des Auftraggebers"))
story.append(P("Für die Beurteilung der Zulässigkeit der Verarbeitung gemäß Art. 6 Abs. 1 "
               "DS-GVO sowie für die Wahrung der Rechte der betroffenen Personen nach den "
               "Art. 12 bis 22 DS-GVO ist allein der Auftraggeber verantwortlich. Der "
               "Auftragnehmer leitet Anfragen betroffener Personen, die erkennbar an den "
               "Auftraggeber gerichtet sind, unverzüglich an diesen weiter."))
story.append(P("Änderungen des Verarbeitungsgegenstandes und Verfahrensänderungen sind "
               "gemeinsam zwischen Auftraggeber und Auftragnehmer abzustimmen und "
               "schriftlich oder in einem dokumentierten elektronischen Format "
               "festzulegen. Der Auftraggeber erteilt alle Aufträge, Teilaufträge und "
               "Weisungen in der Regel schriftlich oder in einem dokumentierten "
               "elektronischen Format; mündliche Weisungen sind unverzüglich zu "
               "bestätigen. Der Auftraggeber ist berechtigt, sich wie unter Nr. 5 "
               "festgelegt von der Einhaltung der technischen und organisatorischen "
               "Maßnahmen zu überzeugen."))

# ---------------------------------------------------------------------------
# 4. Weisungsberechtigte
# ---------------------------------------------------------------------------
story.append(section("4. Weisungsberechtigte des Auftraggebers, Weisungsempfänger des "
                     "Auftragnehmers"))
story.append(P("<b>Weisungsberechtigte Personen des Auftraggebers:</b> Michael Koops, "
               "Schulleitung Gymnasium Blankenese, Tel. +49 40 428 971-0.", st_fill))
story.append(P("<b>Weisungsempfänger beim Auftragnehmer:</b> Viktor Gnjatić, SchulSaniApp, "
               "Tel. 0160 96245201, E-Mail support@schulsaniapp.com.", st_fill))
story.append(P("<b>Kommunikationskanäle für Weisungen:</b> E-Mail support@schulsaniapp.com; "
               "Telefon 0160 96245201; postalisch: Blankeneser Landstraße 64, 22587 "
               "Hamburg.", st_fill))
story.append(P("Bei einem Wechsel oder einer längerfristigen Verhinderung der "
               "Ansprechpartner teilen die Vertragspartner unverzüglich die Nachfolger "
               "bzw. Vertreter mit. Weisungen sind für ihre Geltungsdauer und anschließend "
               "noch für drei volle Kalenderjahre aufzubewahren."))

# ---------------------------------------------------------------------------
# 5. Pflichten des Auftragnehmers
# ---------------------------------------------------------------------------
story.append(section("5. Pflichten des Auftragnehmers"))
story.append(P("Der Auftragnehmer verarbeitet personenbezogene Daten ausschließlich im "
               "Rahmen der getroffenen Vereinbarungen und nach Weisungen des "
               "Auftraggebers, sofern er nicht durch das Recht der Union oder der "
               "Mitgliedstaaten zu einer anderen Verarbeitung verpflichtet ist. Er "
               "verwendet die Daten für keine anderen, insbesondere nicht für eigene "
               "Zwecke; Kopien oder Duplikate werden ohne Wissen des Auftraggebers nicht "
               "erstellt. Die für den Auftraggeber verarbeiteten Daten werden von "
               "sonstigen Datenbeständen strikt getrennt."))
story.append(P("Der Auftragnehmer überprüft in seinem Bereich insbesondere die "
               "Wirksamkeit der technischen und organisatorischen Maßnahmen, die "
               "Einhaltung der Zugriffsrechte und die Protokollierung von Zugriffen "
               "sowie die Einhaltung der Löschfristen. Das Ergebnis der Kontrollen wird "
               "dokumentiert.", st_fill))
story.append(P("Bei der Erfüllung der Rechte betroffener Personen nach Art. 12 bis 22 "
               "DS-GVO, bei der Erstellung der Verzeichnisse von Verarbeitungstätigkeiten "
               "sowie bei erforderlichen Datenschutz-Folgeabschätzungen wirkt der "
               "Auftragnehmer im notwendigen Umfang mit und unterstützt den Auftraggeber "
               "angemessen (Art. 28 Abs. 3 Satz 2 lit. e und f DS-GVO). Er leitet die "
               "dazu erforderlichen Angaben unverzüglich an folgende Stelle des "
               "Auftraggebers weiter: <b>Schulleitung Gymnasium Blankenese (Michael "
               "Koops), Tel. +49 40 428 971-0</b>.", st_fill))
story.append(P("Der Auftragnehmer macht den Auftraggeber unverzüglich darauf aufmerksam, "
               "wenn eine erteilte Weisung seiner Meinung nach gegen gesetzliche "
               "Vorschriften verstößt (Art. 28 Abs. 3 Satz 3 DS-GVO). Er berichtigt, "
               "löscht oder schränkt personenbezogene Daten ein, wenn der Auftraggeber "
               "dies per Weisung verlangt und berechtigte Interessen des Auftragnehmers "
               "dem nicht entgegenstehen. Auskünfte über personenbezogene Daten an Dritte "
               "oder Betroffene erteilt er nur nach vorheriger Weisung oder Zustimmung "
               "des Auftraggebers."))
story.append(P("Der Auftragnehmer erklärt sich damit einverstanden, dass der Auftraggeber "
               "– grundsätzlich nach Terminvereinbarung – berechtigt ist, die Einhaltung "
               "der Vorschriften über Datenschutz und Datensicherheit sowie der "
               "vertraglichen Vereinbarungen im angemessenen und erforderlichen Umfang "
               "selbst oder durch beauftragte Dritte zu kontrollieren (Art. 28 Abs. 3 "
               "Satz 2 lit. h DS-GVO). Der Auftragnehmer wirkt bei diesen Kontrollen "
               "unterstützend mit. Die Verarbeitung von Daten in Privatwohnungen ist nur "
               "mit Zustimmung des Auftraggebers gestattet."))
story.append(P("Der Auftragnehmer verpflichtet sich, die Vertraulichkeit zu wahren; diese "
               "besteht auch nach Beendigung des Vertrages fort. Er macht die bei der "
               "Durchführung beschäftigten Personen vor Aufnahme der Tätigkeit mit den "
               "maßgebenden Datenschutzbestimmungen vertraut und verpflichtet sie zur "
               "Verschwiegenheit (Art. 28 Abs. 3 Satz 2 lit. b und Art. 29 DSGVO)."))
story.append(P("<b>Ein betrieblicher Datenschutzbeauftragter ist beim Auftragnehmer nicht "
               "benannt, da die gesetzliche Notwendigkeit für eine Benennung nicht "
               "vorliegt (Art. 37 DSGVO).</b>", st_fill))

# ---------------------------------------------------------------------------
# 6. Mitteilungspflichten
# ---------------------------------------------------------------------------
story.append(section("6. Mitteilungspflichten des Auftragnehmers bei Störungen und bei "
                     "Verletzungen des Schutzes personenbezogener Daten"))
story.append(P("Der Auftragnehmer teilt dem Auftraggeber unverzüglich Störungen, Verstöße "
               "gegen datenschutzrechtliche Bestimmungen oder die im Auftrag getroffenen "
               "Festlegungen sowie den Verdacht auf Datenschutzverletzungen oder "
               "Unregelmäßigkeiten mit. Dies gilt vor allem im Hinblick auf eventuelle "
               "Melde- und Benachrichtigungspflichten des Auftraggebers nach Art. 33 und "
               "Art. 34 DS-GVO; der Auftragnehmer unterstützt den Auftraggeber dabei "
               "angemessen. Meldungen nach Art. 33 oder 34 DS-GVO für den Auftraggeber "
               "darf der Auftragnehmer nur nach vorheriger Weisung gemäß Ziff. 4 "
               "durchführen."))

# ---------------------------------------------------------------------------
# 7. Unterauftragsverhältnisse
# ---------------------------------------------------------------------------
story.append(section("7. Unterauftragsverhältnisse mit Subunternehmern (Art. 28 Abs. 3 "
                     "Satz 2 lit. d DS-GVO)"))
story.append(P("Die Beauftragung von Subunternehmern zur Verarbeitung von Daten des "
               "Auftraggebers ist dem Auftragnehmer nur mit Genehmigung des "
               "Auftraggebers gestattet (Art. 28 Abs. 2 DSGVO), die auf einem der oben "
               "genannten Kommunikationswege mit Ausnahme der mündlichen Gestattung "
               "erfolgen muss. Der Auftragnehmer wählt Subunternehmer unter besonderer "
               "Berücksichtigung der Eignung ihrer technischen und organisatorischen "
               "Maßnahmen sorgfältig aus und stellt vertraglich sicher, dass die "
               "vereinbarten Regelungen auch gegenüber Subunternehmern gelten. Eine "
               "Beauftragung von Subunternehmern in Drittstaaten erfolgt nur, wenn die "
               "Voraussetzungen der Art. 44 ff. DS-GVO erfüllt sind."))
story.append(P("<b>Zurzeit sind folgende Subunternehmer mit der Verarbeitung "
               "personenbezogener Daten beschäftigt, mit deren Beauftragung sich der "
               "Auftraggeber einverstanden erklärt:</b>", st_fill))
story.append(P("• <b>Netcup GmbH</b> (Server-/Datenbankhosting), Wien, Österreich (EU) – "
               "Betrieb der Server- und Datenbankinfrastruktur sowie der verschlüsselten "
               "Backups; kein Drittlandtransfer; Einsatzprotokoll-Inhalte nur als Chiffrat "
               "(E2E); AVV mit Netcup nach Art. 28 abgeschlossen.", st_fill))
story.append(P("• <b>Apple Inc.</b> (Apple Push Notification Service, APNs), USA – "
               "Zustellung von Push-Benachrichtigungen an iOS-Geräte; übermittelt werden "
               "Push-Tokens, Gerätekennungen und IP-Adressen; keine inhaltlichen oder "
               "gesundheitsbezogenen Daten.", st_fill))
story.append(P("• <b>Google LLC</b> (Firebase Cloud Messaging, FCM), USA – Zustellung von "
               "Push-Benachrichtigungen an Android-Geräte; übermittelt werden Push-Tokens, "
               "Gerätekennungen und IP-Adressen; keine inhaltlichen oder "
               "gesundheitsbezogenen Daten.", st_fill))
story.append(P("Apple und Google handeln bei APNs bzw. FCM als <b>eigene Verantwortliche</b> "
               "(kein Auftragsverarbeitungsverhältnis nach Art. 28 DSGVO). Die "
               "Übermittlung der vorgenannten technischen Daten in die USA ist durch den "
               "Angemessenheitsbeschluss der EU-Kommission zum EU-US Data Privacy "
               "Framework gedeckt; beide Dienste sind zertifiziert.", st_fill))
story.append(P("Der Versand von E-Mails (z. B. Bestätigungs- und Passwort-Reset-Mails) "
               "erfolgt über den <b>eigenen SMTP-Mailserver des Auftragnehmers</b> auf dem "
               "Server in der EU. Ein externer E-Mail-Dienst (z. B. Resend) wird nicht "
               "eingesetzt; E-Mail-Daten verlassen nicht die EU.", st_fill))
story.append(P("Der Auftragsverarbeiter informiert den Verantwortlichen über jede "
               "beabsichtigte Änderung in Bezug auf die Hinzuziehung neuer oder die "
               "Ersetzung bisheriger Subunternehmer; der Auftraggeber kann gegen derartige "
               "Änderungen Einspruch erheben (Art. 28 Abs. 2 Satz 2 DSGVO)."))

# ---------------------------------------------------------------------------
# 8. TOMs
# ---------------------------------------------------------------------------
story.append(section("8. Technische und organisatorische Maßnahmen nach Art. 32 DS-GVO"))
story.append(P("Es wird für die konkrete Auftragsverarbeitung ein dem Risiko für die "
               "Rechte und Freiheiten der betroffenen Personen angemessenes Schutzniveau "
               "gewährleistet. Die umgesetzten Maßnahmen sind im Anhang (TOMs) "
               "detailliert beschrieben; sie umfassen insbesondere:"))
story.append(P("• <b>Zugriffs- und Zugangskontrolle:</b> OIDC-Anmeldung bzw. lokale Konten "
               "mit Argon2id-Passwort-Hashes; serverseitige Sitzungen mit httpOnly-Cookies; "
               "rollenbasierte Zugriffsrechte.", st_fill))
story.append(P("• <b>Verschlüsselung:</b> TLS für die gesamte Kommunikation; "
               "Gesundheitsinhalte der Einsatzprotokolle zusätzlich Ende-zu-Ende-"
               "verschlüsselt (der Server kann sie nicht im Klartext lesen); Passwörter "
               "und Zugangscodes nur als Hash gespeichert.", st_fill))
story.append(P("• <b>Verfügbarkeit und Löschung:</b> regelmäßige Backups mit festen "
               "Löschfristen; automatisierte Lösch-Jobs (u. a. Protokollentwürfe nach 30 "
               "Tagen, Zugriffs- und Konsolenprotokolle nach 12 Monaten, eingereichte "
               "Protokolle nach mehreren Jahren).", st_fill))
story.append(P("• <b>Protokollierung und Trennungsgebot:</b> Zugriffe auf "
               "Einsatzprotokolle und Rollenänderungen werden protokolliert "
               "(Rechenschaftsnachweis); Daten des Auftraggebers werden von sonstigen "
               "Datenbeständen strikt getrennt.", st_fill))
story.append(P("• <b>Zutrittskontrolle:</b> Server-Hosting in der EU; Rechenzentrum des "
               "Hosters; administrativer Zugriff nur über SSH-Schlüssel.", st_fill))
story.append(P("Der Auftragnehmer führt mindestens jährlich eine Überprüfung, Bewertung "
               "und Evaluierung der Wirksamkeit der Maßnahmen durch (Art. 32 Abs. 1 lit. d "
               "DS-GVO); das Ergebnis wird dem Auftraggeber mitgeteilt. Wesentliche "
               "Änderungen stimmt der Auftragnehmer mit dem Auftraggeber in dokumentierter "
               "Form ab; die vereinbarten Standards dürfen nicht unterschritten werden."))

# ---------------------------------------------------------------------------
# 9. Beendigung
# ---------------------------------------------------------------------------
story.append(section("9. Verpflichtungen des Auftragnehmers nach Beendigung des Auftrags "
                     "(Art. 28 Abs. 3 Satz 2 lit. g DS-GVO)"))
story.append(P("Nach Abschluss der vertraglichen Arbeiten hat der Auftragnehmer sämtliche "
               "in seinen Besitz sowie an Subunternehmen gelangte Daten, Unterlagen und "
               "erstellte Verarbeitungs- oder Nutzungsergebnisse dem Auftraggeber "
               "auszuhändigen <b>oder</b> datenschutzgerecht zu löschen bzw. vernichten zu "
               "lassen: Der Auftragnehmer löscht oder vernichtet die Daten spätestens "
               "drei Monate nach Beendigung des Vertragsverhältnisses, sofern der "
               "Auftraggeber nicht innerhalb dieser Frist die Herausgabe verlangt hat. "
               "Die Löschung bzw. Vernichtung wird dem Auftraggeber mit Datumsangabe "
               "schriftlich oder in einem dokumentierten elektronischen Format "
               "bestätigt.", st_fill))

# ---------------------------------------------------------------------------
# 10-13
# ---------------------------------------------------------------------------
story.append(section("10. Vergütung"))
story.append(P("Die Auftragsverarbeitung ist <b>vorerst unentgeltlich</b>. Eine spätere "
               "Vergütung für den Betrieb der Software wird zwischen den Vertragspartnern "
               "gesondert (im Hauptvertrag) vereinbart.", st_fill))

story.append(section("11. Haftung"))
story.append(P("Auf Art. 82 DS-GVO wird verwiesen. Im Übrigen wird Folgendes vereinbart: "
               "Der Auftragnehmer haftet für Schäden, die durch die Verarbeitung "
               "personenbezogener Daten unter Verstoß gegen diesen Vertrag oder die "
               "DS-GVO entstehen, nach Maßgabe des Art. 82 DS-GVO. Eine Haftung für "
               "leichte Fahrlässigkeit bei der Erfüllung vertraglicher Nebenpflichten, "
               "die keinen Datenverstoß darstellen, ist ausgeschlossen.", st_fill))

story.append(section("12. Vertragsstrafe"))
story.append(P("Eine Vertragsstrafe wird <b>nicht</b> vereinbart.", st_fill))

story.append(section("13. Sonstiges"))
story.append(P("Vereinbarungen zu den technischen und organisatorischen Maßnahmen sowie "
               "Kontroll- und Prüfunterlagen (auch zu Subunternehmen) sind von beiden "
               "Vertragspartnern für ihre Geltungsdauer und anschließend noch für drei "
               "volle Kalenderjahre aufzubewahren. Für Nebenabreden ist grundsätzlich die "
               "Schriftform oder ein dokumentiertes elektronisches Format erforderlich. "
               "Wird das Eigentum oder die zu verarbeitenden personenbezogenen Daten des "
               "Auftraggebers beim Auftragnehmer durch Maßnahmen Dritter, durch ein "
               "Insolvenz- oder Vergleichsverfahren oder sonstige Ereignisse gefährdet, "
               "verständigt der Auftragnehmer den Auftraggeber unverzüglich. Die Einrede "
               "des Zurückbehaltungsrechts i. S. v. § 273 BGB wird hinsichtlich der für "
               "den Auftraggeber verarbeiteten Daten und der zugehörigen Datenträger "
               "ausgeschlossen. Sollten einzelne Teile dieser Vereinbarung unwirksam "
               "sein, berührt dies die Wirksamkeit der Vereinbarung im Übrigen nicht."))

story.append(section("14. Vertragsübernahme bei Gewerbeanmeldung"))
story.append(P("Der Auftragnehmer beabsichtigt, ein Gewerbe zum Betrieb der SchulSaniApp "
               "anzumelden. Soweit das Familiengericht Hamburg die hierfür erforderliche "
               "Genehmigung zum selbständigen Betrieb eines Erwerbsgeschäfts nach §§ 112, "
               "113 BGB erteilt, kann die Vertragsposition des Auftragnehmers aus diesem "
               "Vertrag auf den Gewerbetreibenden (Viktor Gnjatić) übergehen."))
story.append(P("Die Übernahme erfolgt durch Vereinbarung zwischen Auftragnehmer und "
               "Übernehmer gemäß § 415 BGB mit Zustimmung des Auftraggebers. Der "
               "Auftraggeber erklärt sich bereit, einer solchen Vertragsübernahme "
               "zuzustimmen, sofern der Übernehmer schriftlich bestätigt, die Pflichten "
               "aus diesem Vertrag vollständig zu übernehmen und die "
               "datenschutzrechtlichen Anforderungen einzuhalten."))
story.append(P("Mit Wirksamwerden der Vertragsübernahme tritt der Übernehmer in alle Rechte "
               "und Pflichten des Auftragnehmers ein; die Verantwortlichkeit für die "
               "Einhaltung der Pflichten aus diesem Vertrag geht auf ihn über."))

# ---------------------------------------------------------------------------
# Unterschriften
# ---------------------------------------------------------------------------
heute = date.today().strftime("%d.%m.%Y")

story.append(Spacer(1, 18))
story.append(P("<b>Unterschriften</b>", st_fill))
story.append(Spacer(1, 10))
story.append(P(f"Hamburg, den {heute}", st_sig))
story.append(P("______________________________________", st_sig))
story.append(P("<b>Auftraggeber (Gymnasium Blankenese):</b><br/>Michael Koops, Schulleiter", st_sig))
story.append(Spacer(1, 16))
story.append(P(f"Hamburg, den {heute}", st_sig))
story.append(P("______________________________________", st_sig))
story.append(P("<b>Auftragnehmer:</b><br/>Kremena Teofilova Todorova<br/>"
               "(Weisungsempfänger für den technischen Betrieb: Viktor Gnjatić)", st_sig))

doc.build(story)
print(f"OK: {OUT}")
