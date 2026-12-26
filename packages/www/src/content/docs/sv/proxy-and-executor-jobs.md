---
title: Jobb, biljetter och förfrågningar om status
description: Hur kommandon på maskinnivå körs som jobb, hur klienter ansluter igen och vad som händer med uppföljningsstegen
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: sv
sourceHash: "5d54f2b562339fb8"
---

# Jobb, biljetter och förfrågningar om status

Varje kommando på maskinnivå körs som ett jobb på maskinen. En bruten anslutning stoppar aldrig arbetet, och vilken klient som helst kan ta upp jobbet igen med hjälp av dess id. Körningsmodellen beskrivs i [Proxy och exekverare](/sv/docs/proxy-and-executor).

## Anslutningsfönstret

Exekveraren strömmar ett jobbs händelser i upp till 20 sekunder, med ett livstecken var 10:e sekund när inget annat skickas.

- Ett jobb som blir klart inom fönstret returnerar resultatet i samma förfrågan.
- Ett längre jobb returnerar `state: running` med jobbets id, efter en rad som anger maskinen och eventuella överlappande jobb.

Klienten frågar sedan efter händelser efter den sista rad den såg, med allt längre paus mellan tomma svar, och kan avbryta jobbet. Båda anropen tillämpar samma policy som kommandot som startade jobbet.

## Hantera jobb från CLI:t

Varje anrop skriver en biljett i CLI:ts konfigurationskatalog.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` avslutas med jobbets slutkod. Om jobbet lyckades men ett uppföljningssteg misslyckades eller fortfarande väntar, avslutas kommandot med 1. Trycker du Ctrl-C medan du följer ett jobb kopplas du ifrån utan att jobbet avbryts.

## Uppföljningssteg

Arbete som följer efter ett jobb, till exempel att spara ett resultat i konfigurationen eller skriva ut en lista, är ett **steg** som registreras på biljetten och på maskinen. Ett steg körs en gång, på den plats som först ser att jobbet är klart: kommandot självt, `rdc job wait`, notisen som nästa kommando skriver ut eller exekverarens statusförfrågan.

- Ett steg för lyckat utfall körs bara när jobbet lyckades. Ett steg för misslyckat utfall, till exempel en återrullning, körs bara när jobbet misslyckades eller avbröts.
- Ett jobb som blir klart inom anslutningsfönstret slutför sina steg även om klienten har kopplat ifrån.
- Stegen körs bara för konfigurationen som startade jobbet. Alla andra konfigurationer visar `N steps pending for config <name>`.
- Nästa kommandos notis kör väntande steg i upp till 20 sekunder, endast i interaktiva körningar med textutdata. Med `-o json`, `-q` eller MCP körs inget, och `steps pending: rdc job wait <id>` skrivs ut på stderr.
- Ett steg som körs efter att dess kommando har avslutats gör ingenting om det som steget var avsett för har ändrats sedan dess. Innan det tar bort något för gott frågar det en person vid en terminal; när ingen person kan svara tar det inte bort det och anger vilket kommando som ska köras.
- Medan stegen väntar fortsätter tjänsten att köras, men DNS-namn, synkronisering av certifikat, URL-listan efter `repo up`, säkerhetskopieringsscheman för en fork, migrering eller återställning och basposten för nästa push dröjer. `rdc job list` visar `steps pending`.

## Överlappande jobb

En start som överlappar ett pågående jobb på samma repository eller maskin skriver ut en varning med kommandot som ansluter till det. När överlappningspolicyn vägrar starten avslutas kommandot med 15 (`BUSY`), och avslaget listar de överlappande jobben.

## Kommandon som inte är jobb

Interaktiva kommandon (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), överföringar på klientsidan (`repo sync upload`, `download` och `status`, `backup upload` och `download`), `job`-kommandona, `serve`, `cluster kubeconfig` och `machine access push` körs inte som jobb. De lokala OpenTofu-delarna av `machine provision` och `deprovision` körs på klienten. Alla andra kommandon på maskinnivå är jobb.

## Lagringstid

| Jobb | Sparas i |
|---|---|
| Avslutat jobb som bara läser | 1 timme |
| Alla andra avslutade jobb | 7 dagar |
| Jobb med ett steg som ingen har tagit hand om | 7 dagar |
| Pågående jobb | Rensas aldrig |

Jobblagret rymmer högst 2000 avslutade jobb och 256 MiB. De äldsta tas bort först, och jobb med steg som ingen har tagit hand om hoppas över. Rensningen körs när ett jobb startar, högst en gång i timmen.

## Relaterat

- [Proxy och exekverare](/sv/docs/proxy-and-executor)
- [Webbkonsolen](/sv/docs/web-console)
- [Exekverarens åtkomst och maskinpass](/sv/docs/proxy-and-executor-access)
