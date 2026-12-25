---
title: "Varmuuskopioinnin pikaohje"
description: "Pikaviite rdc:n varmuuskopiointi-, palautus-, säilytys-, ajastus- ja siirtokomentoihin."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: fi
sourceHash: "22a622101e3c983b"
---

# Varmuuskopioinnin pikaohje

Komennot tilannevedoksiin, palautuksiin, säilytykseen, ajastuksiin ja säilöjen siirtämiseen koneiden välillä. Tilannevedokset tallennetaan lohkovarastoon, joka vaatii tilipalvelimen ja lisensoidun säilön. Kaikki valitsimet saat näkyviin ajamalla minkä tahansa komennon valitsimella `--help`. Yleiset komennot ovat sivulla [RDC CLI -pikaohje](/fi/docs/rdc-cheat-sheet).

## Tilannevedokset ja palautus

| Komento | Kuvaus |
|---------|-------------|
| `rdc backup snapshot <repo>` | Lähetä tilannevedos: ensin koko inventaario, sen jälkeen muuttunut data |
| `rdc backup snapshot <repo> --dry-run` | Näytä, mitä lähetettäisiin |
| `rdc backup manifests <repo> -o json` | Luettele tallennetut tilannevedokset säilöineen ja koneineen |
| `rdc backup browse <repo>` | Luettele säilön sisältämät tiedostot |
| `rdc backup verify <repo>` | Todenna varmuuskopio lohkovarastoa vasten |
| `rdc backup usage` | Tallennetut tavut suhteessa kiintiöön |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Palauta tilannevedos uudella nimellä ja käynnistä se |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Poista yksi tilannevedos; seuraava roskienkeruu vapauttaa sen datan |

## Säilytys

| Komento | Kuvaus |
|---------|-------------|
| `rdc backup retention <repo>` | Näytä säilön sukulinjaan sovellettava käytäntö |
| `rdc backup retention preview <repo>` | Näytä, mitä seuraava siivous poistaisi |
| `rdc backup retention set <repo> --keep-daily 7` | Määritä käytäntö; `--stream <id>` rajaa sen yhteen virtaan |
| `rdc backup retention clear <repo>` | Poista käytäntö, jolloin kaikki tilannevedokset säilytetään |

## Strategiat ja ajastukset

Strategia sitoo yhteen kohteen, ajastuksen ja tilan. `backup schedule` ottaa sidotut strategiat käyttöön koneella ajastimina.

| Komento | Kuvaus |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Luo tai päivitä strategia |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Tarkastele tai poista strategioita |
| `rdc backup schedule -m <machine>` | Ota strategiat käyttöön; `--dry-run` esikatselee ajastimet |
| `rdc backup run [<name>] -m <machine>` | Aja strategiat nyt |
| `rdc backup status [<name>] -m <machine>` | Ajastimien tila, viimeisimmät tulokset ja säilöt, joiden varmuuskopiointi on pysähtynyt |
| `rdc backup cancel [<name>] -m <machine>` | Peruuta käynnissä olevat varmuuskopioinnit |

## Siirrä säilöjä koneiden välillä

| Komento | Kuvaus |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Kopioi toiselle koneelle varmuuskopiona |
| `rdc repo pull <repo>@<machine> --from <machine>` | Hae toiselta koneelta; `--up` käynnistää sen |
| `rdc repo migrate <repo> --to <machine>` | Siirrä säilö ja päivitä DNS |
| `--checkpoint` | Komennoissa push, pull ja migrate: säilytä prosessien muistin tila |
| `--provision <provider>` | Luo kohde pilvipalveluntarjoajalle |
| `--bwlimit <limit>` | Rajoita siirtokaistaa, esimerkiksi `10M` |
| `--skip-dns` | Komennossa migrate: jätä DNS ennalleen |

Lähetetty kopio on varmuuskopio, ei käynnissä oleva säilö. Käynnistä se komennolla `rdc backup restore`.

## Aiheeseen liittyvää

- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations)
- [RDC CLI -pikaohje](/fi/docs/rdc-cheat-sheet)
