# SSH-Umzug zum Netcup-Server (Wien)

Vorbereitet im Rahmen der Gauntlet-Forge-Runde (Paket A3 / B2, 22.08.2026).

## Was hier liegt

- `id_ed25519_schulsani_netcup` — **privater Schlüssel (NIE committen, NIE teilen)**
- `id_ed25519_schulsani_netcup.pub` — öffentlicher Schlüssel (kann auf den Server)

Der private Schlüssel ist passwortlos erzeugt (Bequemlichkeit für Systemd-Timer/Backup-Jobs).
Wer ihn braucht: nur der Betreiber (Viktor Gnjatić als Weisungsempfänger) bzw. nach
Gewerbegründung der Betreiber. **Aufbewahrung:** zusätzlich verschlüsselt sichern
(z. B. Passwort-Manager oder GPG-verschlüsselte Kopie) — ohne ihn ist kein Serverzugriff möglich.

## Schritte beim Umzug

1. Netcup-Server (VPS/Root-Server, Rechenzentrum Wien) bestellen/einrichten — EU/EWR,
   kein Drittlandtransfer (Eintrag in AVV Anlage 2 ist Netcup GmbH, Wien).
2. Öffentlichen Schlüssel auf dem Server hinterlegen:
   ```sh
   # Auf dem Server (als Ziel-User, z. B. deploy):
   mkdir -p ~/.ssh && chmod 700 ~/.ssh
   echo "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIChp5h8jvaLvf9n+NrQu06v4jaXeWgVS19nkJ79itQ4f schulsaniapp-netcup-umzug" >> ~/.ssh/authorized_keys
   chmod 600 ~/.ssh/authorized_keys
   ```
3. Verbindung testen:
   ```sh
   ssh -i ops/ssh/id_ed25519_schulsani_netcup deploy@<server-ip>
   ```
4. SSH-Config (`~/.ssh/config`) für dauerhafte Nutzung:
   ```
   Host schulsani-netcup
     HostName <server-ip>
     User deploy
     IdentityFile ~/path/to/ops/ssh/id_ed25519_schulsani_netcup
     ServerAliveInterval 30
   ```
5. Datenbank/App migrieren (Dump → Restore, siehe `ops/backup/README.md`), DNS umstellen,
   TLS erneuern, Monitoring (Paket A4) anbinden.

## Sicherheitsregeln

- Privater Schlüssel gehört **nicht** ins Git-Repo (`.gitignore` deckt `ops/ssh/` ab? —
  prüfen: `git check-ignore ops/ssh/id_ed25519_schulsani_netcup`).
- Key-Passwortlos = nur auf Servern mit restriktiver Firewall + fail2ban o. Ä. verwenden.
- Bei Verdacht auf Kompromittierung: Key sofort widerrufen und neu erzeugen.
