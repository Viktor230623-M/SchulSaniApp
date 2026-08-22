#!/usr/bin/env python3
"""Erzeugt AVV_SchulSaniApp_Gymnasium_Blankenese.docx aus der offiziellen
Hamburger Vorlage (Anlage 2 zum Dienstleistungsvertrag, Muster des
FHH-Auftragsverarbeitungsvertrags) mit ausgefuellten Feldern.

Nur Standardbibliothek (zipfile + XML), kein pip-Paket noetig.
"""
import zipfile
from xml.sax.saxutils import escape

OUT = "AVV_SchulSaniApp_Gymnasium_Blankenese.docx"


def p(text, bold=False, center=False, size=None, space_after=120):
    rpr = ""
    if bold:
        rpr += "<w:b/>"
    if size:
        rpr += f'<w:sz w:val="{size}"/><w:szCs w:val="{size}"/>'
    jc = '<w:jc w:val="center"/>' if center else ""
    rpr_xml = f"<w:rPr>{rpr}</w:rPr>" if rpr else ""
    return (
        f'<w:p><w:pPr><w:spacing w:after="{space_after}" w:before="0"/>{jc}</w:pPr>'
        f'<w:r>{rpr_xml}<w:t xml:space="preserve">{escape(text)}</w:t></w:r></w:p>'
    )


def heading(text):
    return p(text, bold=True, space_after=80)


def blank():
    return p("_" * 60, space_after=60)


# --------------------------------------------------------------------------
# Inhalt (Struktur und Wortlaut der offiziellen Vorlage, Felder ausgefuellt)
# --------------------------------------------------------------------------
B = []  # (kind, text)

B.append(("h", "Anlage 2 zum Dienstleistungsvertrag"))
B.append(("h", "Muster des FHH-Auftragsverarbeitungsvertrags"))
B.append(("h", "Formulierungshilfe für einen Auftragsverarbeitungsvertrag nach Art. 28 Abs. 3 DS-GVO"))

B.append(("p", "Hinweis: Diese Formulierungshilfe ist nicht abschließend und bezieht sich in erster "
    "Linie auf die Fallgestaltung einer Auslagerung von klassischen IT-Dienstleistungen. Je nach "
    "konkretem Anwendungsfall müssen gegebenenfalls weitere Inhalte hinzukommen, können solche "
    "weggelassen oder müssen modifiziert werden. Diese Formulierungshilfe stellt keine "
    "zivilrechtliche Beratung durch die Senatskanzlei Hamburg dar. Insbesondere ist durch die "
    "Senatskanzlei Hamburg keine Prüfung nach den §§ 307 ff. BGB vorgenommen worden."))

B.append(("p", "Auftraggeber (Verantwortlicher): Gymnasium Blankenese, Oesterleystraße 27, "
    "22587 Hamburg, vertreten durch den Schulleiter Michael Koops, Telefon +49 40 428 971-0, "
    "E-Mail gymnasium-blankenese@bsb.hamburg.de", True))
B.append(("p", "Auftragnehmer (Auftragsverarbeiter): Kremena Teofilova Todorova, Blankeneser "
    "Landstraße 64, 22587 Hamburg (Weisungsempfänger: Viktor Gnjatić, E-Mail "
    "support@schulsaniapp.com, Telefon 0160 96245201)", True))

B.append(("h", "1. Gegenstand und Dauer der Vereinbarung"))
B.append(("p", "Der Auftrag umfasst Folgendes:"))
B.append(("p", "Bereitstellung und Betrieb der Software „SchulSaniApp“ für den "
    "Schulsanitätsdienst des Gymnasiums Blankenese. Die Software bildet den laufenden Betrieb "
    "der Schulsanitätsgruppe ab: Dienstplan und Bereitschaftsstatus, Einsatzannahme und "
    "Einsatzdokumentation (Einsatzprotokolle mit PDF-Export), Neuigkeiten aus der Leitung und "
    "Benachrichtigungen (Push) sowie Nutzerverwaltung mit rollenbasierten Zugriffsrechten. Der "
    "Betrieb erfolgt als gehosteter Dienst (SaaS) mit Datenhaltung auf einem Server in der EU "
    "(derzeit Österreich; ein Umzug innerhalb der EU ist zulässig).", True))
B.append(("p", "Der Auftragnehmer verarbeitet dabei personenbezogene Daten für den Auftraggeber "
    "im Sinne von Art. 4 Nr. 2 und Art. 28 DS-GVO auf Grundlage dieses Vertrages."))
B.append(("p", "Die vertraglich vereinbarte Dienstleistung wird ausschließlich in einem "
    "Mitgliedstaat der Europäischen Union oder in einem Vertragsstaat des Abkommens über den "
    "Europäischen Wirtschaftsraum erbracht. Jede Verlagerung der Dienstleistung oder von "
    "Teilarbeiten dazu in ein Drittland bedarf der vorherigen Zustimmung des Auftraggebers und "
    "darf nur erfolgen, wenn die besonderen Voraussetzungen der Art. 44 ff. DS-GVO erfüllt sind "
    "(z. B. Angemessenheitsbeschluss der Kommission, Standarddatenschutzklauseln, genehmigte "
    "Verhaltensregeln)."))
