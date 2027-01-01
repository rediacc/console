---
title: "Kolde snapshots"
description: "Stop et repository omkring fastfrysningen, så det gemte image er applikationskonsistent, og se, hvad en kold kørsel afviser."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: da
sourceHash: "2836918c2216fdac"
---

# Kolde snapshots

Et varmt snapshot er crash-konsistent: tilstanden efter en strømafbrydelse, uden nedetid. De fleste databaser og køer kan selv komme videre fra den. Et koldt snapshot stopper repositoryets containere før fastfrysningen, så applikationen åbner imaget uden at skulle gendanne først. Prisen for den garanti er en kort nedetid.

```bash
rdc backup snapshot my-app --cold
```

## Hvad en kold kørsel gør

For hvert valgt repository:

1. Stopper dets containere via Rediaccfile-hooket `down()`.
2. Skriver repositoryet ud til disken.
3. Bekræfter, at containerne er stoppet.
4. Tager en øjeblikkelig kopi af repositoryets tilstand på det tidspunkt.
5. Starter containerne igen.

Upload begynder først, når alle repositories kører igen. Nedetiden består af stop og start og vokser ikke med repositoryets størrelse, fordi kopien tager det samme øjeblik uanset størrelsen. For et repository uden kørende containere tages snapshottet uden nedetid.

Typisk tid til stop og start pr. repository: 5-15 s for et lille, 20-45 s for en webapp med cache, 60-120 s for en database med køer og mail. Repositories genstarter samtidig, så den samlede tid for kørslen afhænger af værten.

## Hvad en kold kørsel afviser

En kold kørsel bliver aldrig ændret til en varm, uden at du får det at vide.

- **Containere, der ikke stoppede.** Repositoryet afvises. Kan stoppet ikke bekræftes, regnes det som ikke stoppet.
- **En ulæselig licens.** Et sådant repository springes over uden at blive stoppet. Kan ingen læses, afvises kørslen, før noget stoppes.
- **Endnu en kold kørsel på samme datastore.** En optaget lås afviser den direkte.

Bliver en kørsel afbrudt, mens containere er nede, startes de igen, før den afslutter, og maskinens genopretning genstarter dem, hvis kørslen er væk.

## Kontrollér resultatet

Hvis `up()` mislykkes efter snapshottet, genstartes containerne direkte, og en watchdog bliver ved med at forsøge, indtil de kører, uanset deres genstartspolitik.

1. Kør `rdc machine status <machine> --containers`, og sammenlign med det forventede sæt.
2. Læs kørslens sidste loglinje, `Cold backup: post-snapshot restart summary`. Er `failed_repos` ikke tom, nævner den repositories, du skal undersøge.

## Overlappende tidsplaner

En kørsel, der varer længere end intervallet i tidsplanen, sætter ikke en ny i kø. Udløses timeren under kørslen, går de udløsninger tabt, uden alarm og uden indhentning, og `Persistent=true` udfører dem ikke bagefter. Tjek `systemctl show <unit> -p ActiveEnterTimestamp` for en tjeneste, der har været under aktivering længere end forventet. Vil du have hver cyklus kørt, så brug `OnUnitInactiveSec` i stedet for `OnCalendar`. Det starter hver kørsel, når den forrige er slut, og lader tidspunktet på dagen forskyde sig.

## Valg mellem varm og kold

| | Varm | Kold |
|---|-----|------|
| Konsistens | Crash-konsistent | Applikationskonsistent |
| Nedetid | Ingen | Stop og start pr. repository |
| Hyppighed | Hver time eller oftere | Dagligt eller ugentligt |

Begge skriver til det samme chunklager, og data, som begge indeholder, gemmes kun én gang. Et repository kan have en varm strategi hver time og en kold hver uge. Strategierne er beskrevet under [Planlagte sikkerhedskopier](/da/docs/backup-restore-schedules).

## Relateret

- [Snapshots i sikkerhedskopiering](/da/docs/backup-restore-snapshots)
- [Autostart og genopretning](/da/docs/autostart-recovery)
