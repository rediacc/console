---
title: MCP-Tool-Referenz
description: Jedes Tool, das die Rediacc-MCP-Server anbieten, mit Beschreibung und der Angabe, ob es destruktiv ist, sowie Beispielgespräche mit Agenten.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 35
language: de
sourceHash: "29e1f8d19087e3c9"
sourceCommit: "dd7415b5bdfc94599c856345b9e87ba49d1dae92"
---

Beide MCP-Server beziehen ihre Tools aus einer gemeinsamen Registry. Der Remote-Server bietet jedes Tool außer den rein lokalen an, der lokale Server bietet alle an. Ein destruktives Tool ändert oder löscht Daten. Bei einem Grand-Repository bittet der lokale Server zuerst den Menschen um Bestätigung. Der Remote-Server holt die Freigabe des Menschen im Portal ein, wo das eingeschaltet ist, und nennt sonst den Befehl, den der Mensch ausführen kann. Ein Nur-Lesen-Grant blendet destruktive Tools vollständig aus.

## Beispielgespräche

- **Maschine prüfen.** „Wie ist der Status der Produktionsmaschine?“ Der Agent ruft `machine_status` auf und erhält Verbindungsdetails, Container, Dienste, Repositories und Ressourcennutzung.
- **Bereitstellen.** „Stelle gitlab auf der Staging-Maschine bereit.“ Der Agent ruft `repo_up` mit den Namen von Repository und Maschine auf.
- **Einen langen Job verfolgen.** „Stelle das Backup von nextcloud von letzter Nacht wieder her.“ Der Agent ruft `backup_restore` auf, dann `job_wait` (bis zu 50 Sekunden pro Aufruf) und `job_logs`, bis der Job beendet ist.
- **Debuggen.** „Das Repository nextcloud ist langsam.“ Der Agent ruft `machine_health`, `machine_containers` und `repo_logs` auf und schlägt dann eine Lösung vor.

## Remote- und lokale Tools

<!-- >>> translated-table: mcp-tools -->