B.append(("h", "Dauer des Auftrags"))
B.append(("p", "Der Vertrag beginnt am Tag der Unterzeichnung und endet nach einem Jahr "
    "(Laufzeit bis zum Ende des Schuljahres 2026/2027). Er verlängert sich jeweils um ein "
    "weiteres Jahr, sofern er nicht von einer Vertragspartei mit einer Frist von drei Monaten "
    "zum Laufzeitende gekündigt wird.", True))
B.append(("p", "Der Auftraggeber kann den Vertrag jederzeit ohne Einhaltung einer Frist kündigen, "
    "wenn ein schwerwiegender Verstoß des Auftragnehmers gegen Datenschutzvorschriften oder die "
    "Bestimmungen dieses Vertrages vorliegt, der Auftragnehmer eine Weisung des Auftraggebers "
    "nicht ausführen kann oder will oder der Auftragnehmer Kontrollrechte des Auftraggebers "
    "vertragswidrig verweigert. Insbesondere die Nichteinhaltung der in diesem Vertrag "
    "vereinbarten und aus Art. 28 DS-GVO abgeleiteten Pflichten stellt einen schweren Verstoß dar."))

B.append(("h", "2. Art und Zweck der Verarbeitung, Art der personenbezogenen Daten sowie "
    "Kategorien betroffener Personen"))
B.append(("p", "Zweck der Verarbeitung:", True))
B.append(("p", "Betrieb des Schulsanitätsdienstes des Gymnasiums Blankenese: Organisation des "
    "Dienstbetriebs, Annahme und Dokumentation von Einsätzen, Kommunikation innerhalb der "
    "Schulsanitätsgruppe sowie Information der Schulleitung.", True))
B.append(("p", "Art der Verarbeitung (entsprechend der Definition von Art. 4 Nr. 2 DS-GVO):", True))
B.append(("p", "Erhebung, Speicherung, Verwendung, Abruf, Übermittlung, Einschränkung und "
    "Löschung personenbezogener Daten im Rahmen des Betriebs der Software als gehosteter Dienst "
    "(SaaS), einschließlich automatisierter Verarbeitung und Benachrichtigungsversand.", True))
B.append(("p", "Art der personenbezogenen Daten (entsprechend der Definition von Art. 4 Nr. 1, "
    "13, 14 und 15 DSGVO):", True))
B.append(("p", "Stammdaten (Vorname, Nachname, E-Mail-Adresse, Telefonnummer, Benutzername, "
    "Rolle); Einsatz- und Gesundheitsdaten als besondere Kategorien nach Art. 9 Abs. 1 DSGVO "
    "(Patientenangaben: Name, Klasse, Alter, Notfallkontakt; Vitalwerte: Puls, "
    "Sauerstoffsättigung, Atemfrequenz, Blutdruck, Bewusstseinszustand, Schmerzscore; "
    "Verletzungen, Behandlungsmaßnahmen, Einsatzverlauf und -ergebnis); Organisationsdaten "
    "(Dienstplan, Bereitschaftsstatus, Beurlaubungen, Neuigkeiten); technische Daten "
    "(Push-Tokens, Gerätekennungen, IP-Adressen, Zugriffs- und Konsolenprotokolle); "
    "E-Mail-Metadaten (E-Mail-Adressen sowie Versand- und Empfangszeitpunkte von "
    "System-E-Mails).", True))
B.append(("p", "Sonstige: keine", True))
B.append(("p", "Kategorien betroffener Personen (entsprechend der Definition von Art. 4 Nr. 1 "
    "DS-GVO):", True))
B.append(("p", "Schülerinnen und Schüler (als Patienten sowie als Sanitäterinnen und Sanitäter), "
    "Lehrkräfte und sonstiges Schulpersonal, Besucherinnen und Besucher der Schule (als "
    "Patienten).", True))
B.append(("p", "Sonstige: keine", True))

B.append(("h", "3. Rechte und Pflichten sowie Weisungsbefugnisse des Auftraggebers"))
B.append(("p", "Für die Beurteilung der Zulässigkeit der Verarbeitung gemäß Art. 6 Abs. 1 "
    "DS-GVO sowie für die Wahrung der Rechte der betroffenen Personen nach den Art. 12 bis 22 "
    "DS-GVO ist allein der Auftraggeber verantwortlich. Gleichwohl ist der Auftragnehmer "
    "verpflichtet, alle solche Anfragen, sofern sie erkennbar ausschließlich an den Auftraggeber "
    "gerichtet sind, unverzüglich an diesen weiterzuleiten."))
B.append(("p", "Änderungen des Verarbeitungsgegenstandes und Verfahrensänderungen sind gemeinsam "
    "zwischen Auftraggeber und Auftragnehmer abzustimmen und schriftlich oder in einem "
    "dokumentierten elektronischen Format festzulegen."))
