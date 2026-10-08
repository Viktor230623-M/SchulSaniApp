# Commit map: message-only cleanup before the first push (2026-10-07)

Removed "Co-Authored-By" trailers from the 25 stabilization commits; all 95 commits on top of main@9dec65c were
rebuilt with identical trees, authors and dates. SHAs quoted in older docs refer to the left column.

| old | new | subject |
|---|---|---|
| 0591b23 | ca9a270 | docs(handoff): stabilisierungs-handoff anlegen |
| 419f521 | fb663a8 | fix(security): patientendaten in einsatz-antworten nur mit berechtigung |
| 496b12a | 12be603 | docs(handoff): meilenstein 1 patientendaten |
| 591db18 | 990ffad | fix(auth): rollenvergabe nur innerhalb der eigenen rechte |
| 1135257 | 3b60ed6 | docs(handoff): meilenstein 2 rollenvergabe |
| 1918e6e | 7bbf87b | chore(deps): sicherheitsmeldungen der abhaengigkeiten beheben |
| 0b851df | 7572027 | docs(handoff): meilenstein 3a abhaengigkeiten |
| 5c1e5cc | 47c995f | docs(datenschutz): oeffentliche kontoloeschungs-seite ergaenzen |
| 7e3af5e | cf99a44 | fix(compliance): pruefskripte auf den aktuellen stand bringen |
| 150a600 | 6b0d8ef | docs(handoff): meilenstein 3b compliance |
| 57ffef4 | 50c68b5 | chore(build): generierten static-build nicht mehr versionieren |
| cc3492f | bc010fa | docs(handoff): meilenstein 3 verify gruen |
| 4ab318c | 574d41f | fix(missions): einsatz-annahme atomar machen |
| 10cc87a | e304e7d | docs(handoff): meilenstein 4 annahme-race |
| d5376c9 | 2689032 | test(auth): antwortinhalte sensibler lese-endpunkte pruefen |
| 51cf102 | f1ba0a1 | docs(handoff): meilenstein 5 antwortinhalte |
| 0bdcbba | ddbee22 | fix(auth): /auth/params verraet keine konten mehr |
| 643fe47 | 2c13b1c | docs(handoff): meilenstein 6 params-aufzaehlung |
| bde28f2 | 1ee0994 | fix(loa): eigenen antrag nur mit loa.self_approve genehmigen |
| 0edd344 | 7ffe7da | docs(handoff): meilenstein 7 loa-selbstgenehmigung |
| 9d54064 | e93fd3f | fix(api): healthz ohne require im esm-modul |
| b6ac8fc | 2c131fa | test(api): healthz-fehlerzweig mit simuliertem db-ausfall pruefen |
| 21fa194 | dfc6a15 | docs(handoff): meilenstein 8 healthz |
| 1476969 | bcd8839 | docs(handoff): beispielzeile im log loest secret-scan nicht mehr aus |
| f2bf4c5 | 6dc7b73 | docs: ergebnisbericht und abschliessender handoff der audit-stabilisierung |
| 6512a77 | 0de3097 | docs(product): v2-vereinfachung spezifizieren und recherche festhalten |
| b4089cd | 3650c4a | feat(domain): gemeinsames paket fuer rechtekatalog, rollenvorlagen und berichtsschema v2 |
| 81d0d8c | 972f951 | feat(roles): mandantenrollen, eigentum als kontomerkmal und vergaberegeln v2 |
| 0f62120 | 4d592fe | chore(install): erstes konto als eigentuemer mit rolle leitung anlegen |
| c60a164 | 83d5440 | feat(app): sichtbarkeit nach rechten statt rollennamen, schichtkandidaten vom server |
| 51a4ece | e0ac01e | docs(handoff): s0 und s1 abgeschlossen |
| 8757f0e | c953d18 | feat(app): navigation v2 mit tabs nach rechten und verwaltungsbereich |
| fe0fc19 | 670d661 | docs(handoff): s2 navigation, naechste schritte |
| a9f02a1 | 558c224 | fix(app): versteckte tabs im web ausblenden und per deep link umleiten |
| 51ad4a5 | d14215a | docs(roles): katalog-endpunkt wie implementiert beschreiben |
| 9af89d2 | 0cf9f4c | docs(handoff): s2 abgeschlossen und verifiziert |
| e487f04 | a732606 | docs(product): entscheidungen d1 bis d5 festhalten, berichtsschutz und altdatenplan |
| df372d4 | 6af6c5f | feat(db): migration 0029 einsatz v2 mit zeitpunkten, abschlussentscheidung und indizes |
| dfb87b4 | b9932cd | feat(api): einsatzablauf v2 mit vor ort, abschluss nach entscheidung und sichtbarkeit nach rechten |
| 2991494 | 6b097fe | feat(app): einsatzkarte v2 mit vor ort, abschlussfrage und bericht fehlt |
| bd063d8 | bb88316 | docs(handoff): s3 einsatz v2 abgeschlossen |
| 99feca7 | d5f8191 | feat(db): migration 0030 bericht v2 mit dokumentationsschutz, archiv und vitalwerten |
| 625d566 | 82b779e | feat(api): berichte mit ereignisbezug schuetzen, archivieren und begruendet verwerfen |
| 344b620 | bd42889 | feat(app): einsatzort im verschluesselten berichtsinhalt |
| 291b498 | 7182d97 | docs(product): ort im chiffrat, aufbewahrung nach erfassungsjahr |
| 07c79f0 | c72385f | docs(handoff): s4 berichts-backend abgeschlossen |
| 92ba343 | 01dc757 | feat(app): berichtseditor v2 mit abschnitten, pflichtangaben und abschlusspruefung |
| ac657f3 | 13adc31 | feat(app): pdf aus dem v2-inhalt mit zeilenumbruch und folgeseiten |
| dc22df7 | 7ad4905 | docs(handoff): s5 berichtsoberflaeche abgeschlossen |
| d652542 | ca0ec0c | test(api): archivtest ausserhalb der loeschfristen paralleler aufbewahrungstests |
| 380e218 | dae17d3 | feat(app): rollen nach bereichen und stufen, duplizieren, deaktivieren, loeschen mit uebertragung |
| d14aea3 | d7218d8 | feat(app): verwaltung mit mitgliedern und berichtseinstellungen, einstellungen nur noch persoenlich |
| 360f0bf | f926407 | docs(handoff): s6 verwaltung abgeschlossen |
| 1d0f706 | 73d817a | refactor(api): maschinelle uebersetzung entfernen |
| 87a011e | 6b7d4c9 | refactor(app): eigenes aktivitaetsprotokoll entfernen |
| 4679959 | fbc9b9d | refactor(app): erscheinungsbild auf system, hell und dunkel reduzieren |
| 02fa819 | f62e2f0 | refactor(app): profilbild entfernen |
| e246d0b | 287a961 | refactor(app): widerspruch gegen abwesenheiten durch erneuten antrag ersetzen |
| 82cc15f | 5ae14f9 | chore(app): reste der alten tabs abwesenheit und meldungen entfernen |
| 4f0dea7 | f6a988b | fix(app): systemfarbschema-effekt gibt kein promise mehr als aufraeumfunktion zurueck |
| 8f1ca18 | 4f3dd6a | docs(handoff): s7 konsolidierung abgeschlossen |
| 53ee7ad | 42739f2 | feat(db): migration 0031 entfernt ungebundene rollenzeilen und verlangt eine schule |
| b09e77e | dc77d86 | chore: ungenutzte generierte pakete api-client-react und api-spec entfernen |
| dcbab8c | a8cec7e | chore: alte skriptversionen, fremdes agenten-tooling und veraltete audits aufraeumen |
| 425ae5d | 2b88105 | docs(handoff): s8 altlasten abgeschlossen |
| a67d993 | bb62f8b | fix(api): kontoloeschung trennt auch abschluss, archiv und verwerfungsprotokoll vom konto |
| 6f60b5d | 5e14a6c | docs(product): d5 kontoloeschungsseite gegen implementierung pruefen |
| 8b4e92c | 61bb8d5 | chore(app): bericht statt protokoll in den deutschen texten |
| a675fac | 5299890 | docs(handoff): stand nach unterbrochener sitzung wiederhergestellt |
| fec9cae | 1458e30 | fix(app): ladefehler in der verwaltung nicht als leere liste zeigen |
| 0ae63ad | dfea6ab | fix(app): bedienelemente nur mit symbol bekommen eine beschriftung fuer screenreader |
| e703572 | 8147a0b | feat(app): lesende berichtsansicht laesst leere abschnitte weg |
| 8d5a36e | d473c9d | fix(app): neuer bericht zu einem einsatz zeigt sofort den einsatztitel |
| bc7af87 | 7097164 | feat(app): englischer rollenname in der verwaltung bearbeitbar |
| 01cc331 | 04e6e4c | fix(app): einsatzzaehler im web nicht mehr ueber die ganze breite gezogen |
| ab0eec1 | 4337ebb | chore(app): tippfehler bei freigeschalteten konten |
| 21bcd75 | 3f0c4e6 | test(api): auth-params-test meldet status und rohtext bei fehlschlag |
| b544652 | aadb1fc | fix(app): pdf-export behaelt zeilenumbrueche und ersetzt sonderzeichen sinngemaess |
| 43cde75 | 85999fb | docs(handoff): s9 politur abgeschlossen |
| bc8b1df | 425d70e | fix(app): abmelden warnt vor ungespeichertem bericht auf dem geraet |
| 2c94f53 | ea62a34 | docs(datenschutz): entwuerfe mit und ohne ereignisbezug getrennt (d1) |
| b3896b1 | e886745 | fix(api): letzter eigentuemer kann sein konto nicht ohne uebertragung loeschen |
| efc5778 | 09e2aee | docs(datenschutz): export vor loeschung im loeschkonzept praezisiert |
| ae0b2a3 | c0c3af4 | docs(landing): kontoloeschung und datenschutz an die umsetzung angepasst (d5) |
| 77ec849 | 2cbd7a3 | feat(api): helferauswahl fuer berichte mit reduziertem mitgliederdatensatz |
| 9e5382f | bc64d7c | feat(app): helfer im bericht aus dem team auswaehlen |
| 80efb8e | d3518bb | fix(app): entfernte helfer verlieren beim speichern den lesezugriff |
| efdd143 | 0d20ad3 | test(api): typfehler im helferauswahl-test |
| 48a9976 | d42ca63 | docs(landing): ueberschrift loeschumfang wie von der pruefung erwartet |
| dbca1b0 | 74a0871 | fix(app): fehlende beschriftungen fuer ueberwachung und notruf im bericht |
| d9eb3c8 | 48c3dcf | docs(product): v2-release-bereitschaft und handoff nach den owner-entscheidungen |
| ff10929 | e08c514 | docs(product): pre-pr-pruefung v2 mit pr-basis, versions- und standortbefund |
| 2e151c4 | a695018 | docs: serverstandort einheitlich wien |
| 48c5bc6 | 14168a3 | docs(product): standortkonflikt als geklaert vermerkt |
| 732ed41 | e1fcfaf | docs(datenschutz): anschrift der netcup gmbh in karlsruhe statt kaiserslautern |