| Tool | Destruktiv | Beschreibung |
|---|---|---|
| `advisory_check` | nein | Die Sonde eines Hinweises über jeden laufenden Container der genannten Repositories ausführen (über alle Repositories der Konfiguration, wenn keines genannt ist) und je Container ein Urteil ausgeben: `exposed`, `vulnerable-unreachable`, `unaffected` oder `unknown`. |
| `advisory_list` | nein | Die kuratierten Hinweise aus dem signierten Feed des Kontoservers und aus den mit rdc advisory import importierten Feed-Dateien auflisten. |
| `advisory_show` | nein | Einen kuratierten Hinweis anzeigen: Schweregrad, KEV-Kennzeichen, Quell-IDs, Komponenten, die Sondenspezifikation und ihre Veröffentlichung. |
| `backup_browse` | nein | Die Dateien auflisten, die ein Repository enthält. |
| `backup_cancel` | nein | Ein laufendes Backup auf einer Remote-Maschine abbrechen. |
| `backup_check` | nein | Prüfen, dass sich der neueste Snapshot dieses Repositorys von seiner Maschine mit der Passphrase öffnen lässt, indem eine Datei wiederhergestellt wird. |
| `backup_immutability_show` | nein | Das geltende Zeitfenster für verzögertes Löschen anzeigen. |
| `backup_list` | nein | Backup-Artefakte auf einer Maschine auflisten. |
| `backup_manifests` | nein | Die auf dem Server erfassten Backup-Snapshot-Manifeste auflisten, jedes mit dem Repository und der Maschine, von denen es stammt. |
| `backup_reconcile` | ja | Das Ledger der gespeicherten Bytes eines Repositorys auf den Stand des Speichers zurücksetzen (löscht nie Backup-Daten). |
| `backup_repair` | ja | Backup-Daten, die der Speicher verloren hat oder fehlerhaft vorhält, von der Kopie dieser Maschine aus neu hochladen. |
| `backup_restore` | ja | Ein Backup-Artefakt in ein aktives Repository umwandeln. |
| `backup_retention` | nein | Die Aufbewahrungsrichtlinie für Snapshots anzeigen, die der Server durchsetzt. |
| `backup_retention_preview` | nein | Anzeigen, welche Snapshots der nächste Bereinigungslauf löschen würde und wie viel Speicherplatz dadurch frei wird. |
| `backup_run` | nein | Ein Backup sofort ausführen. |
| `backup_snapshot` | nein | Einen Backup-Snapshot hochladen: beim ersten Mal alles, danach nur das, was sich geändert hat. |
| `backup_status` | nein | Backup-Status und Timer-Zustand auf einer Remote-Maschine anzeigen. |
| `backup_strategy_list` | nein | Alle Backup-Strategien auflisten. |
| `backup_strategy_show` | nein | Details einer Backup-Strategie anzeigen. |
| `backup_toc-key_sync` | ja | Den Listing-Schlüssel des Repositorys auf dessen Maschine installieren oder einen abweichenden ersetzen. |
| `backup_undelete` | nein | Das verzögerte Löschen eines Snapshots abbrechen, bevor es wirksam wird. |
| `backup_usage` | nein | Backup-Speicherkontingent, gespeicherte Bytes und Nutzung pro Repository anzeigen. |
| `backup_verify` | nein | Den Backup-Anker eines Repositorys gegen den Backup-Speicher verifizieren. |
| `blueprint_list` | nein | Die Apps auflisten, die installiert werden können, mit dem, was jede tut und braucht. |
| `blueprint_show` | nein | Anzeigen, was eine App braucht, welche Fragen sie stellt und welcher Befehl sie installiert. |
| `cluster_snapshot_list` | nein | Die Gruppen-Snapshots des Clusters auflisten. |
| `cluster_status` | nein | Alle Cluster auflisten oder mit einem Clusternamen die vollständige Konfiguration dieses Clusters anzeigen. |
| `config_access_list` | nein | Die Zugriffsschlüssel der Konfiguration auflisten. |
| `config_prune` | ja | Ballast aus der lokalen Konfigurationsdatei `~/.config/rediacc/<config>.json` entfernen. |
| `config_reconcile` | ja | Den lokalen Zustandsspeicher anhand dessen neu aufbauen, was die Maschine meldet. |
| `config_show` | nein | Details der aktuellen Konfiguration anzeigen. |
| `datastore_list` | nein | Benannte Datastores auflisten, wo sie eingebunden sind und was sie enthalten. |
| `datastore_snapshot_list` | nein | Die Snapshots eines Datastores auflisten. |
| `datastore_status` | nein | Einen Datastore anzeigen: Backend, Anbindung, Nutzung, Repositories und Snapshots. |
| `feedback_list` | nein | Die für diese Maschine sichtbaren Feedback-Berichte auflisten: ID, kurzer Fingerabdruck, Status und Daten. |
| `feedback_report` | nein | Einen Bericht aus dem neuesten fehlgeschlagenen Befehl (--last), einem aufgezeichneten Befehl (`--command <n>`) oder nur aus einer Nachricht erstellen, genau anzeigen, was gesendet würde, und nach Bestätigung senden. |
| `feedback_show` | nein | Einen Feedback-Bericht anhand seiner ID (oder eines eindeutigen Präfixes) mit Status, Anzahl der Vorkommen und Daten anzeigen. |
| `incident_status` | nein | Die Vorfälle der Organisation auflisten oder einen einzelnen mit Umfang, Zeitfenster, Maschinenschritten und den Fristuhren für Frühwarnung, Meldung und Abschlussbericht anzeigen. |
| `job_cancel` | ja | Einen laufenden losgelösten Job abbrechen. |
| `job_dismiss` | ja | Job-Tickets lokal aufgeben: Die offenen Schritte entfallen, und das Ticket erscheint nicht mehr. |
| `job_gc` | ja | Abgeschlossene Jobs und ihre Logs entfernen. |
| `job_list` | nein | Losgelöste Jobs auf einer Maschine auflisten, neueste zuerst. |
| `job_logs` | nein | Das Ereignisprotokoll eines losgelösten Jobs wiedergeben oder live verfolgen. |
| `job_status` | nein | Den Status eines losgelösten Jobs anzeigen. |
| `job_wait` | nein | Bis zu 50 s auf das Ende eines Jobs warten. |
| `legal_credits` | nein | Das verbleibende Guthaben dieses Kontos anzeigen. |
| `legal_terms` | nein | Die Links zu den Rechtsdokumenten in der Sprache der Zustimmungstexte samt den verbindlichen englischen Links ausgeben, dazu die aktuelle Version der Nutzungsbedingungen mit Prüfsumme und Archiv-URL, die hinterlegte Annahme (vom Kontoserver bei Anmeldung, anonym aus dieser Konfiguration) und die Vertragspartei. |
| `machine_access_show` | nein | Die an eine Maschine gebundenen Zugriffsschlüssel und die dort jeweils aufgelösten Bereiche anzeigen. |
| `machine_add` | nein | Eine vorhandene Maschine registrieren, die sich per SSH erreichen lässt. |
| `machine_containers` | nein | Docker-Container auf einer Maschine auflisten. |
| `machine_converge` | ja | Jeden Repository-Daemon, der noch mit einem älteren Runtime-Layout läuft, nacheinander neu starten, damit er auf das aktuelle wechselt. |
| `machine_deprovision` | ja | Eine per Cloud bereitgestellte Maschine zerstören und aus der Konfiguration entfernen. |
| `machine_gpu_list` | nein | Die auf einer Maschine erkannten GPUs, die in ihren Spezifikationen definierten CDI-Gerätenamen und die Repositories auflisten, denen jedes Gerät zugewiesen ist. |
| `machine_health` | nein | Den Zustand einer Maschine für CI/CD-Pipelines prüfen. |
| `machine_infra_show` | nein | Infrastrukturkonfiguration einer Maschine anzeigen (Basis-Domain, öffentliche IPs, Ports) und gemeinsame TLS-Einstellungen (Zertifikats-E-Mail, CF-DNS-Token). |
| `machine_infra_tls_status` | nein | Das zwischengespeicherte Zertifikatsinventar anzeigen. |
| `machine_list` | nein | Maschinen auflisten. |
| `machine_provision` | ja | Eine neue Maschine bei einem Cloud-Anbieter mit OpenTofu bereitstellen. |
| `machine_prune` | ja | Verwaiste Datastore-Ressourcen und veraltete Snapshots von einer Maschine entfernen. |
| `machine_remove` | ja | Eine Maschine aus der Konfiguration entfernen. |
| `machine_repos` | nein | Bereitgestellte Repositories auf einer Maschine auflisten. |
| `machine_restart-services` | ja | Die Rediacc-Dienste auf einer Maschine, die noch eine ersetzte Version ausführen, nacheinander neu starten und jeweils bestätigen, dass sie die neue Version ausführen, bevor der nächste folgt. |
| `machine_scan-keys` | ja | Die SSH-Hostschlüssel der Maschine in der Konfiguration erfassen und die dort vorhandenen ersetzen. |
| `machine_services` | nein | Die von Rediacc verwalteten Dienste auf einer Maschine auflisten (Name, Zustand, Unterzustand, Neustartanzahl, Speicher, Repository als Name aufgelöst, Original in repository_guid). |
| `machine_setup` | ja | Die Einrichtung einer Maschine abschließen: den Rediacc-Server-Agenten installieren und sie für das Hosten von Repositories vorbereiten. |
| `machine_status` | nein | Verbindungsdetails (IP, Benutzer, Port, Datastore), Systeminformationen, Container (Repository als Name aufgelöst, Original in repository_guid, Domain, autoRoute), Dienste (Repository als Name aufgelöst), Repositories (Name aus GUID aufgelöst, Original in guid) und Ressourcennutzung einer Maschine abrufen. |
| `provider_add` | nein | Einen Cloud-Anbieter hinzufügen. |
| `provider_list` | nein | Konfigurierte Cloud-Anbieter für die Maschinenbereitstellung auflisten. |
| `provider_remove` | ja | Die Konfiguration eines Cloud-Anbieters entfernen. |
| `repo_admin_fsck` | nein | Konfigurationsreferenzen (Branches/HEAD) gegen die auf einer Maschine vorhandenen Objekte prüfen und hängende Referenzen sowie verwaiste Commits melden. |
| `repo_cat` | nein | Einen begrenzten Ausschnitt einer Datei in einem Repository auf stdout lesen (Diagnosen gehen an stderr). |
| `repo_checkout` | ja | Einen unveränderlichen Commit (oder Branch-Spitze) sofort in einen frischen beschreibbaren Arbeits-Fork klonen und HEAD darauf setzen. |
| `repo_commit` | nein | Einen eingebundenen Arbeits-Fork in einen neuen unveränderlichen Commit einfrieren (wie bei Git). |
| `repo_create` | ja | Ein neues Repository erstellen. |
| `repo_delete` | ja | Ein Repository löschen: Ein Original bleibt mindestens sieben Tage erhalten und kann zurückgeholt werden; ein Fork wird sofort entfernt. |
| `repo_deleted_list` | nein | Gelöschte Repositories auflisten, die Maschinen noch aufbewahren, mit Maschine, Name, GUID, Größe und dem frühesten Zeitpunkt, zu dem jedes endgültig gelöscht wird. |
| `repo_diff` | nein | Datei-Diff im Git-Stil zwischen zwei Fork-Repositories. |
| `repo_down` | ja | Die Docker-Container eines Repositorys stoppen (führt Rediaccfile down aus). |
| `repo_exec` | ja | Einen Befehl in einem Repository-Container ausführen. |
| `repo_flows` | nein | Die für ein Repository in einem Zeitfenster aufgezeichneten Netzwerkflüsse auflisten: Zeit, Prozess, Ziel, ausgehende und eingehende Bytes sowie ASN und Land des Ziels, sofern bekannt. |
| `repo_fork` | ja | Einen nahezu sofortigen Fork eines Repositorys mit NEUER GUID und eigenem Netzwerk erstellen (vollständig unabhängige Kopie). |
| `repo_gc` | ja | Garbage-Collection nach Erreichbarkeit: unveränderliche Commit-Objekte auf einer Maschine löschen, die kein Branch/HEAD erreicht. |
| `repo_health` | nein | Die health()-Prüfungen des Rediaccfile eines Repositorys ausführen und mit 0 (ok), 1 (Warnung) oder 2 (Fehler) beenden. |
| `repo_list` | nein | Repositories auf einer Maschine auflisten. |
| `repo_log` | nein | Den Commit-Verlauf ausgeben, der vom aktuellen Commit eines Arbeits-Forks (oder einer Commit-Referenz) erreichbar ist, entlang der von 'rdc repo commit' erfassten Elternkette. |
| `repo_logs` | nein | Anwendungslogs aus den Containern eines Repositorys anzeigen. |
| `repo_merge` | ja | Einen Quell-Commit oder -Fork lebenszyklussicher in einen Ziel-Arbeits-Fork mergen. |
| `repo_migrate` | ja | Ein Repository und seine Forks mit kurzem Stopp auf eine andere Maschine verschieben; die alte Maschine behält die alten Datenträger mindestens sieben Tage. |
| `repo_opens` | nein | Die für ein Repository in einem Zeitfenster aufgezeichneten Dateiöffnungen auflisten: Zeit, Prozess und Pfad, sensible Pfade markiert. |
| `repo_own-port` | nein | Einem Port einer App eine eigene Nummer auf der Maschine geben. |
| `repo_pull` | ja | Ein Repository von einer anderen Maschine holen. |
| `repo_push` | ja | Ein Repository-Backup in den Speicher oder direkt auf eine andere Maschine übertragen. |
| `repo_replicate` | nein | Lese-Replikate eines Repositorys bereitstellen. |
| `repo_replicate_remove` | ja | Alle Replikat-Sets eines Repositorys entfernen: ihre erzeugten k8s-Objekte (label-begrenzt) löschen, ihre Fork-Datastores verwerfen, ihren Snapshot entfernen und den Zustand vergessen. |
| `repo_replicate_status` | nein | Verwaltete Replikat-Sets anzeigen: Replikate, Host-Knoten, Fork-Datastores, Snapshot und Aktualisierungszeitpunkte. |
| `repo_secret_get` | nein | Den SHA-256-Digest eines Secrets anzeigen. |
| `repo_secret_list` | nein | Secret-Schlüssel und -Modi auflisten (nie Werte, nie Digests). |
| `repo_status` | nein | Repository-Status abrufen (Mount-Zustand, Docker-Daemon läuft, Container-Anzahl, Festplattennutzung). |
| `repo_trim` | ja | Speicherplatz des Datastore-Pools aus eingebundenen Repositories freigeben (online, ohne Ausfallzeit). |
| `repo_undelete` | nein | Ein gelöschtes Repository zurückholen, dessen Datenträger seine Maschine noch aufbewahrt, über seinen Namen oder seine GUID, mit @machine, wenn mehrere Maschinen es aufbewahren. |
| `repo_up` | ja | Ein Repository bereitstellen oder aktualisieren (führt die up()-Schritte des Rediaccfile aus und startet, was nicht läuft). |

