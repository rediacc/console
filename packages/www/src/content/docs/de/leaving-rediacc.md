---
title: "Rediacc verlassen"
description: "Jede Anwendung mit ihren Daten, Schlüsseln und ihrer Konfiguration mitnehmen und mit gewöhnlichem Docker betreiben."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: de
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Rediacc verlassen

Diese Schritte bringen eine Anwendung auf einen Linux-Server, auf dem Rediacc nicht läuft. Die Anwendungen laufen währenddessen auf ihren Maschinen weiter. Erledigen Sie die Schritte 1 und 2, bevor der bezahlte Tarif endet. Sie gelten für Docker-Repositorys auf dem lokalen Standardspeicher, nicht für Kubernetes-Repositorys oder Ceph. Snapshots in einem eigenen Bucket lassen sich nur mit einem offenen Rediacc-Konto lesen, laden Sie sie also vorher herunter.

- Der neue Server braucht Docker mit Compose und `cryptsetup`. Bringen Sie das Image auf einem externen Laufwerk dorthin oder kopieren Sie es mit `rsync --sparse`.
- Das Laufwerk braucht Platz für das Image, das die volle Größe des Repositorys erreichen kann. Der neue Server braucht zusätzlich Platz für die entpackten Dateien.
- Die Befehle verwenden den Tag `latest` und die Config `rediacc`. Ein anderer Tag ersetzt `latest` in den Pointern und Dateinamen. Für eine andere Config ergänzen Sie `--config <name>`; ihre Datei heißt `<name>.json`.

## 1. Config und Schlüssel sichern

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` holt die neueste Config und behält sie auf diesem Gerät. Überspringen Sie den Befehl, wenn die Config nie im [Config Storage](/de/docs/config-storage) lag.
2. Kopieren Sie `~/.config/rediacc/rediacc.json` an einen sicheren Ort. Die Datei enthält die SSH-Schlüssel, den Datenträgerschlüssel jedes Repositorys und die gespeicherten Secrets im Klartext.
3. Die beiden anderen Befehle zeigen den Datenträgerschlüssel eines Repositorys, also das Feld `credential`, und seine Secrets. Legen Sie beides in einem Passwortmanager ab. Die Befehle brauchen ein interaktives Terminal.
4. Mit einem Master-Passwort bleiben die Secrets in der Datei verschlüsselt, und die Befehle oben fragen danach. `rdc config master-password remove` wandelt die Datei in Klartext um.

## 2. Anwendung und Daten kopieren

Die Anwendung steht nur still, während ihr Image kopiert wird.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Starten Sie die Anwendung mit `rdc repo up my-app` wieder, dem letzten Befehl oben. Die Kopie liegt als `server-1/my-app.latest.<time>.img` auf dem Laufwerk; spätere Änderungen sind nicht darin. Für den endgültigen Umzug führen Sie die ersten beiden Befehle noch einmal aus und lassen die Anwendung gestoppt. Jeder Lauf schreibt eine eigene Datei. Mit `--update` überträgt er nur die Unterschiede, und die neue Kopie ersetzt die ältere.

Für ältere Stände laden Sie auch gehostete Backups herunter. Die IDs zeigt der Befehl `rdc backup manifests -o json`, jede mit Repository und Maschine:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Jeder Snapshot bekommt eine eigene Datei, `my-app.latest.<snapshot>.img`, sodass ein Ordner alle aufnimmt. Token und Optionen stehen unter [Backup-Download](/de/docs/backup-download).

## 3. Die Kopie ohne Rediacc öffnen

Das Image ist eine gewöhnliche verschlüsselte Linux-Festplatte. Öffnen Sie die neueste Datei auf einem beliebigen Linux-Server mit `cryptsetup` und geben Sie den Datenträgerschlüssel aus Schritt 1 ein:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` behält die Besitzer der Dateien, die Datenbanken brauchen. Ein mit `--store` geholtes Image liegt direkt im Ordner, den `--to` nennt, ohne den Ordner der Maschine.

## 4. Mit gewöhnlichem Docker starten

Passen Sie zuerst die Compose-Datei an:

1. Ergänzen Sie `ports:` für jeden Dienst, der erreichbar sein muss. Das hat bisher der Proxy von Rediacc übernommen.
2. Ersetzen Sie die Variablen, die Rediacc setzt, etwa `SERVICE_IP`, `DB_IP` und andere Namen der Form `<SERVICE>_IP` sowie `REDIACC_*`. Nehmen Sie zum Verbinden den Dienstnamen und zum Lauschen `0.0.0.0`.
3. Ersetzen Sie jede Variable `REDIACC_SECRET_<KEY>` und unter `secrets:` jeden Dateipfad, den Rediacc bereitstellt, durch eine eigene `.env` oder Secret-Datei der Anwendung.
4. Ziehen Sie benannte Volumes um. Ihre Daten liegen in `.rediacc/docker/data/volumes/<volume>/_data`.
5. Führen Sie von Hand aus, was `up()` im Rediaccfile vor dem Start der Container erledigt.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Lesen Sie vor dem Start die Ausgabe von `docker compose config`. Sie warnt vor jeder nicht gesetzten Variable. Compose startet trotzdem und nimmt einen leeren Wert, auch bei einem vergessenen Secret.

Die Dienstnamen funktionieren zwischen den Containern weiter. Richten Sie danach die Domain auf den neuen Server, mit einem Reverse Proxy Ihrer Wahl für HTTPS.

## Was nach dem Ende des Tarifs geschieht

| Was | Nach dem Ende |
|---|---|
| Laufende Anwendungen | Laufen weiter und lassen sich neu starten. Siehe [Was jede Operation braucht](/de/docs/subscription-licensing-operations) |
| Lizenzverlängerungen | Laufen weiter, unabhängig von der Zahl der Maschinen |
| Gehostete Backups | Keine neuen. Wiederherstellung und Download gehen noch 30 Tage, dann werden die Backups gelöscht. Erinnerungen kommen per E-Mail |
| Backups in einem eigenen Bucket | Die Dateien bleiben im Bucket, aber nur ein offenes Rediacc-Konto kann sie lesen. Laden Sie sie wie in Schritt 2 mit `--from <store-id>` herunter |
| Geschlossenes Konto | Der Inhaber kann es 30 Tage lang wiederherstellen. Danach werden das Konto und seine Daten gelöscht, auch der Config Storage |
