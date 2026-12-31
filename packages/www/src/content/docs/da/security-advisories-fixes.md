---
title: "Sikkerhedsvarsler: kontroller og rettelser"
description: "Eksponeringskontrollen og de strategier for rettelser, som agenten tilbyder for et berørt repository, hvad hver gør ved data, og de spørgsmål, der stilles før en øvelsesfork."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: da
sourceHash: "3d13867263b71051"
---

# Sikkerhedsvarsler: kontroller og rettelser

Eksponeringskontrollen fortæller, om et repository er berørt. Strategierne nedenfor er de rettelser, der er defineret for et berørt repository, hver med angivelse af datatabet. Spørgsmålskortet, der tilbyder dem i agenten, og teamadministratorens godkendelse af en rettelse ([Sikkerhedsvarsler](/da/docs/security-advisories#approvals)) er planlagt og endnu ikke taget i brug: I dag udføres en strategi med de `rdc`-kommandoer, den nævner.

## Eksponeringskontrol

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Kontrollen kører varslets sonde mod containerne uden kald til en model. En sonde læser en version, en miljøværdi, et match i konfigurationen eller en containers eksponering, bruger kun tilladte binære filer, og dens signatur verificeres først. Hver container får én vurdering.

| Vurdering | Betydning |
|---|---|
| Eksponeret | Berørt og kan nås |
| Sårbar, kan ikke nås | Berørt, men kan ikke nås |
| Ikke berørt | Ikke berørt |
| Ukendt | Kunne ikke læses; behandles aldrig som sikker |

Kommandoen afsluttes med `1`, når et repository ikke kunne læses.

## Strategier

| Strategi | Hvad der sker | Datatab |
|---|---|---|
| Øv på en fork, og anvend derefter rettelsen på stedet | Rettelsen køres først på en fork og derefter på repositoryet efter et snapshot. Anbefalet | Intet ved succes. En tilbagerulning mister senere skrivninger |
| På stedet med et snapshot | Snapshot, anvend, verificer. Til opdateringer på patchniveau | En tilbagerulning mister senere skrivninger |
| Ret på en fork, og forfrem den derefter | Forken forfremmes, og de gamle data beholdes i en backupfork | Skrivninger mellem oprettelsen af forken og forfremmelsen |
| Forfrem med skrivestop | Skrivninger stoppes, en sidste fork rettes og forfremmes, og derefter genoptages skrivningerne | Intet. Nedetiden svarer til stoppet |
| Forfrem med indhentning | Ændringer, der er kommet til siden forken, flettes ind før forfremmelsen | Muligt, fordi fletningen arbejder på filer. Ikke til repositories med databasevolumener; intet håndhæver det endnu |
| Blue-green ved skift af rute | Trafikken skifter til den rettede fork og kan skifte tilbage med det samme | Skrivninger, som forken ikke har set |
| Canary | En vægtet andel af trafikken går først til det rettede image. Kun klynge-repositories | Intet |
| Sikkerhedskopi først | Sikkerhedskopiér, anvend på stedet, gendan ved fejl | En gendannelse mister senere skrivninger |
| Afhjælp uden opgradering | En konfigurationsændring fjerner udløseren | Tilgængelighed, ikke data |
| Spring over, udsæt eller accepter risikoen | Sagens tilstand ændres med en begrundelse | Intet |

## Før en øvelsesfork

Planlagt: Agenten vil stille to spørgsmål før en øvelsesfork, anbefale det snævreste valg og vise sin prompt til rettelsen skrivebeskyttet i chatten som ”Prompt from Rediacc, revision N”. Indtil da indstilles begge manuelt:

1. **Udgående netværkstrafik** fra forken: en ny fork får `registry`, så selve forken når intet udenfor, og kun dens Docker-daemon henter images. Selve forken kan stadig slå navne op via navneserverne på sin maskine, og `none` sætter også en stopper for det. `rdc repo policy set <fork> --egress` angiver `none`, `registry`, `open` eller en liste over værter (forken når de anførte værter), se [Udgående trafik fra forks](/da/docs/repositories-limits#fork-egress).
2. **Datamontering**: `rdc repo fork --read-only` kører forkens containere på en skrivebeskyttet visning af dens data.

## Vælg strategi

- Foretræk øvelsen, når repositoryet indeholder data, der ikke kan genskabes.
- Brug skrivestop, når ingen skrivning må gå tabt, og en kort nedetid er acceptabel.
- Brug afhjælpning, når der endnu ikke findes en rettet version.

## Relateret

- [Sikkerhedsvarsler](/da/docs/security-advisories)
- [Forks](/da/docs/repositories)
- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
