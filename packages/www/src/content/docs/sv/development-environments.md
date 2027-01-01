---
title: Utvecklingsmiljöer som startar på några sekunder
description: Forka ett produktionsrepository till en isolerad utvecklingsmiljö som du kan kasta efteråt, på några sekunder, med samma data och tjänster.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: sv
sourceHash: "18f994c9e44e7db7"
---

# Utvecklingsmiljöer som startar på några sekunder

Stagingmiljöer glider isär från produktionen genom manuella ändringar, olika versioner och gamla data. Med en [fork](/sv/docs/repositories) slipper du det: den är en kopia av ett repository som delar oförändrade data med originalet, så miljön startar på några sekunder från riktiga data och riktiga tjänstedefinitioner och tar nästan inget extra diskutrymme förrän den börjar skilja sig.

> Den här sidan beskriver ett användningsfall, inte en kundberättelse.

## Vad en fork ger en utvecklare

- **Likhet med produktionen.** Forken har originalets filer, databaser och compose-definitioner från ögonblicket då den skapades.
- **Snabbhet.** Forkningen tar ungefär lika lång tid för ett repository på 1 GB som på 100 GB. `--up` monterar och startar tjänsterna i samma steg.
- **Isolering.** Forken har en egen Docker-daemon och egna privata adresser. Arbete i den kan inte påverka originalet.
- **Låg kostnad.** Delade block lagras en gång, så bara ändringar tar plats.
- **Säkra inloggningsuppgifter.** [Hemligheter för repositoryn](/sv/docs/repositories-secrets) kopieras inte till forkar, så en utvecklingskopia kan inte agera som produktionens identitet mot externa tjänster.

Inloggningsuppgifter som skrivits till filer i repositoryt kopieras tillsammans med övriga data. Se [Det här isolerar Rediacc inte](/sv/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Skapa och kasta en miljö

1. Forka repositoryt och starta det:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Läs proxyrutterna i utdata, eller kör `rdc machine status server-1 --containers`. Rutter för forkar ligger under originalets underdomän, till exempel `api-fork-feature-x.my-app.server-1.example.com`.
3. Arbeta i forken. `rdc repo diff my-app:feature-x` visar vilka filer som har ändrats.
4. Ta bort den när du är klar:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Samma kommandon kan köras från ett skript eller ett CI-jobb, eftersom `rdc` är ett kommandoradsverktyg. Lägg till `--no-wait` till `--up` när nästa steg inte behöver att tjänsterna är klara.

## Spara ett tillstånd som är värt att behålla

En fork som visar sig användbar kan frysas till en namngiven commit och checkas ut igen senare. Se [Git-liknande förgrening](/sv/docs/repo-branching).

## Relaterat

- [Repositoryn](/sv/docs/repositories)
- [Git-liknande förgrening](/sv/docs/repo-branching)
- [rdc repo diff](/sv/docs/repo-diff)
- [Återställning bakåt i tiden](/sv/docs/time-travel-recovery)
- [Riskfria uppgraderingar](/sv/docs/risk-free-upgrades)
