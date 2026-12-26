---
title: "Verificer og reparer sikkerhedskopier"
description: "Kontrollér, at snapshots kan gendannes, bevis, at disknøglen virker, reparer beskadigede chunks, red det, der er tilbage, og læs advarsler om fejl."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: da
sourceHash: "c85e91efbd4a61a6"
---

# Verificer og reparer sikkerhedskopier

Et snapshot, der er uploadet, er endnu ikke et snapshot, der kan gendannes. Hvert snapshot har en verificeringstilstand, og kontrollerne nedenfor ændrer den.

| Tilstand | Sættes af | Beviser |
|-------|--------|--------|
| `unverified` | Hvert nyt snapshot | Intet endnu |
| `verified` | Stikprøven efter en kørsel, `--deep` eller en fejlfri `--store`-gennemgang | At ankeret eller de gemte chunks passer til deres hashværdier |
| `proven` | `rdc backup check` eller `--restore-test` | At disknøglen åbner rigtigt indhold |
| `failed` | Enhver kontrol, der fandt et problem | Kan man ikke stole på |

Et `failed`-snapshot forbliver mislykket, indtil en kontrol, der har læst de samme data, består. Opbevaringspolitikken beholder også det nyeste `verified`- og det nyeste `proven`-snapshot i hver strøm, og sletning af dem afvises.

## Kør en kontrol

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` beregner hashværdien igen for hver celle på maskinen.
- `--store` får serveren til at beregne hashværdien igen for hver gemt chunk og navngive dem, der mangler eller er beskadigede. Det omfatter repositoryet med dets forks og kopierne på andre maskiner, fordi de deler chunks.
- `--restore-test` gendanner ankerets snapshot fra lageret under et midlertidigt navn, sammenligner det og sletter kopien. `--restore-to <machine>` kører det et andet sted, når kilden mangler ledig plads.
- `rdc backup check` tager det nyeste snapshot af dette repository, der stammer fra dets maskine, åbner listen over indholdet med disknøglen og gendanner én fil til en midlertidig mappe. Kontrollér en fork som `name:tag`. `--path <file>` vælger filen. Et snapshot uden en gemt liste bliver ikke `proven`.

De tre første kan ikke kombineres. Planlagte enheder har ingen disknøgle, så `check` og `--restore-test` køres fra CLI'en. En `check` hver måned og en `--restore-test` hvert kvartal er en rimelig rytme.

## Planlagt verificering

`rdc backup schedule` tilføjer en stikprøve af tilfældige celler efter hver kørsel og en daglig timer, der verificerer ét repository fuldt ud pr. kørsel og skiftevis tager dem alle. En strategis `verify`-blok justerer dette.

## Bevis gendannelsen på hver maskine

En maskine, hvor sikkerhedskopiering og gendannelse aldrig er kørt hele vejen igennem, er ikke sikkerhedskopieret.

1. Kør `rdc backup snapshot my-app`.
2. Bekræft det med `rdc backup manifests my-app -o json`.
3. Kør `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Sammenlign kopien, og kør derefter `rdc repo delete my-app-drill --yes`.

Det kørende repository røres ikke. Behold en eventuel ældre sikkerhedskopiordning, indtil denne prøve er bestået.

## Reparer og red data

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` får serveren til at læse hvert beskadiget objekt igen, slette det kun, hvis det stadig er forkert, og uploade cellen igen fra maskinens anker. Kommandoen nægter at køre, mens en sikkerhedskopiering har låst repository-linjen, markerer berørte snapshots `failed` og afslutter med en fejlkode, når ankeret mangler en chunk. `--dry-run` ændrer intet.

`--salvage` er til snapshots, der ikke kan repareres. Den gendanner kun under et nyt navn, skriver dårlige celler som huller, opregner dem som byteintervaller og afslutter med en fejlkode med `restored-damaged`. Et hul i repositoryets krypteringsheader gør, at imaget ikke kan åbnes, men en enkelt fil væk fra en dårlig celle kan stadig gendannes med `--path`.

## Nøgler til indholdslister

Listerne over indholdet i snapshots er forseglet til en offentlig nøgle, som CLI'en installerer, når tidsplanen udrulles. `rdc backup toc-key sync my-app --dry-run` kontrollerer den, og `--replace` erstatter en nøgle, der afviger. Et snapshot uden en liste kan stadig gendannes i sin helhed.

## Advarsler om fejl

Et mislykket snapshot eller en mislykket verificering, eller en strøm, der holder op med at rapportere, når kontoen som én daglig oversigtsmail pr. abonnement, styret af indstillingen for sikkerhedskopiernes tilstand på portalsiden Notifikationer. `rdc machine health` viser en mislykket verificering og afslutter med en fejlkode. Mål tilføjer deres egne advarsler, se [Sikkerhedskopiering på kritisk niveau](/da/docs/backup-restore-critical).

## Relateret

- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Snapshots i sikkerhedskopiering](/da/docs/backup-restore-snapshots)
