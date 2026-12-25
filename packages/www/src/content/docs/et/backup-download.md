---
title: "Varukoopia allalaadimine"
description: "Kopeeri hoidla krüptitud tõmmis kohalikku kataloogi või välisele kettale, hoia iga hetktõmmise jaoks oma faili või ehita see varukoopiahoidlast uuesti ilma masinata."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: et
sourceHash: "aa3dcbd956800867"
sourceCommit: "6af98ba76691ef505c43b9c937049bc149addacc"
---

# Varukoopia allalaadimine

`rdc backup download` hoiab hoidla krüptitud tõmmise koopiat kohalikus kataloogis või välisel kettal. Koopia on sama šifriteskt, mis masinas asub, ja selle avav mandaat jääb konfiguratsiooni, seega on [konfiguratsioonisalve](/et/docs/config-storage) registreerimine viis selle kaitsmiseks. Ilma mandaadita ei saa tõmmist avada.

## Allalaadimine masinast

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Haagi ketas. `--to` peab olema olemasolev kirjutatav kataloog ning seda ei looda kunagi.
2. Käivita käsk. Iga käivitus teeb hoidlast ajutise hetktõmmise, saadab erinevused rsync'iga ja võrdleb sha256 masina hetktõmmisega.
3. Leia tõmmis aadressilt `<machine>/<name>.<tag>.<time>.img`, selle kõrval fail `.state.json`.

Iga käivitus kirjutab omaette faili, seega jäävad varasemad koopiad alles. Edastuse ja ruumi säästmiseks lisa `--update`: siis muudab käivitus uusima varasema koopia rsync'i deltaga uueks hetktõmmiseks ja sihtkoht vajab ruumi ühe koopia, mitte kahe jaoks. Vanemat koopiat pärast enam ei ole ja väljund nimetab mõlemat hetktõmmist. `--update <file>` valib teise koopia. Vaba ruumi kontrollitakse esmalt.

Kasulikud lipud: `--all -m <machine>` kopeerib iga masina grand-hoidla (`--include-forks` lisab hargnemised), `--bwlimit <rate>` piirab ribalaiust (`100Mbps`, `12.5M`), `--checkpoint` külmutab hoidla esmalt, `--retries <n>` seab kordused pärast võrgutõrget (vaikimisi 3), `--skip-verify` jätab sha256 võrdluse vahele ja `--skip-space-check` hoiatab keeldumise asemel, kui vaba ruumi võib vähe olla.

### Katkenud käivitused

Olekufail salvestab `status`, mis jääb `incomplete` (mittekasutatav), kuni käivitus on kontrollitud. Pärast katkestust käivita sama käsk uuesti. Saadetakse ainult erinevused ja see väljub koodiga 0, kui olek on `complete`.

### Nõuded ja kettad

Ülekanne vajab kohalikult rsync'i 3.1.3 või uuemat, SFTP varuvariandita. macOS-is käivita `brew install rsync`, sest kaasasolev openrsync ei saa seda käivitada. Windowsis paigalda MSYS2 koos rsync'iga või kasuta töölauarakendust. FAT32 ei mahuta üle 4 GiB faili ja käivitusest keeldutakse. exFAT ilma hõredate failide toeta salvestab täieliku näilise suuruse.

## Allalaadimine varukoopiahoidlast

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` ehitab tõmmise tükihoidlast uuesti ilma masinata. See võtab täpselt ühe varukoopiahoidla nime ja mitte ühtki ülaltoodud masina allalaadimise lippu, sest varukoopiahoidlast toomine kontrollib iga tükki ja jätkub ise.

- **Token.** `REDIACC_TOKEN` vajab ulatusi `backup:read` ja `backup:restore`. CLI sisselogimine ei kanna kunagi `backup:restore`, seega loo token portaali lehel API Tokens, meeskonnas, organisatsiooni omaniku või administraatorina.
- **Hetktõmmis.** Tuuakse nimetatud hoidla uusim. Hargnemisel on oma hetktõmmised, seega nimeta see kujul `name:tag`. `--at <time|snapshot>` valib teise ja `--from <storeId>` loeb ühte nimetatud [varukoopiahoidlat](/et/docs/backup-destinations).
- **Skript.** Kui hoidla varukoopiad pärinevad kahest masinast ja `rdc` ei saa aru, kumba mõeldakse, keeldutakse skriptist. Nimeta masin üks kord kujul `mail@<machine>` ja sama käsk töötab igal ööl. Masina puhul, mida konfiguratsioonis pole, väljastab keeldumine koodi, mida kasutada selle nime asemel.
- **Jätkamine.** Katkenud toomine säilitab osalise koopia ja sama käsk jätkab.

Tõmmis kirjutatakse aadressile `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` on hetktõmmise UTC-aeg ja lühike ID, seega jääb igal hetktõmmisel oma fail alles ja üks allalaadimine ei muuda kunagi teist. Väljaspool Linuxit jääb see krüptituks ega ole kohalikult avatav, seega saada see Linuxi masinasse käsuga `rdc backup upload`.

Edastuse ja ruumi säästmiseks muudab `--update <file>` sama kataloogi vanema tõmmise toodud hetktõmmiseks. Vanemat tõmmist pärast enam ei ole ja väljund nimetab mõlemat hetktõmmist.

## Koopia üleslaadimine tagasi

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` saadab allalaaditud tõmmise masinasse ja registreerib selle uue hoidlana. Ülekanne jätkub pärast katkestust ning masin kontrollib enne tõmmise paigutamist sha256 ja veendub, et tõmmis on kehtiv krüpteeritud hoidla. Olekufail tõmmise kõrval annab mandaadi või `--from-repo <name>` nimetab hoidla, mis seda teeb, kui fail on kadunud. Muud lipud: `--as <name>` nimetab hoidla, `--datastore <name>` valib andmehoidla, `--up` käivitab selle, `--bwlimit` ja `--retries` vastavad allalaadimisele ning `--skip-verify` jätab sha256 võrdluse vahele.

Üles laaditud tõmmis toob tagasi kliendi enda andmed. Selle esimene litsents ei oota kunagi masinate arvu tõttu, isegi kui hoidla käivitub päevi hiljem või teisest sama konfiguratsiooniga arvutist. Kui konto ei tunne hoidlat, millest tõmmis kopeeriti, loetakse litsents uueks tööks ja `rdc` ütleb seda enne ülekannet. Vanem `rdc`, mis muudab konfiguratsiooni enne seda esimest litsentsi, kaotab päritolu ja litsents loetakse siis uueks tööks: kõigepealt tuleb uuendada iga `rdc`, mis seda konfiguratsiooni kasutab.

## Aegunud ülekande hetktõmmised

Jõuga tapetud ülekanne võib oma hetktõmmise maha jätta. `rdc machine prune <machine>` eemaldab selle (`--dry-run` loetleb esmalt).

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Masinatevahelised koopiad](/et/docs/backup-restore-machine-copy)
- [Kärpimine](/et/docs/pruning)
