# Geschütztes Hetzner-Staging

**Status:** Vorbereitung; noch nicht auf dem Server ausgeführt. Vercel bleibt Production. Jeder Serverzugriff und das tatsächliche Staging-Deployment benötigen eine separate Freigabe.

## Grenzen und Voraussetzungen

- Vor der ersten Verbindung den SSH-Host-Fingerprint über einen unabhängigen vertrauenswürdigen Kanal bestätigen und einen funktionierenden Notfallzugang testen. Die vorhandene Termius-Key-Sicherung einschließlich Wiederherstellung testen. Bei Unsicherheit anhalten.
- Serverangaben, `anna`-Zugang und sudo wurden von der Projektinhaberin gemeldet, aber hier nicht unabhängig geprüft.
- Staging verwendet ausschließlich `127.0.0.1:8443` auf dem Server, einen Termius-SSH-Tunnel, HTTPS und zusätzlich Nginx Basic Authentication. Kein öffentlicher Staging-Port, keine DNS- oder Firewalländerung. Andere lokale Serverbenutzer könnten den Loopback-Port erreichen; das Passwort bleibt erforderlich.
- Testname: `staging.annafilippi.studio:8443`. Er wird hier **nicht** in DNS eingerichtet. Alle Antworten tragen `noindex, nofollow, noarchive` und `no-store`. Der Browser muss den selbstsignierten Staging-Zertifikat-Leaf ausdrücklich vertrauen oder `curl --cacert` verwenden; keine pauschale TLS-Abschaltung.
- Node läuft als `anna-staging` über einen getrennten Unix-Socket. `RestrictAddressFamilies=AF_UNIX` sperrt Netzwerkverbindungen des Dienstes; keine Supabase-, Redis- oder Resend-Werte eintragen. Kontakt, Bewertungen und Analytics-Anmeldung bleiben geschlossen. Die öffentlichen Rechtstext-Seiten können im Browser das externe Kanzlei-Snippet abrufen; keine externen Produktionslinks oder Formulare für Schreibtests verwenden.
- Staging ist damit **Build-/Routing-Staging**, kein funktionales Analytics- oder Mail-Staging. Für spätere Integrationstests sind getrennte Testdienste, eine geänderte Netzwerkfreigabe und eine gesonderte Freigabe erforderlich.

## 1. Artefakt erstellen – ohne Serverbuild

Der Workflow [hetzner-staging-artifact.yml](../../../.github/workflows/hetzner-staging-artifact.yml) baut mit Node 24.23.0 und leeren `VITE_SUPABASE_*`-Variablen, führt Tests aus und erzeugt ein Archiv, Prüfsumme, `COMMIT` und `TARGET=staging-no-backends`. Er deployt nichts. Der aktuelle Branch und seine Änderungen sind **nicht committed oder gepusht**; GitHub Actions kann deshalb erst nach ausdrücklich freigegebenem Commit/Push genau diesen Stand bauen. Alternativ einen nachvollziehbar identifizierten, sauberen lokalen Build nach separater Vereinbarung erstellen.

Nach einem erfolgreichen Workflow das Artefakt aus dem erwarteten Repository und Run herunterladen. Vollständige Commit-ID und SHA-256 unabhängig mit dem vertrauenswürdigen Workflow-Ergebnis abgleichen; die neben dem Archiv liegende Prüfsumme allein ist keine Signatur. Keine Umgebungsdateien oder Secrets hinzufügen. Actions-Nutzung und Speicherlimits vorab prüfen; keine kostenpflichtige Option aktivieren.

## 2. SFTP und einmalige Server-Vorbereitung

Erst nach den Freigaben und der Host-Verifizierung:

1. In Termius per SFTP einen neuen privaten Eingangsordner unter dem Home-Verzeichnis von `anna` anlegen. Das Archiv und dessen Prüfsumme sowie diese vier Dateien dorthin übertragen: `setup-staging.py`, `anna-staging.service`, `nginx.conf`, `anna-staging-proxy.conf`. Übertragene Dateiprüfsummen mit der geprüften lokalen Quelle vergleichen. Keine Private Keys übertragen.
2. Read-only prüfen: `/usr/bin/node --version` muss Node 24 ausgeben; `python3`, `openssl`, `htpasswd`, `nginx`, `systemctl` und `systemd-analyze` müssen vorhanden sein. Fehlende Programme nicht ungeprüft installieren. Bestehende Sites, Ports (`ss -ltn`), Speicher und `/srv/anna-studio-staging`, `/etc/anna-studio-staging`, `anna-staging` sowie die Zielnamen in systemd/Nginx prüfen. Bei Konflikten abbrechen; andere Sites nicht ändern.
3. Die Setup-Dateien aus dem überprüften Eingang in einen **neu angelegten**, nur Root beschreibbaren Ordner `/etc/anna-studio-staging/installer` kopieren. Verzeichnis `root:root` mit `0700`, Dateien `root:root` mit `0644`; vorhandene andere Dateien nicht überschreiben. Das Skript verlangt Root-Eigentum an den drei Vorlagen.
4. `/etc/anna-studio-staging` als `root:www-data` mit `0750`, darin `tls` als `root:root` mit `0700` anlegen. Nur wenn die Pfade neu sind bzw. die bestehenden Rechte geprüft und freigegeben wurden.
5. In `tls` ein **nur für Staging** gültiges selbstsigniertes Zertifikat mit SAN `DNS:staging.annafilippi.studio` erzeugen; den TLS-Privatschlüssel direkt auf dem Server erzeugen, `root:root`/`0600`, niemals ausgeben oder übertragen. Das Skript prüft Ablauf, Hostname und Zusammengehörigkeit von Zertifikat und Schlüssel. Beispielsweise nach Prüfung, dass beide Dateien noch nicht existieren:

   ```sh
   sudo openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
     -subj '/CN=staging.annafilippi.studio' \
     -addext 'subjectAltName=DNS:staging.annafilippi.studio' \
     -keyout /etc/anna-studio-staging/tls/privkey.pem \
     -out /etc/anna-studio-staging/tls/fullchain.pem
   sudo chmod 600 /etc/anna-studio-staging/tls/privkey.pem
   ```

6. Nur wenn noch keine `htpasswd`-Datei existiert: `sudo htpasswd -cB /etc/anna-studio-staging/htpasswd staging` ausführen und ein starkes Passwort **interaktiv im Terminal** eingeben. Danach `root:www-data` und `0640` setzen. `-c` überschreibt bestehende Dateien: bei vorhandener Datei abbrechen, nicht ausführen. Passwort nicht im Chat, in Befehlsargumenten oder Logs ablegen.
7. Nur das **öffentliche Zertifikat** zur lokalen TLS-Prüfung bereitstellen. Seinen SHA-256-Fingerprint über die bereits unabhängig verifizierte SSH-Verbindung mit dem lokal übertragenen Zertifikat vergleichen. Niemals den privaten TLS- oder SSH-Schlüssel kopieren.

## 3. Setup und Aktivierung – erst nach Freigabe

Das Skript wird bewusst nicht selbst aktiviert. Im verifizierten Serverterminal:

```sh
sudo python3 /etc/anna-studio-staging/installer/setup-staging.py \
  /home/anna/anna-staging-inbox/anna-staging-release.tar.gz \
  '<GEPRUEFTER_SHA256>' '<VOLLSTAENDIGE_COMMIT_ID>' \
  --confirm-prerequisites
```

Platzhalter durch die **unabhängig geprüften, nicht geheimen** Werte ersetzen. Der Bestätigungsschalter bezeugt Freigabe, Host-Fingerprint und getesteten Notfallzugang; er ersetzt diese Prüfungen nicht.

Das Skript prüft Zertifikat, Passwortdatei, Node-24-Pfad, Archiv-Hash, Commit, Zielmarker, Archivpfade und Größenlimit. Es erstellt nur isolierte Staging-Pfade, den Dienstbenutzer und drei Vorlagen. Es überschreibt keine abweichenden bestehenden Vorlagen oder Releases, führt keine Builds aus und startet/aktiviert nichts. Ein identischer erneuter Aufruf ist zulässig; ein anderes aktives Release erfordert ein bewusstes Wechselverfahren. Bei Abbruch können bereits erstellte **Staging-**Verzeichnisse oder ein ungenutztes Release verbleiben; nicht pauschal löschen.

Danach:

1. `sudo systemd-analyze verify /etc/systemd/system/anna-staging.service` und die **vollständige** bestehende Nginx-Konfiguration prüfen. Sicherstellen, dass `127.0.0.1:8443` frei ist und keine andere Site beeinträchtigt wird.
2. Nur wenn `/etc/nginx/sites-enabled/anna-staging` nicht existiert, den Symlink auf `/etc/nginx/sites-available/anna-staging` setzen. `sudo nginx -t` ausführen. Bei Fehler keine Reload-Aktion ausführen; nur den eben selbst erstellten Symlink nach Prüfung wieder entfernen.
3. `sudo systemctl daemon-reload`, `sudo systemctl start anna-staging` und nach erneut erfolgreichem `sudo nginx -t` ein `sudo systemctl reload nginx` ausführen. Kein `enable`, keine Production-Site ändern. Status und Journal nur ohne Geheimnisse prüfen.
4. In Termius **Local Port Forwarding** konfigurieren: lokaler Host `127.0.0.1`, lokaler Port `8443` → Serverhost `127.0.0.1`, Serverport `8443`. Beide Enden dürfen keinen anderen Dienst auf diesem Port verwenden.
5. Über den Tunnel ohne DNS-Änderung testen. `--user staging` fragt das Passwort interaktiv ab; den heruntergeladenen öffentlichen Zertifikatpfad lokal ersetzen:

   ```sh
   curl --cacert /PFAD/ZUM/STAGING-ZERTIFIKAT.pem \
     --resolve staging.annafilippi.studio:8443:127.0.0.1 \
     --user staging -I https://staging.annafilippi.studio:8443/
   ```

   Ohne Credentials muss `401` erscheinen; mit Credentials `200`, `X-Robots-Tag: noindex` und `Cache-Control: no-store`. `/admin/analytics` muss zum geschützten Login umleiten, `/admin.html` 404 liefern; `/api/admin/session` und Bewertungen bleiben ohne Testbackend 503. Ein Browser benötigt dieselbe lokale Namensauflösung und ausdrückliches Vertrauen für **dieses** Zertifikat; eine spätere Änderung der lokalen Hosts-Datei erfordert eigene Zustimmung und muss danach rückgängig gemacht werden.

## Backup, Restore und Rollback

- Vor Änderungen an vorhandenen Serverdateien den bestehenden Zustand und ein geprüftes, verschlüsseltes Backup außerhalb des Servers sicherstellen. Dieses Setup darf bei bereits abweichenden Staging-Dateien nicht darüberinstallieren.
- Archive, Prüfsummen, Commit-ID und root-eigene Konfigurationsvorlagen getrennt vom Server sichern. Zertifikats-/Passwortmaterial nur bei Bedarf verschlüsselt und zugriffsbeschränkt separat sichern; ein Restore muss isoliert getestet werden. Backups der Supabase-/Redis-/Resend-Dienste sind davon unabhängig.
- Für ein Staging-Rollback nach Freigabe nur auf ein bereits geprüftes früheres Verzeichnis unter `/srv/anna-studio-staging/releases/` wechseln, Symlink atomar ersetzen, Dienst neu starten und erneut über den Tunnel testen. Das Setup-Skript schaltet nicht zwischen Versionen um. Bei Fehler Staging stoppen; Vercel und DNS bleiben unverändert.
- `journalctl -u anna-staging`, Prozessstatus, lokalen Socket, Zertifikatsablauf, CPU/RAM/Swap und freien Speicher überwachen. Zugriffsdaten, Cookies und Anfrageinhalte nicht protokollieren. Nach Tests Tunnel schließen; Staging bei Nichtgebrauch stoppen.

## Lokal bestätigter Stand

| Prüfung | Ergebnis |
|---|---|
| Aktueller `npm test` einschließlich Production- und Server-Build | 136 bestanden, 0 fehlgeschlagen, 3 optionale Tests übersprungen. |
| Typecheck, ESLint, `git diff --check` | Bestanden. |
| Setup-Unit-Tests | 4/4 bestanden: Wiederholung, Prüfsummen, Archivpfade/Links, Target und Konflikte. |
| Nginx-/Node-Integration, separat mit Docker | 2/2 bestanden, einschließlich TLS, Basic Auth, noindex/no-store, Admin-Schutz und `nginx -t`. Im Staging-Test wurde nur die temporäre Testkopie für die Docker-Portweiterleitung angepasst; die bereitgestellte Konfiguration bindet ausschließlich an Loopback. |
| Setup in einem temporären Ubuntu-26.04-Container | Zweimal erfolgreich ausgeführt; `systemd-analyze verify` und `nginx -t` erfolgreich. Die Node-Versionsprüfung verwendete dabei einen Teststub; ein echter systemd-Dienststart wurde nicht getestet. |

Der echte lokale Faktorentzug und 43/43 pgTAP-Assertions wurden bereits in Phase 2 bestanden und für diese Vorbereitung nicht erneut ausgeführt. GitHub Actions, echter Server, Staging-Zertifikat, Dienststart, Firewall und Ressourcenverbrauch sind noch nicht verifiziert. Die Workflow-Actions sind nicht auf Commit-Hashes gepinnt; normalisierte Archivmetadaten garantieren keine byte-identischen Builds über unterschiedliche Runner hinweg. Zum Abschluss liefen keine Docker-Container. Keine Serververbindung, keine Cloud-/DNS-Änderung, kein Deployment, Commit oder Push.

Die Integrationstests entfernen ihre Container ausdrücklich vor dem Volume. Auch bei einem Aufräumfehler werden die übrigen Ressourcen und das temporäre Verzeichnis bereinigt; Fehler werden gemeldet.
