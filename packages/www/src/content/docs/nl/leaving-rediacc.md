---
title: "Rediacc verlaten"
description: "Haal elke applicatie met haar gegevens, sleutels en configuratie eruit, en draai die met gewone Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: nl
sourceHash: "631e4f2935303e6f"
---

# Rediacc verlaten

Met deze stappen verhuist u een applicatie naar een Linux-server waarop Rediacc niet draait. Intussen blijven de applicaties op hun machines draaien. Voer stap 1 en 2 uit voordat het betaalde abonnement afloopt. De stappen gelden voor Docker-repository's op de standaard lokale opslag, niet voor Kubernetes-repository's of Ceph. Snapshots in een eigen bucket van de klant kunnen alleen met een open Rediacc-account worden gelezen, dus download die eerst.

- De nieuwe server heeft Docker met Compose en `cryptsetup` nodig. Breng de schijfimage erheen op een externe schijf, of kopieer die met `rsync --sparse`.
- Op de schijf is ruimte nodig voor de schijfimage, die zo groot kan worden als de volledige grootte van de repository. Op de nieuwe server is ook ruimte nodig voor de uitgepakte bestanden.
- De opdrachten gebruiken de tag `latest` en de configuratie `rediacc`. Een andere tag vervangt `latest` in de pointers en bestandsnamen. Voeg voor een andere configuratie `--config <name>` toe; het bestand daarvan is `<name>.json`.

## 1. Bewaar de configuratie en de sleutels

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` haalt de nieuwste configuratie op en houdt die op dit apparaat. Sla deze stap over als de configuratie nooit in de [configuratieopslag](/nl/docs/config-storage) heeft gestaan.
2. Kopieer `~/.config/rediacc/rediacc.json` naar een veilige plek. Het bevat in leesbare tekst de SSH-sleutels, de schijfsleutel van elke repository en de opgeslagen geheimen.
3. De andere twee opdrachten tonen de schijfsleutel van één repository, het veld `credential`, en haar geheimen. Bewaar beide in een wachtwoordmanager. Ze hebben een interactieve terminal nodig.
4. Met een hoofdwachtwoord blijven de geheimen in het bestand versleuteld, en de opdrachten hierboven vragen om het wachtwoord. `rdc config master-password remove` maakt van het bestand leesbare tekst.

## 2. Kopieer de applicatie en haar gegevens

De applicatie staat alleen stil terwijl haar schijfimage wordt gekopieerd.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Start de applicatie weer met `rdc repo up my-app`, de laatste opdracht hierboven. De kopie is `server-1/my-app.latest.<time>.img` op de schijf, en wijzigingen van daarna staan er niet in. Voer voor de definitieve verhuizing de eerste twee opdrachten nog een keer uit en laat de applicatie gestopt. Elke uitvoering schrijft een eigen bestand. Met `--update` verstuurt de opdracht alleen de verschillen, en de nieuwe kopie vervangt de oudere.

Download voor oudere toestanden ook de gehoste back-ups. `rdc backup manifests -o json` toont de id's, elk met repository en machine:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Elke snapshot krijgt een eigen bestand, `my-app.latest.<snapshot>.img`, zodat ze allemaal in één map passen. Het token en de opties staan bij [Back-up downloaden](/nl/docs/backup-download).

## 3. Open de kopie zonder Rediacc

De schijfimage is een standaard versleutelde Linux-schijf. Open op een willekeurige Linux-server met `cryptsetup` het nieuwste bestand en voer de schijfsleutel uit stap 1 in:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` behoudt de eigenaren van de bestanden, die databases nodig hebben. Een schijfimage die met `--store` is opgehaald, staat direct in de map die u met `--to` opgeeft, zonder de map van de machine.

## 4. Start de applicatie met gewone Docker

Pas eerst het compose-bestand aan:

1. Voeg `ports:` toe voor elke dienst die bereikbaar moet zijn. Eerder deed de proxy van Rediacc dit.
2. Vervang de variabelen die Rediacc instelt, zoals `SERVICE_IP`, `DB_IP` en andere namen van de vorm `<SERVICE>_IP`, en `REDIACC_*`. Gebruik de naam van de dienst om verbinding te maken en `0.0.0.0` om te luisteren.
3. Vervang elke variabele `REDIACC_SECRET_<KEY>` en, onder `secrets:`, elk bestandspad dat Rediacc levert door een eigen `.env`- of geheimbestand van de applicatie.
4. Verplaats de benoemde volumes. Hun gegevens staan in `.rediacc/docker/data/volumes/<volume>/_data`.
5. Voer met de hand uit wat `up()` in de Rediaccfile doet voordat het de containers start.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Lees de uitvoer van `docker compose config` voordat u start. De uitvoer waarschuwt voor elke variabele die niet is gezet. Compose start toch en gebruikt een lege waarde, ook voor een vergeten geheim.

De namen van de diensten blijven tussen de containers werken. Laat daarna het domein naar de nieuwe server wijzen, met een willekeurige reverse proxy voor HTTPS.

## Wat er na het einde van het abonnement gebeurt

| Wat | Na het einde |
|---|---|
| Draaiende applicaties | Blijven draaien en kunnen opnieuw worden gestart. Zie [Wat elke bewerking nodig heeft](/nl/docs/subscription-licensing-operations) |
| Verlengingen van licenties | Gaan door, ongeacht het aantal machines |
| Gehoste back-ups | Geen nieuwe meer. Herstellen en downloaden werken nog 30 dagen, daarna worden de back-ups verwijderd. Herinneringen komen per e-mail |
| Back-ups in de eigen bucket van de klant | De bestanden blijven in de bucket, maar alleen een open Rediacc-account kan ze lezen. Download ze zoals in stap 2, met `--from <store-id>` |
| Gesloten account | De eigenaar kan het 30 dagen lang herstellen. Daarna worden het account en de gegevens verwijderd, inclusief de configuratieopslag |
