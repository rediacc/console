---
title: "Jobs, tickets og polling"
description: "Hvordan kommandoer på maskinplanet kører som jobs, hvordan klienter kobler sig på igen, og hvad der sker med opfølgende trin"
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: da
sourceHash: "5d54f2b562339fb8"
---

# Jobs, tickets og polling

Hver kommando på maskinplanet kører på maskinen som et job. En tabt forbindelse stopper aldrig arbejdet, og enhver klient kan tage jobbet op igen ud fra dets id. Modellen for udførelse er beskrevet i [Proxy og executor](/da/docs/proxy-and-executor).

## Tilkoblingsvindue

Executoren streamer et jobs hændelser i op til 20 sekunder med et heartbeat hvert 10. sekund, når der er stille.

- Et job, der bliver færdigt inden for vinduet, returnerer sit resultat i samme forespørgsel.
- Et længere job returnerer `state: running` med job-id'et efter en linje, der nævner maskinen og eventuelle overlappende jobs.

Derefter henter klienten løbende de hændelser, der følger efter den sidste linje, den har set, med stigende pauser efter tomme svar. Den kan også annullere jobbet. Begge kald anvender den samme politik som den kommando, der startede det.

## Administrer jobs fra CLI'en

Hvert kald skriver en ticket i CLI'ens konfigurationsmappe.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` afslutter med jobbets exitkode. Hvis jobbet lykkedes, men et opfølgende trin mislykkedes eller stadig venter, afslutter kommandoen med 1. Trykker du Ctrl-C, mens du følger et job, kobles du fra, uden at jobbet annulleres.

## Opfølgende trin

Arbejde, der følger efter et job, såsom at registrere et resultat i konfigurationen eller udskrive en liste, er et **trin**, der registreres på ticketen og på maskinen. Et trin kører én gang, dér hvor man først ser jobbet blive færdigt: i selve kommandoen, i `rdc job wait`, i beskeden, som den næste kommando udskriver, eller i executorens poll.

- Et trin for succes kører kun, når jobbet lykkedes. Et trin for fejl, for eksempel en tilbagerulning, kører kun, når det mislykkedes eller blev annulleret.
- Et job, der bliver færdigt inden for tilkoblingsvinduet, fuldfører sine trin, selv om klienten koblede fra.
- Trin kører kun for den konfiguration, der startede jobbet. Enhver anden konfiguration viser `N steps pending for config <name>`.
- Den næste kommandos besked kører ventende trin i op til 20 sekunder, kun ved interaktive kørsler med tekstoutput. Med `-o json`, `-q` eller MCP kører den intet og udskriver `steps pending: rdc job wait <id>` på stderr.
- Et trin, der kører, efter at dets kommando er afsluttet, gør intet, hvis det, trinnet var beregnet til, siden er ændret. Før det sletter noget for altid, spørger det en person ved en terminal; når ingen person kan svare, foretager det ikke sletningen og nævner den kommando, der skal køres.
- Mens trin venter, kører tjenesten videre, men DNS-navne, synkronisering af certifikater, listen over URL'er efter `repo up`, sikkerhedskopiplaner for en fork, migrering eller gendannelse og grundposten til næste push forsinkes. `rdc job list` viser `steps pending`.

## Overlappende jobs

En start, der overlapper et kørende job på det samme repository eller den samme maskine, udskriver en advarsel med den kommando, der kobler sig på det. Når overlapningspolitikken afviser starten, afslutter kommandoen med 15 (`BUSY`), og afvisningen viser de overlappende jobs.

## Kommandoer, der ikke er jobs

Interaktive kommandoer (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), overførsler på klientsiden (`repo sync upload`, `download` og `status`, `backup upload` og `download`), `job`-kommandoerne, `serve`, `cluster kubeconfig` og `machine access push` kører ikke som jobs. De lokale OpenTofu-dele af `machine provision` og `deprovision` kører på klienten. Alle andre kommandoer på maskinplanet er jobs.

## Opbevaring

| Job | Opbevares i |
|---|---|
| Færdigt job, der kun læser | 1 time |
| Ethvert andet færdigt job | 7 dage |
| Job med et uafhentet trin | 7 dage |
| Kørende job | Ryddes aldrig op |

Spoolen rummer højst 2000 færdige jobs og 256 MiB, de ældste fjernes først, og jobs med uafhentede trin springes over. Oprydningen kører, når et job starter, højst én gang i timen.

## Relateret

- [Proxy og executor](/da/docs/proxy-and-executor)
- [Webkonsol](/da/docs/web-console)
- [Executorens adgang og maskinpas](/da/docs/proxy-and-executor-access)