<!-- <<< translated-table -->

## Rein lokale Tools

Diese Tools lesen die eigene Platte des Aufrufers, daher bietet sie nur `rdc mcp serve` an.

<!-- >>> translated-table: mcp-tools-local -->

| Tool | Destruktiv | Beschreibung |
|---|---|---|
| `cluster_kubeconfig` | nein | Die kubeconfig vom Control-Node des Clusters per SSH abrufen und lokal für kubectl zwischenspeichern (0600). |
| `config_audit_log` | nein | Das Audit-Log der über diese Konfiguration vorgenommenen Änderungen lesen. |
| `config_audit_verify` | nein | Prüfen, dass die Hash-Kette des Audit-Logs nicht manipuliert wurde. |
| `config_current` | nein | Die aktive Konfiguration anzeigen: Name, Datei, aufgelöster Server und Kanal, Token-Zustand. |
| `config_list` | nein | Alle Konfigurationsdateien auflisten. |
| `forensics_verify` | nein | Die Hash-Kette der Audit-Tagesdateien und die signierten Forensik-Batch-Ketten eines Beweisverzeichnisses (eines Exportverzeichnisses von rdc incident) neu berechnen und jede Lücke und jede Änderung auflisten. |
| `incident_export` | nein | Das Zeitfenster des Vorfalls in ein Verzeichnis schreiben: den Vorfallsdatensatz mit seinen Uhren, die zusammengeführte Zeitachse, die Aggregate der ausgehenden Bytes, das rohe Ketten-Manifest und die darin aufgeführten Rohdateien unter ihren Manifest-Schlüsseln. |
| `server_status` | nein | Zustand, Tarif, Zertifikat und Image eines installierten Servers anzeigen. |
| `version` | nein | Die CLI-Version, Plattform, den Update-Kanal und die aktive Lizenz ausgeben: den Tarif bei Anmeldung, "anonymous (FREE per repository)" ohne Anmeldung und "unknown (server unreachable)", wenn der Account-Server nicht erreichbar ist. |

<!-- <<< translated-table -->

## Verwandte Themen

- [MCP-Server einrichten](/de/docs/ai-agents-mcp)
- [Remote-MCP-Server](/de/docs/ai-agents-mcp-remote)
- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
