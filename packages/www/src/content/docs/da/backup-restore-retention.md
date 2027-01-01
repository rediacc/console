---
title: "Opbevaring af sikkerhedskopier og lagerplads"
description: "Angiv, hvor meget snapshothistorik der skal gemmes, forsink destruktive anmodninger, og aflæs aktiv og ventende lagerplads."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: da
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Opbevaring af sikkerhedskopier og lagerplads

Serveren håndhæver opbevaringsreglerne i chunklageret, så du behøver ikke at rydde op fra klientsiden. En politik hører til en repository-linje: et repository og dets forks deler én historik, og en politik, der er sat på navnet, dækker hele familien. Hver sikkerhedskopistrøm (ét repository på én maskine) er desuden beskyttet for sig, så opbevaringsreglerne aldrig fjerner en strøms nyeste snapshots eller dens aktuelle anker, og en fork, der rydder op i sin historik, kan ikke bruge af en anden strøms mindstegrænse.

Er der ikke angivet en politik, gælder en standard fra serveren eller planen.

## Angiv en politik

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Se den gældende politik, og hvor den kommer fra, med `rdc backup retention my-app`. Uden et navn viser kommandoen kun de politikker, der er angivet, med en app og dens forks på én linje.
2. Kør `preview` for at se, hvad næste oprydning ville slette, og hvor meget plads den frigør. Intet slettes.
3. Kør `set` med mindst én regel. `set` erstatter alle regler, så angiv hele politikken hver gang, og `set` uden regler afvises.
4. Kør `clear` for at vende tilbage til standarden. Så gælder standarden, og den sletter også ældre sikkerhedskopier. Med et vindue for forsinket sletning kan ændringen få virkning senere.

| Regel | Gemmer |
|------|-------|
| `--keep-last <n>` | De nyeste snapshots |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Det nyeste snapshot fra hver af så mange perioder |
| `--keep-within <duration>` | Alle snapshots inden for det tidsrum regnet fra strømmens nyeste, for eksempel `24h` |
| `--stream <id>` | Anvender politikken på én strøm |

En strategi kan indeholde politikken for sine repositories: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, og `--retention none` fjerner den. Den går til de apps, som strategien selv dækker. En strategi, der kun dækker en fork, angiver ingen politik, fordi en fork deler historik med sin app. Af samme grund fjerner en politik på en app også gamle sikkerhedskopier af dens forks.

Når to strategier med forskellige politikker dækker den samme app, sendes ingen af politikkerne, og `rdc backup schedule` nævner begge strategier. Giv dem den samme `--retention`, udelad appen fra den ene, eller angiv en politik for selve appen med `retention set`. En politik, der allerede gælder, bliver ved med at gælde indtil da, og `rdc backup retention clear my-app` vender tilbage til standarden.

De nyeste snapshots, der har bestået en kontrol, er også beskyttet, se [Verificer og reparer](/da/docs/backup-restore-verify).

Et enkelt snapshot slettes med `rdc backup snapshots delete my-app <snapshot-id>`. Data, som kun det brugte, fjernes 7 dage efter [ventetiden før sletning](#delayed-destruction). Et snapshot af en fork afvises under appens navn, så angiv forken, som `my-app:test`. Når et snapshots repository ikke længere findes i konfigurationen, skal en person slette snapshottet i en terminal og skrive snapshottets id.

## Efter at et repository er slettet

| Slettet | Dets sikkerhedskopier i skyen |
|---------|-------------------|
| En app, slettet af en person, der godkender det med en adgangsnøgle | De bliver, som de er, indtil 7 dage efter at maskinen har sluppet disken, eller indtil [ventetiden før sletning](#delayed-destruction) udløber, hvis det er senere. Derefter gemmes de 3 nyeste i hver strøm i 90 dage, og så udløber de |
| En app, slettet af et script eller en AI, eller uden den godkendelse | De bliver liggende og tæller med i planens kvote, indtil en person sletter dem |
| En app, slettet med `rdc repo delete my-app --now --purge-backups` | De slettes alle, når ventetiden udløber, også dem fra dens forks. Kun en person kan gøre det. I et script slettes appen, dens sikkerhedskopier bliver liggende, og kommandoen slutter med en fejl, der viser kommandoen til at slette dem |
| En fork | De bliver liggende og tæller med i planens kvote, indtil en person sletter dem, eller appens opbevaringspolitik fjerner dem |

Maskinen gemmer en apps disk i mindst 7 dage, eller slet ikke med `--now`.

Snapshots af en slettet fork gemmes sammen med dens apps egne snapshots. En person sletter dem ét ad gangen, som beskrevet ovenfor. `rdc backup purge my-app` sletter dem alle på én gang, sammen med alle sikkerhedskopier af appen, når ventetiden før sletning udløber.

### Appen er allerede slettet

Efter en sletning med `--now` virker `rdc backup purge my-app` stadig. Efter enhver anden sletning findes appens navn ikke længere i konfigurationen, så dens sikkerhedskopier slettes med appens id:

```bash
rdc backup purge --lineage <id>
```

1. Tag kommandoen med id'et fra det, sletningen skrev ud, eller kør `rdc backup purge my-app`, som nævner den. `rdc backup usage` viser også id'erne.
2. Skriv id'et en gang til, når kommandoen beder om det.
3. Vil du fortryde, før ventetiden udløber, så kør den samme kommando med `--cancel`.

Når der stadig er forks af appen i konfigurationen, slettes deres sikkerhedskopier med, og kun en person i en terminal kan gøre det. Uden sine sikkerhedskopier kan en app stadig hentes tilbage med `rdc repo undelete`, så længe dens maskine gemmer disken.

## Forsinket sletning

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Med et vindue på `D` dage (0 til 30, som standard 7) venter sletning af et snapshot, purge af et repository (`rdc backup purge`) og en ændring af opbevaringen, der gemmer mindre, i `D` dage, og de kan fortrydes indtil da med `undelete` eller `purge --cancel`. Et slettet snapshot kan stadig gendannes, mens det venter, og ejeren og administratorerne får straks besked. En ændring, der gemmer mere, gælder med det samme. En purge sletter dataene, når vinduet udløber. Efter sletning af et snapshot eller en ændring, der gemmer mindre, fjernes dataene `D + 7` dage efter anmodningen.

Begrænsninger: det er kontoserveren, der håndhæver vinduet, ikke objektlageret, så dette er ikke WORM-lagring. Det beskytter ikke mod en ejer eller administrator, der venter vinduet ud, eller mod tab af selve lageret, når der kun er én destination.

## Aktiv og ventende lagerplads

`rdc backup usage` viser to tal. Aktiv lagerplads er det, som de gemte snapshots kan gendanne, og kun den tæller med i planens kvote. Ventende lagerplads er data, som intet gemt snapshot længere henviser til. Den holdes i en frist på 7 dage før sletning og faktureres ikke.

Ventende lagerplads er begrænset til det dobbelte af planens kvote. Over grænsen får en strøm, der har committet for under 60 minutter siden, afvist et nyt upload, indtil den ventende plads er tømt, og kørslen når ikke sit [beskyttelsesmål](/da/docs/backup-restore-critical). En strøm, der kører hver time eller sjældnere, afvises aldrig. `rdc backup reconcile --check` sammenligner regnskabet over gemte bytes med lageret og afslutter med 1 ved en forskel.

## Relateret

- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Oprydning](/da/docs/pruning)
- [Destinationer for sikkerhedskopier](/da/docs/backup-destinations)