B.append(("p", "Der Auftraggeber erteilt alle Aufträge, Teilaufträge und Weisungen in der Regel "
    "schriftlich oder in einem dokumentierten elektronischen Format. Mündliche Weisungen sind "
    "unverzüglich schriftlich oder in einem dokumentierten elektronischen Format zu bestätigen. "
    "Der Auftraggeber ist berechtigt, sich wie unter Nr. 5 festgelegt vor Beginn der "
    "Verarbeitung und sodann regelmäßig in angemessener Weise von der Einhaltung der beim "
    "Auftragnehmer getroffenen technischen und organisatorischen Maßnahmen sowie der in diesem "
    "Vertrag festgelegten Verpflichtungen zu überzeugen."))
B.append(("p", "Der Auftraggeber informiert den Auftragnehmer unverzüglich, wenn er Fehler oder "
    "Unregelmäßigkeiten bei der Prüfung der Auftragsergebnisse feststellt."))
B.append(("p", "Der Auftraggeber ist verpflichtet, alle im Rahmen des Vertragsverhältnisses "
    "erlangten Kenntnisse von Geschäftsgeheimnissen und Datensicherheitsmaßnahmen des "
    "Auftragnehmers vertraulich zu behandeln. Diese Verpflichtung bleibt auch nach Beendigung "
    "dieses Vertrages bestehen."))

B.append(("h", "4. Weisungsberechtigte des Auftraggebers, Weisungsempfänger des Auftragnehmers"))
B.append(("p", "Weisungsberechtigte Personen des Auftraggebers sind:", True))
B.append(("p", "Michael Koops, Schulleitung Gymnasium Blankenese, Telefon +49 40 428 971-0", True))
B.append(("p", "Weisungsempfänger beim Auftragnehmer sind:", True))
B.append(("p", "Viktor Gnjatić, SchulSaniApp, Telefon 0160 96245201, E-Mail "
    "support@schulsaniapp.com", True))
B.append(("p", "Für Weisungen zu nutzende Kommunikationskanäle:", True))
B.append(("p", "E-Mail support@schulsaniapp.com; Telefon 0160 96245201; postalisch: Blankeneser "
    "Landstraße 64, 22587 Hamburg", True))
B.append(("p", "Bei einem Wechsel oder einer längerfristigen Verhinderung der Ansprechpartner "
    "sind die Vertragspartner unverzüglich und grundsätzlich schriftlich oder elektronisch die "
    "Nachfolger bzw. die Vertreter mitzuteilen. Die Weisungen sind für ihre Geltungsdauer und "
    "anschließend noch für drei volle Kalenderjahre aufzubewahren."))

B.append(("h", "5. Pflichten des Auftragnehmers"))
B.append(("p", "Der Auftragnehmer verarbeitet personenbezogene Daten ausschließlich im Rahmen "
    "der getroffenen Vereinbarungen und nach Weisungen des Auftraggebers, sofern er nicht zu "
    "einer anderen Verarbeitung durch das Recht der Union oder der Mitgliedstaaten, dem der "
    "Auftragsverarbeiter unterliegt, hierzu verpflichtet ist (z. B. Ermittlungen von "
    "Strafverfolgungs- oder Staatsschutzbehörden). In einem solchen Fall teilt der "
    "Auftragsverarbeiter dem Verantwortlichen diese rechtlichen Anforderungen vor der "
    "Verarbeitung mit, sofern das betreffende Recht eine solche Mitteilung nicht wegen eines "
    "wichtigen öffentlichen Interesses verbietet (Art. 28 Abs. 3 Satz 2 lit. a DS-GVO)."))
B.append(("p", "Der Auftragnehmer verwendet die zur Verarbeitung überlassenen personenbezogenen "
    "Daten für keine anderen, insbesondere nicht für eigene Zwecke. Kopien oder Duplikate der "
    "personenbezogenen Daten werden ohne Wissen des Auftraggebers nicht erstellt."))
B.append(("p", "Der Auftragnehmer sichert im Bereich der auftragsgemäßen Verarbeitung von "
    "personenbezogenen Daten die vertragsgemäße Abwicklung aller vereinbarten Maßnahmen zu. Er "
    "sichert zu, dass die für den Auftraggeber verarbeiteten Daten von sonstigen Datenbeständen "
    "strikt getrennt werden."))
B.append(("p", "Die Datenträger, die vom Auftraggeber stammen bzw. für den Auftraggeber genutzt "
    "werden, werden besonders gekennzeichnet. Eingang und Ausgang sowie die laufende Verwendung "
    "werden dokumentiert."))
B.append(("p", "Der Auftragnehmer hat über die gesamte Abwicklung der Dienstleistung für den "
    "Auftraggeber insbesondere folgende Überprüfungen in seinem Bereich durchzuführen:"))
B.append(("p", "Funktionsweise und Wirksamkeit der technischen und organisatorischen Maßnahmen "
    "(siehe Ziffer 8); Einhaltung der Zugriffsrechte und der Protokollierung von Zugriffen; "
    "Einhaltung der Löschfristen.", True))
