---
title: "Migrer et repository"
description: "Flyt et repository til en anden maskine med et kort stop, og ryd op efter mislykkede handlinger."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: da
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Migrer et repository

`rdc repo migrate` flytter et repository fra en maskine til en anden. Den første kopi laves, mens appen kører. Derefter stopper appen, ændringerne siden den første kopi følger efter, og appen starter på den nye maskine. Stoppet består af nedlukningen af appen, den sidste kopi og starten på den nye maskine, normalt fra få sekunder til få minutter.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Sådan forløber en migrering

1. **Forkopiering.** Data overføres, mens repositoryet fortsat kører på kilden.
2. **Omskiftning.** Repositoryet stopper på kilden, en sidste gennemgang synkroniserer de resterende ændringer, og repositoryet starter på målet.
3. **Skift.** Routingen peger på den nye maskine, og DNS opdateres, medmindre `--skip-dns` er angivet.

En app flytter sammen med sine forks. Alle kopieres først, mens de kører. Derefter stopper de, flytter og starter hver for sig, appen først. Når disken er krypteret, og konfigurationen ikke har nogen adgangskode til den, spørges der om adgangskoden, før noget kopieres.

Begge maskiner skal have en version af Rediacc, der kender denne flytning. Har en af dem en ældre version, kopieres intet, og kommandoen nævner den maskine, der skal opdateres: `rdc machine setup <machine>`.

## Den gamle disk

Den gamle maskine beholder hver apps disk i mindst 7 dage efter appens start på den nye maskine. Disken bliver liggende længere, når den gamle maskine er slukket undervejs, for kun de timer, hvor den kører, tæller med. Intet starter fra den. `rdc repo deleted list` viser den med tidspunktet for, hvornår den tidligst fjernes. Med `--keep-source` bliver den liggende, indtil et menneske sletter den ved en terminal: `rdc repo delete my-app@server-1 --now`.

Vil du flytte appen tilbage med alt, der er skrevet siden, så brug den samme kommando den modsatte vej. Det kan lade sig gøre med det samme. Så længe den gamle disk er der, overføres kun forskellene:

```bash
rdc repo migrate my-app --to server-1
```

Den gamle disk bliver kun læst til det. Den beholder sit eget tidspunkt for fjernelse, så den gamle maskine har derefter to diske med appen: den, der er i brug, og den ældre. `rdc repo deleted list` nævner begge. Et menneske ved en terminal sletter den ældre med `rdc repo delete my-app@server-1 --old-disk`. Indtil da kan appen hverken slettes eller flyttes væk igen.

Vil du tage den gamle disk, som den er, uden det, der er skrevet siden, så slet først appen på den nye maskine, så der aldrig skrives nye data til to udgaver af den, og hent derefter den gamle disk tilbage:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

En app, der har forks, skal nævnes med sit tag i slettekommandoen, her `my-app:latest@server-2`.

## Når en flytning afbrydes

Kommandoen fortæller, hvor appen og hver fork er: på den gamle maskine, på den nye, eller stoppet midt imellem med alle sine data i behold. Ved hver står den kommando, du fortsætter med. I de fleste tilfælde er det den samme `rdc repo migrate` igen, som spørger begge maskiner og fortsætter, hvor flytningen stoppede. `rdc repo status my-app` nævner også en flytning, der stadig er åben, med begge veje videre: kommandoen, der gør den færdig, og den, der opgiver den.

Vil du opgive en flytning, mens appen stadig er på den gamle maskine, så angiv det samme mål med `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Appen bliver, hvor den er, og den kopi, der venter på målet, slettes. Kommandoen fortæller også, hvilke af appen og dens forks der kører. Når en flytning afbrydes, forbliver det, der var stoppet før flytningen, stoppet. Lige efter en afbrydelse kan maskinen stadig være ved at starte appen igen: så beder kommandoen dig gentage den om nogle minutter. En flytning, der er nået længere, kan ikke opgives, og afvisningen nævner den kommando, der gør den færdig. `--abandon` virker også for en app, der i mellemtiden er blevet slettet på sin gamle maskine. Kun et menneske kan opgive sådan en flytning, og kun så længe den gamle maskine beviser, at den stadig har hele disken.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Valgmuligheder

| Valgmulighed | Beskrivelse |
|---|---|
| `--to <place>` | Destinationsmaskine eller klynge |
| `--provision <provider>` | Klargør først målet via en cloududbyder, for eksempel `hetzner` eller `linode` |
| `--checkpoint` | Accepteres ikke i denne version. Appen starter fra sin disk |
| `--bwlimit <limit>` | Loft for overførslen, for eksempel `12.5M`, `12Mi` eller `100Mbps` |
| `--skip-dns` | Lad DNS-posterne være uændrede |
| `--keep-source` | Behold den gamle disk, indtil et menneske sletter den. Uden denne valgmulighed fjernes den efter mindst 7 dage |
| `--abandon` | Opgiv en afbrudt flytning, mens appen stadig er på den gamle maskine |
| `--delta-base <guid>`, `--strategy <strategy>` | Avanceret styring af deltaet ved omskiftningen. Se [delta-overførsel](/da/docs/repo-branching-delta) |

## Push eller migrering

| | `repo push` | `repo migrate` |
|---|---|---|
| Handling | Kopi | Flytning |
| Kilden bagefter | Uændret | Stoppet, og dens disk beholdes i mindst 7 dage, eller med `--keep-source` indtil et menneske sletter den |
| Nedetid | Ingen | Kort omskiftning |
| Opdatering af DNS | Nej | Ja, medmindre `--skip-dns` angives |
| Typisk brug | Sikkerhedskopi, staging-klon | Udskiftning af maskine |

## Ryd op efter rester

Efter sletning af repositories eller mislykkede handlinger kan der ligge forældreløse monteringsmapper og låsefiler tilbage. Se først en forhåndsvisning, og fjern dem derefter:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Kun ressourcer uden et tilhørende repository-image fjernes, og monteringsmapper, der ikke er tomme, fjernes aldrig. Se [Oprydning med prune](/da/docs/pruning) for alle valgmulighederne.

## Relateret

- [Repositories](/da/docs/repositories)
- [Tutorial om live-migrering](/da/docs/tutorial-live-migration)
- [Migreringsvejledning](/da/docs/migration)
