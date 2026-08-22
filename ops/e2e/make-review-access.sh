#!/usr/bin/env bash
# M9 — Frischen Review-Zugang fuer den Store-Review vorbereiten.
#
# Die Registrierung laeuft durch die App selbst (Passwort-Proof mit libsodium,
# E-Mail-Bestaetigung ueber SMTP) — das kann kein Shell-Skript nachbauen. Dieses
# Skript erzeugt deshalb die frischen Zugangsdaten, druckt die Schritte und den
# fertigen Review-Notes-Text.
#
# Ablauf:
#   1. Dieses Skript ausfuehren → generiert E-Mail + Passwort
#   2. Auf der Demo-Instanz (https://demo.schulsaniapp.com) mit der generierten
#      E-Mail registrieren und bestaetigen
#   3. Testdaten anlegen (siehe Checkliste unten)
#   4. Zugangsdaten in die Review Notes uebernehmen
set -euo pipefail

DEMO_DOMAIN="${1:-demo.schulsaniapp.com}"
STAMP="$(date +%Y%m%d)"
EMAIL="review${STAMP}@schulsaniapp-test.de"
# Passwort: 16 Zeichen, Klein/Gross/Ziffer/Sonderzeichen — erfuellt die
# Passwort-Policy der App.
PASSWORD="$(openssl rand -base64 12 | tr -d '/+=' | head -c 16)Qa1!"

cat <<EOF
============================================================
 FRISCHER REVIEW-ZUGANG (M9) — Stand: $(date +%F)
============================================================

Demo-Instanz : https://$DEMO_DOMAIN
E-Mail       : $EMAIL
Passwort     : $PASSWORD
Rolle        : Schulsanitaeter:in (Standard)

Naechste Schritte:
1. Oeffne https://$DEMO_DOMAIN und registriere dich mit diesen Daten
   (Schul-Code: siehe Demo-Instanz-Konfiguration).
2. Bestaetige die E-Mail an $EMAIL (Postfach der Demo-Instanz).
3. Lege Testdaten an (Checkliste unten).
4. Trage die Zugangsdaten in die Review Notes ein (Text unten).

CHECKLISTE TESTDATEN (fuer den Reviewer):
  [ ] Ein Einsatz anlegen ("Sturz auf dem Schulhof", Ort, Prioritaet)
  [ ] Einsatz annehmen und Einsatzprotokoll ausfuellen + abschliessen
  [ ] Einen Protokoll-Entwurf speichern (Autosave pruefbar)
  [ ] Abwesenheit beantragen
  [ ] Neuigkeit lesen / markieren
  [ ] Konto in Einstellungen -> "Konto loeschen" entfernen (am Ende!)

REVIEW NOTES (Copy-Paste):
----------------------------------------
Die App ist fuer Schulsanitaetsdienste an Schulen. Jede Schule ist eine
eigene Instanz; der Zugang laeuft ueber die Schule (Schul-Code + Freischaltung).

Demo-Zugang fuer den Review:
- Instanz: https://$DEMO_DOMAIN
- E-Mail: $EMAIL
- Passwort: $PASSWORD
- Schul-Code: [Demo-Instanz-Code eintragen]

Hinweise:
- Einsatzprotokolle sind Ende-zu-Ende verschluesselt; Inhalte sind
  serverseitig nie lesbar.
- Konten lassen sich in Einstellungen -> "Konto loeschen" selbst entfernen.
- Keine In-App-Kaeufe; die Schule schliesst den Vertrag ausserhalb des Stores.
- Keine Werbung, keine Tracker.
----------------------------------------
EOF

echo "Zugangsdaten auch gespeichert in: /tmp/schulsani-review-$STAMP.txt"
cat <<EOF > "/tmp/schulsani-review-$STAMP.txt"
EMAIL=$EMAIL
PASSWORD=$PASSWORD
DOMAIN=https://$DEMO_DOMAIN
EOF
chmod 600 "/tmp/schulsani-review-$STAMP.txt"