B.append(("p", "Das Ergebnis der Kontrollen ist zu dokumentieren."))
B.append(("p", "Bei der Erfüllung der Rechte der betroffenen Personen nach Art. 12 bis 22 "
    "DS-GVO durch den Auftraggeber, an der Erstellung der Verzeichnisse von "
    "Verarbeitungstätigkeiten sowie bei erforderlichen Datenschutz-Folgeabschätzungen des "
    "Auftraggebers hat der Auftragnehmer im notwendigen Umfang mitzuwirken und den Auftraggeber "
    "soweit möglich angemessen zu unterstützen (Art. 28 Abs. 3 Satz 2 lit. e und f DS-GVO). Er "
    "hat die dazu erforderlichen Angaben jeweils unverzüglich an folgende Stelle des "
    "Auftraggebers weiterzuleiten:"))
B.append(("p", "Schulleitung Gymnasium Blankenese (Michael Koops), Telefon +49 40 428 971-0", True))
B.append(("p", "Der Auftragnehmer wird den Auftraggeber unverzüglich darauf aufmerksam machen, "
    "wenn eine vom Auftraggeber erteilte Weisung seiner Meinung nach gegen gesetzliche "
    "Vorschriften verstößt (Art. 28 Abs. 3 Satz 3 DS-GVO). Der Auftragnehmer ist berechtigt, "
    "die Durchführung der entsprechenden Weisung solange auszusetzen, bis sie durch den "
    "Verantwortlichen beim Auftraggeber nach Überprüfung bestätigt oder geändert wird."))
B.append(("p", "Der Auftragnehmer hat personenbezogene Daten aus dem Auftragsverhältnis zu "
    "berichtigen, zu löschen oder deren Verarbeitung einzuschränken, wenn der Auftraggeber dies "
    "mittels einer Weisung verlangt und berechtigte Interessen des Auftragnehmers dem nicht "
    "entgegenstehen."))
B.append(("p", "Auskünfte über personenbezogene Daten aus dem Auftragsverhältnis an Dritte oder "
    "den Betroffenen darf der Auftragnehmer nur nach vorheriger Weisung oder Zustimmung durch "
    "den Auftraggeber erteilen."))
B.append(("p", "Der Auftragnehmer erklärt sich damit einverstanden, dass der Auftraggeber - "
    "grundsätzlich nach Terminvereinbarung - berechtigt ist, die Einhaltung der Vorschriften "
    "über Datenschutz und Datensicherheit sowie der vertraglichen Vereinbarungen im angemessenen "
    "und erforderlichen Umfang selbst oder durch vom Auftraggeber beauftragte Dritte zu "
    "kontrollieren. Insbesondere durch die Einholung von Auskünften und die Einsichtnahme in die "
    "gespeicherten Daten und die Datenverarbeitungsprogramme sowie durch Überprüfungen und "
    "Inspektionen vor Ort kann eine Erfüllung dieser Vorgabe erreicht werden (Art. 28 Abs. 3 "
    "Satz 2 lit. h DS-GVO). Der Auftragnehmer sichert zu, dass er, soweit erforderlich, bei "
    "diesen Kontrollen unterstützend mitwirkt."))
B.append(("p", "Hierzu wird bis auf weiteres Folgendes vereinbart: Die Verarbeitung von Daten in "
    "Privatwohnungen (Tele- bzw. Heimarbeit von Beschäftigten des Auftragnehmers) ist nur mit "
    "Zustimmung des Auftraggebers gestattet. Soweit die Daten in einer Privatwohnung verarbeitet "
    "werden, ist vorher der Zugang zur Wohnung des Beschäftigten für Kontrollzwecke des "
    "Arbeitgebers vertraglich sicherzustellen. Die Maßnahmen nach Art. 32 DS-GVO sind auch in "
    "diesem Fall sicherzustellen."))
B.append(("p", "Der Auftragnehmer bestätigt, dass ihm die für die Auftragsverarbeitung "
    "einschlägigen datenschutzrechtlichen Vorschriften der DS-GVO bekannt sind. Er verpflichtet "
    "sich, auch folgende für diesen Auftrag relevanten Geheimnisschutzregeln zu beachten, die "
    "dem Auftraggeber obliegen:"))
B.append(("p", "Keine besonderen Berufsgeheimnisse einschlägig (kein Bank-, Fernmelde-, "
    "Sozialgeheimnis; keine Berufsgeheimnisse nach § 203 StGB).", True))
B.append(("p", "Der Auftragnehmer verpflichtet sich, bei der auftragsgemäßen Verarbeitung der "
    "personenbezogenen Daten des Auftraggebers die Vertraulichkeit zu wahren. Diese besteht auch "
    "nach Beendigung des Vertrages fort."))
