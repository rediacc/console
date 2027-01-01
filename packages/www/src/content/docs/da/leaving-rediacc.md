---
title: "Forlad Rediacc"
description: "Tag hver applikation, dens data, dens nøgler og dens konfiguration ud, og kør den med almindelig Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: da
sourceHash: "631e4f2935303e6f"
---

# Forlad Rediacc

Med disse trin flytter du en applikation til en Linux-server, der ikke kører Rediacc. Applikationerne kører videre på deres maskiner imens. Udfør trin 1 og 2, før den betalte plan slutter. Trinene gælder Docker-repositories på det lokale standardlager, ikke Kubernetes-repositories eller Ceph. Snapshots i en kundes egen bucket kan kun læses med en åben Rediacc-konto, så download dem først.

- Den nye server skal have Docker med Compose og `cryptsetup`. Flyt imaget dertil på et eksternt drev, eller kopiér det med `rsync --sparse`.
- Drevet skal have plads til imaget, som kan nå repositoryets fulde størrelse. Den nye server skal også have plads til de udpakkede filer.
- Kommandoerne bruger tagget `latest` og konfigurationen `rediacc`. Et andet tag erstatter `latest` i pointerne og filnavnene. Til en anden konfiguration tilføjer du `--config <name>`. Dens fil er `<name>.json`.

## 1. Gem konfigurationen og nøglerne

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` henter den nyeste konfiguration og beholder den på denne enhed. Spring den over, hvis konfigurationen aldrig har ligget i [konfigurationslageret](/da/docs/config-storage).
2. Kopiér `~/.config/rediacc/rediacc.json` til et sikkert sted. Den indeholder SSH-nøglerne, disknøglen til hvert repository og de gemte hemmeligheder i klartekst.
3. De to andre kommandoer udskriver ét repositorys disknøgle, som er feltet `credential`, og dets hemmeligheder. Gem begge i en adgangskodeadministrator. De kræver en interaktiv terminal.
4. Med en hovedadgangskode forbliver hemmelighederne i filen krypterede, og kommandoerne ovenfor beder om adgangskoden. `rdc config master-password remove` gør filen til klartekst.

## 2. Kopiér applikationen og dens data

Applikationen er kun stoppet, mens dens image kopieres.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Start applikationen igen med `rdc repo up my-app`, den sidste kommando ovenfor. Kopien ligger som `server-1/my-app.latest.<time>.img` på drevet, og ændringer foretaget efter den er ikke med. Ved den endelige flytning kører du de to første kommandoer en gang til og lader applikationen være stoppet. Hver kørsel skriver sin egen fil. Med `--update` sender den kun forskellene, og den nye kopi erstatter den ældre.

Vil du have ældre tilstande, så download også de hostede sikkerhedskopier. `rdc backup manifests -o json` viser deres id'er, hvert med sit repository og sin maskine:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Hvert snapshot får sin egen fil, `my-app.latest.<snapshot>.img`, så én mappe kan rumme dem alle. Tokenet og mulighederne er beskrevet under [Download af sikkerhedskopier](/da/docs/backup-download).

## 3. Åbn kopien uden Rediacc

Imaget er en almindelig krypteret Linux-disk. Åbn den nyeste fil på en hvilken som helst Linux-server med `cryptsetup`, og indtast disknøglen fra trin 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` bevarer filernes ejere, hvilket databaser har brug for. Et image, der er hentet med `--store`, ligger direkte i den mappe, du angav med `--to`, uden maskinens mappe.

## 4. Start den med almindelig Docker

Ret først compose-filen:

1. Tilføj `ports:` for hver tjeneste, der skal kunne nås. Det gjorde Rediaccs proxy før.
2. Udskift de variabler, Rediacc sætter, såsom `SERVICE_IP`, `DB_IP` og andre `<SERVICE>_IP`-navne samt `REDIACC_*`. Brug tjenestens navn til at forbinde og `0.0.0.0` til at lytte.
3. Udskift hver `REDIACC_SECRET_<KEY>`-variabel og, under `secrets:`, hver filsti, som Rediacc stiller til rådighed, med applikationens egen `.env` eller hemmelighedsfil.
4. Flyt navngivne volumener. Deres data ligger i `.rediacc/docker/data/volumes/<volume>/_data`.
5. Kør i hånden det, `up()` i Rediaccfile gør, før den starter containerne.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Læs outputtet fra `docker compose config` før starten. Det advarer om hver variabel, der ikke er sat. Compose starter alligevel og bruger en tom værdi, også for en glemt hemmelighed.

Tjenestenavnene virker fortsat mellem containerne. Peg derefter domænet mod den nye server med en hvilken som helst reverse proxy til HTTPS.

## Hvad der sker, når planen slutter

| Hvad | Efter udløbet |
|---|---|
| Kørende applikationer | Kører videre og kan genstartes. Se [Hvad hver handling kræver](/da/docs/subscription-licensing-operations) |
| Licensfornyelser | Fortsætter, uanset antallet af maskiner |
| Hostede sikkerhedskopier | Der tages ingen nye. Gendannelse og download virker i 30 dage, hvorefter sikkerhedskopierne slettes. Påmindelser kommer på e-mail |
| Sikkerhedskopier i kundens egen bucket | Filerne bliver i bucketen, men kun en åben Rediacc-konto kan læse dem. Download dem som i trin 2 med `--from <store-id>` |
| Lukket konto | Ejeren kan gendanne den i 30 dage. Derefter slettes kontoen og dens data, herunder konfigurationslageret |
