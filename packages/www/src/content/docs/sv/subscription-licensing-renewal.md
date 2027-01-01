---
title: "Förnyelse av licenser på maskiner"
description: "Så förnyar maskiner sina egna licenser för obevakade säkerhetskopieringar och så tolkar du en blockerad säkerhetskopiering."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: sv
sourceHash: "eae778938efb6be3"
---

# Förnyelse av licenser på maskiner

Schemalagda säkerhetskopieringar körs obevakat och kräver en licens som inte har gått ut. En forks licens gäller i högst 7 dagar, och maskinerna har inga inloggningsuppgifter för kontot. Egen förnyelse täpper till det glappet: en maskin förnyar med sin installerade licens, utan token och utan inloggning.

## Så fungerar förnyelsen

Varje licens anger adressen till den kontoserver som signerade den. Maskinen visar upp sin installerade licens för den servern, som verifierar sin egen signatur och skickar tillbaka en ny licens med ny giltighetstid. Maskinen installerar den och kontrollerar den på nytt. En maskin som betjänar två kontoservrar förnyar mot båda. Förnyelsen binder också om licensen till maskinen efter att en virtuell maskin har migrerats.

Varje schemalagd säkerhetskopiering försöker först förnya. Försöket görs så gott det går, så ett avslag, ett nätverksproblem eller en äldre Rediacc-agent hindrar aldrig själva säkerhetskopieringen. Du kan också uppdatera licenserna för hand från arbetsstationen:

```bash
rdc plan refresh -m <machine>
```

När du är inloggad hämtar kommandot maskinens licenser från kontot på nytt. Utan inloggning förnyar maskinen sina egna licenser som står på tur, precis som före en säkerhetskopiering.

Ett repository vars licens har förfallit blockerar inte de andra på samma maskin.

## Varför en förnyelse avslås

| Orsak | Åtgärd |
|---|---|
| Abonnemanget har upphört, är avstängt eller har passerat sin respitperiod | Reglera faktureringen. Förnyelsen återupptas när abonnemanget är aktivt |
| Delegeringscertifikatet har gått ut eller återkallats | Förnya certifikatet på servern i egen drift |
| Maskinen stämmer inte längre och respiten på 40 dagar har gått ut | Utfärda på nytt från den aktuella maskinen |

En förnyelse avslås aldrig på grund av antalet maskiner, och inte heller för att en maskin har tagits bort.

Ett avslag rör inte den installerade licensen, och maskinen fortsätter att köra på den tills den går ut definitivt.

## Tolka en blockerad säkerhetskopiering

När licensieringen nekar en säkerhetskopiering noterar maskinen det. Kontrollera med:

```bash
rdc machine status <machine> --licenses
```

Kolumnen `backups` visar `BLOCKED` med orsaken, och samma text skrivs ut under tabellen som ett fel. Kolumnen `renewed` visar utfallet av den senaste obevakade förnyelsen, inklusive serverns avslagskod, som skiljer ett faktureringsproblem från ett certifikatproblem. En lyckad förnyelse eller en säkerhetskopiering som klarar kontrollen tar bort markeringen. Inget behöver kvitteras.

## Relaterat

- [Vad varje åtgärd kräver](/sv/docs/subscription-licensing-operations)
- [Maskiner och kluster](/sv/docs/subscription-licensing-slots)
- [Licenskedja och delegering](/sv/docs/license-chain)