B.append(("p", "Der Auftragnehmer sichert zu, dass er die bei der Durchführung der Arbeiten "
    "beschäftigten Mitarbeiter vor Aufnahme der Tätigkeit mit den für sie maßgebenden "
    "Bestimmungen des Datenschutzes vertraut macht und für die Zeit ihrer Tätigkeit wie auch "
    "nach Beendigung des Beschäftigungsverhältnisses in geeigneter Weise zur Verschwiegenheit "
    "verpflichtet (Art. 28 Abs. 3 Satz 2 lit. b und Art. 29 DSGVO)."))
B.append(("p", "Der Auftragnehmer überwacht die Einhaltung der datenschutzrechtlichen "
    "Vorschriften in seinem Betrieb."))
B.append(("p", "Ein betrieblicher Datenschutzbeauftragter ist beim Auftragnehmer nicht benannt, "
    "da die gesetzliche Notwendigkeit für eine Benennung nicht vorliegt.", True))

B.append(("h", "6. Mitteilungspflichten des Auftragnehmers bei Störungen der Verarbeitung und "
    "bei Verletzungen des Schutzes personenbezogener Daten"))
B.append(("p", "Der Auftragnehmer teilt dem Auftraggeber unverzüglich Störungen, Verstöße des "
    "Auftragnehmers oder der bei ihm beschäftigten Personen sowie gegen datenschutzrechtliche "
    "Bestimmungen oder die im Auftrag getroffenen Festlegungen sowie den Verdacht auf "
    "Datenschutzverletzungen oder Unregelmäßigkeiten bei der Verarbeitung personenbezogener "
    "Daten mit. Dies gilt vor allem auch im Hinblick auf eventuelle Melde- und "
    "Benachrichtigungspflichten des Auftraggebers nach Art. 33 und Art. 34 DS-GVO. Der "
    "Auftragnehmer sichert zu, den Auftraggeber erforderlichenfalls bei seinen Pflichten nach "
    "Art. 33 und 34 DS-GVO angemessen zu unterstützen (Art. 28 Abs. 3 Satz 2 lit. f DS-GVO)."))
B.append(("p", "Meldungen nach Art. 33 oder 34 DS-GVO für den Auftraggeber darf der "
    "Auftragnehmer nur nach vorheriger Weisung gem. Ziff. 4 dieses Vertrages durchführen."))

B.append(("h", "7. Unterauftragsverhältnisse mit Subunternehmern (Art. 28 Abs. 3 Satz 2 lit. d "
    "DS-GVO)"))
B.append(("p", "Die Beauftragung von Subunternehmern zur Verarbeitung von Daten des "
    "Auftraggebers ist dem Auftragnehmer nur mit Genehmigung des Auftraggebers gestattet, "
    "Art. 28 Abs. 2 DSGVO, welche auf einem der o. g. Kommunikationswege (Ziff. 4) mit Ausnahme "
    "der mündlichen Gestattung erfolgen muss. Die Zustimmung kann nur erteilt werden, wenn der "
    "Auftragnehmer dem Auftraggeber Namen und Anschrift sowie die vorgesehene Tätigkeit des "
    "Subunternehmers mitteilt. Außerdem muss der Auftragnehmer dafür Sorge tragen, dass er den "
    "Subunternehmer unter besonderer Berücksichtigung der Eignung der von diesem getroffenen "
    "technischen und organisatorischen Maßnahmen im Sinne von Art. 32 DS-GVO sorgfältig "
    "auswählt. Die relevanten Prüfunterlagen dazu sind dem Auftraggeber auf Anfrage zur "
    "Verfügung zu stellen."))
B.append(("p", "Eine Beauftragung von Subunternehmern in Drittstaaten darf nur erfolgen, wenn "
    "die besonderen Voraussetzungen der Art. 44 ff. DS-GVO erfüllt sind (z. B. "
    "Angemessenheitsbeschluss der Kommission, Standarddatenschutzklauseln, genehmigte "
    "Verhaltensregeln)."))
B.append(("p", "Der Auftragnehmer hat vertraglich sicherzustellen, dass die vereinbarten "
    "Regelungen zwischen Auftraggeber und Auftragnehmer auch gegenüber Subunternehmern gelten. "
    "In dem Vertrag mit dem Subunternehmer sind die Angaben so konkret festzulegen, dass die "
    "Verantwortlichkeiten des Auftragnehmers und des Subunternehmers deutlich voneinander "
    "abgegrenzt werden. Werden mehrere Subunternehmer eingesetzt, so gilt dies auch für die "
    "Verantwortlichkeiten zwischen diesen Subunternehmern."))
B.append(("p", "Insbesondere muss der Auftraggeber berechtigt sein, im Bedarfsfall angemessene "
    "Überprüfungen und Inspektionen, auch vor Ort, bei Subunternehmern durchzuführen oder durch "
    "von ihm beauftragte Dritte durchführen zu lassen."))
B.append(("p", "Der Vertrag mit dem Subunternehmer muss schriftlich abgefasst werden, was auch "
    "in einem elektronischen Format erfolgen kann (Art. 28 Abs. 4 und Abs. 9 DS-GVO)."))
B.append(("p", "Die Weiterleitung von Daten an den Subunternehmer ist erst zulässig, wenn der "
    "Subunternehmer die Verpflichtungen nach Art. 29 und Art. 32 Abs. 4 DS-GVO bezüglich seiner "
    "Beschäftigten erfüllt hat."))
B.append(("p", "Der Auftragnehmer hat die Einhaltung der Pflichten des/der Subunternehmer(s) "
    "wie folgt zu überprüfen: Regelmäßige Überprüfung der technischen und organisatorischen "
    "Maßnahmen der Subunternehmer anhand der verfügbaren Zertifizierungen und "
    "Konformitätsnachweise (insbesondere DPF-Zertifizierung).", True))
B.append(("p", "Das Ergebnis der Überprüfungen ist zu dokumentieren und dem Auftraggeber auf "
    "Verlangen zugänglich zu machen."))
B.append(("p", "Der Auftragnehmer haftet gegenüber dem Auftraggeber dafür, dass der "
    "Subunternehmer den Datenschutzpflichten nachkommt, die ihm durch den Auftragnehmer im "
    "Einklang mit dem vorliegenden Vertragsabschnitt vertraglich auferlegt wurden."))
B.append(("p", "Zurzeit sind für den Auftragnehmer folgende Subunternehmer mit der Verarbeitung "
    "von personenbezogenen Daten in dem dort genannten Umfang beschäftigt. Mit deren "
    "Beauftragung erklärt sich der Auftraggeber einverstanden:"))
B.append(("p", "Netcup GmbH (Server-/Datenbankhosting), Wien, Österreich (EU) - Betrieb der "
    "Server- und Datenbankinfrastruktur sowie der verschlüsselten Backups; kein "
    "Drittlandtransfer; Einsatzprotokoll-Inhalte nur als Chiffrat (E2E); AVV mit Netcup nach "
    "Art. 28 abgeschlossen.", True))
B.append(("p", "Apple Inc. (Apple Push Notification Service, APNs), USA - Zustellung von "
    "Push-Benachrichtigungen an iOS-Geräte; übermittelt werden Push-Tokens, Gerätekennungen und "
    "IP-Adressen; keine inhaltlichen oder gesundheitsbezogenen Daten.", True))
B.append(("p", "Google LLC (Firebase Cloud Messaging, FCM), USA - Zustellung von "
    "Push-Benachrichtigungen an Android-Geräte; übermittelt werden Push-Tokens, "
    "Gerätekennungen und IP-Adressen; keine inhaltlichen oder gesundheitsbezogenen Daten.", True))
B.append(("p", "Apple und Google handeln bei APNs bzw. FCM als eigene Verantwortliche (kein "
    "Auftragsverarbeitungsverhältnis nach Art. 28 DSGVO). Die Übermittlung der vorgenannten "
    "personenbezogenen technischen Daten in die USA ist durch den Angemessenheitsbeschluss der "
    "EU-Kommission zum EU-US Data Privacy Framework gedeckt; die genannten Dienste sind "
    "entsprechend zertifiziert.", True))
B.append(("p", "Der Versand von E-Mails (z. B. Bestätigungs- und Passwort-Reset-Mails für lokale "
    "Konten) erfolgt über den eigenen SMTP-Mailserver des Auftragnehmers auf dem Server in der "
    "EU. Ein externer E-Mail-Dienst (z. B. Resend) wird für die App nicht eingesetzt; "
    "E-Mail-Daten verlassen daher nicht die EU.", True))
B.append(("p", "Der Auftragsverarbeiter informiert den Verantwortlichen über jede beabsichtigte "
    "Änderung in Bezug auf die Hinzuziehung neuer oder die Ersetzung bisheriger Subunternehmer, "
    "wodurch der Auftraggeber die Möglichkeit erhält, gegen derartige Änderungen Einspruch zu "
    "erheben (Art. 28 Abs. 2 Satz 2 DSGVO)."))

B.append(("h", "8. Technische und organisatorische Maßnahmen nach Art. 32 DS-GVO (Art. 28 "
    "Abs. 3 Satz 2 lit. c DS-GVO)"))
B.append(("p", "Es wird für die konkrete Auftragsverarbeitung ein dem Risiko für die Rechte und "
    "Freiheiten der von der Verarbeitung betroffenen natürlichen Personen angemessenes "
    "Schutzniveau gewährleistet. Dazu werden die Schutzziele von Art. 32 Abs. 1 DS-GVO, wie "
    "Vertraulichkeit, Integrität und Verfügbarkeit der Systeme und Dienste sowie deren "
    "Belastbarkeit in Bezug auf Art, Umfang, Umstände und Zweck der Verarbeitungen derart "
    "berücksichtigt, dass durch geeignete technische und organisatorische Abhilfemaßnahmen das "
    "Risiko auf Dauer eingedämmt wird."))
B.append(("p", "Für die auftragsgemäße Verarbeitung personenbezogener Daten wird folgende "
    "Methodik zur Risikobewertung verwendet, welche die Eintrittswahrscheinlichkeit und Schwere "
    "der Risiken für die Rechte und Freiheiten berücksichtigt: risikoorientierte Betrachtung "
    "nach Stand der Technik, insbesondere im Hinblick auf die verarbeiteten Gesundheitsdaten "
    "(Art. 9 DSGVO).", True))
B.append(("p", "Die umgesetzten technischen und organisatorischen Maßnahmen umfassen "
    "insbesondere: Zugriffs- und Zugangskontrolle (OIDC-Anmeldung bzw. lokale Konten mit "
    "kryptografisch sicheren Passwort-Hashes nach Argon2id, serverseitige Sitzungen mit "
    "httpOnly-Cookies, rollenbasierte Zugriffsrechte); Verschlüsselung (Transportverschlüsselung "
    "per TLS; Gesundheitsinhalte der Einsatzprotokolle zusätzlich Ende-zu-Ende-verschlüsselt, "
    "der Server kann die Inhalte nicht im Klartext lesen; Passwörter und Zugangscodes nur als "
    "Hash gespeichert); Verfügbarkeit (regelmäßige Backups mit festen Löschfristen); "
    "Löschkonzept (automatisierte Lösch-Jobs, u. a. Protokollentwürfe nach 30 Tagen, "
    "Zugriffs- und Konsolenprotokolle nach 12 Monaten, eingereichte Protokolle nach mehreren "
    "Jahren); Trennungsgebot (strikte Trennung der Daten des Auftraggebers von sonstigen "
    "Datenbeständen); Protokollierung von Zugriffen auf Einsatzprotokolle und "
    "Rollenänderungen (Rechenschaftsnachweis); Zutrittskontrolle durch den Server-Hoster in der "
    "EU.", True))
B.append(("p", "Das Verfahren zur regelmäßigen Überprüfung, Bewertung und Evaluierung der "
    "Wirksamkeit der technischen und organisatorischen Maßnahmen zur Gewährleistung der "
    "datenschutzkonformen Verarbeitung wird als verbindlich festgelegt."))
B.append(("p", "Folgende Möglichkeiten für den Nachweis durch Zertifizierung bestehen: Eine "
    "Zertifizierung nach Art. 42 DS-GVO liegt derzeit nicht vor; der Auftragnehmer führt "
    "mindestens jährlich eine Überprüfung, Bewertung und Evaluation der Wirksamkeit der "
    "technischen und organisatorischen Maßnahmen durch (Art. 32 Abs. 1 lit. d DS-GVO). Das "
    "Ergebnis samt vollständigem Auditbericht ist dem Auftraggeber mitzuteilen.", True))
B.append(("p", "Für die Sicherheit erhebliche Entscheidungen zur Organisation der "
    "Datenverarbeitung und zu den angewandten Verfahren sind zwischen Auftragnehmer und "
    "Auftraggeber abzustimmen."))
B.append(("p", "Soweit die beim Auftragnehmer getroffenen Maßnahmen den Anforderungen des "
    "Auftraggebers nicht genügen, benachrichtigt er den Auftraggeber unverzüglich."))
B.append(("p", "Die Maßnahmen beim Auftragnehmer können im Laufe des Auftragsverhältnisses der "
    "technischen und organisatorischen Weiterentwicklung angepasst werden, dürfen aber die "
    "vereinbarten Standards nicht unterschreiten. Wesentliche Änderungen muss der Auftragnehmer "
    "mit dem Auftraggeber in dokumentierter Form (schriftlich, elektronisch) abstimmen. Solche "
    "Abstimmungen sind für die Dauer dieses Vertrages aufzubewahren."))

B.append(("h", "9. Verpflichtungen des Auftragnehmers nach Beendigung des Auftrags, Art. 28 "
    "Abs. 3 Satz 2 lit. g DS-GVO"))
B.append(("p", "Nach Abschluss der vertraglichen Arbeiten hat der Auftragnehmer sämtliche in "
    "seinen Besitz sowie an Subunternehmen gelangte Daten, Unterlagen und erstellte "
    "Verarbeitungs- oder Nutzungsergebnisse, die im Zusammenhang mit dem Auftragsverhältnis "
    "stehen, dem Auftraggeber auszuhändigen oder wie folgt datenschutzgerecht zu löschen bzw. "
    "zu vernichten/vernichten zu lassen:"))
B.append(("p", "Der Auftragnehmer löscht oder vernichtet die Daten spätestens drei Monate nach "
    "Beendigung des Vertragsverhältnisses, sofern der Auftraggeber nicht innerhalb dieser Frist "
    "die Herausgabe verlangt hat. Die Löschung bzw. Vernichtung ist dem Auftraggeber mit "
    "Datumsangabe schriftlich oder in einem dokumentierten elektronischen Format zu "
    "bestätigen.", True))

B.append(("h", "10. Vergütung"))
B.append(("p", "Die Auftragsverarbeitung ist vorerst unentgeltlich. Eine spätere Vergütung für "
    "den Betrieb der Software wird zwischen den Vertragspartnern gesondert (im Hauptvertrag) "
    "vereinbart.", True))

B.append(("h", "11. Haftung"))
B.append(("p", "Auf Art. 82 DS-GVO wird verwiesen."))
B.append(("p", "Im Übrigen wird Folgendes vereinbart: Der Auftragnehmer haftet für Schäden, die "
    "durch die Verarbeitung personenbezogener Daten unter Verstoß gegen diesen Vertrag oder die "
    "DS-GVO entstehen, nach Maßgabe des Art. 82 DS-GVO. Eine Haftung für leichte Fahrlässigkeit "
    "bei der Erfüllung vertraglicher Nebenpflichten, die keinen Datenverstoß darstellen, ist "
    "ausgeschlossen.", True))

B.append(("h", "12. Vertragsstrafe"))
B.append(("p", "Eine Vertragsstrafe wird nicht vereinbart.", True))

B.append(("h", "13. Sonstiges"))
B.append(("p", "Vereinbarungen zu den technischen und organisatorischen Maßnahmen sowie "
    "Kontroll- und Prüfungsunterlagen (auch zu Subunternehmen) sind von beiden Vertragspartnern "
    "für ihre Geltungsdauer und anschließend noch für drei volle Kalenderjahre aufzubewahren."))
B.append(("p", "Für Nebenabreden ist grundsätzlich die Schriftform oder ein dokumentiertes "
    "elektronisches Format erforderlich."))
B.append(("p", "Sollte das Eigentum oder die zu verarbeitenden personenbezogenen Daten des "
    "Auftraggebers beim Auftragnehmer durch Maßnahmen Dritter (etwa durch Pfändung oder "
    "Beschlagnahme), durch ein Insolvenz- oder Vergleichsverfahren oder durch sonstige "
    "Ereignisse gefährdet werden, so hat der Auftragnehmer den Auftraggeber unverzüglich zu "
    "verständigen."))
B.append(("p", "Die Einrede des Zurückbehaltungsrechts i. S. v. § 273 BGB wird hinsichtlich der "
    "für den Auftraggeber verarbeiteten Daten und der zugehörigen Datenträger ausgeschlossen."))
B.append(("p", "Sollten einzelne Teile dieser Vereinbarung unwirksam sein, so berührt dies die "
    "Wirksamkeit der Vereinbarung im Übrigen nicht."))

B.append(("h", "14. Vertragsübernahme bei Gewerbeanmeldung"))
B.append(("p", "Der Auftragnehmer beabsichtigt, ein Gewerbe zum Betrieb der SchulSaniApp "
    "anzumelden. Soweit das Familiengericht Hamburg die hierfür erforderliche Genehmigung "
    "zum selbständigen Betrieb eines Erwerbsgeschäfts nach §§ 112, 113 BGB erteilt, kann "
    "die Vertragsposition des Auftragnehmers aus diesem Vertrag auf den Gewerbetreibenden "
    "(Viktor Gnjatić) übergehen."))
B.append(("p", "Die Übernahme erfolgt durch Vereinbarung zwischen Auftragnehmer und Übernehmer "
    "gemäß § 415 BGB mit Zustimmung des Auftraggebers. Der Auftraggeber erklärt sich "
    "bereit, einer solchen Vertragsübernahme zuzustimmen, sofern der Übernehmer "
    "schriftlich bestätigt, die Pflichten aus diesem Vertrag vollständig zu übernehmen und "
    "die datenschutzrechtlichen Anforderungen einzuhalten."))
B.append(("p", "Mit Wirksamwerden der Vertragsübernahme tritt der Übernehmer in alle Rechte und "
    "Pflichten des Auftragnehmers ein; die Verantwortlichkeit für die Einhaltung der "
    "Pflichten aus diesem Vertrag geht auf ihn über."))

B.append(("p", f"Datum: {__import__('datetime').date.today().strftime('%d.%m.%Y')}"))
B.append(("h", "Unterschriften"))
B.append(("p", "Auftraggeber (Gymnasium Blankenese):", True))
B.append(("p", "____________________________"))
B.append(("p", "Michael Koops, Schulleiter"))
B.append(("p", "Auftragnehmer:", True))
B.append(("p", "____________________________"))
B.append(("p", "Kremena Teofilova Todorova"))

# --------------------------------------------------------------------------
# DOCX erzeugen (minimales WordprocessingML, nur Standardbibliothek)
# --------------------------------------------------------------------------
body = []
for entry in B:
    kind, text = entry[0], entry[1]
    bold = len(entry) > 2 and entry[2]
    if kind == "h":
        body.append(heading(text))
    else:
        body.append(p(text, bold=bold))

document_xml = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    "<w:body>"
    + "".join(body)
    + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" '
    'w:bottom="1134" w:left="1134" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>'
    "</w:body></w:document>"
)

content_types = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="xml" ContentType="application/xml"/>'
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    "</Types>"
)

rels = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    "</Relationships>"
)

with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", content_types)
    z.writestr("_rels/.rels", rels)
    z.writestr("word/document.xml", document_xml)

print(f"OK: {OUT}")
