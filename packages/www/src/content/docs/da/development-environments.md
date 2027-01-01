---
title: "Udviklingsmiljøer, der starter på få sekunder"
description: "Fork et produktionsrepository til et isoleret engangsmiljø til udvikling på få sekunder, med de samme data og tjenester."
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: da
sourceHash: "18f994c9e44e7db7"
---

# Udviklingsmiljøer, der starter på få sekunder

Stagingmiljøer glider væk fra produktionen på grund af manuelle ændringer, versioner, der ikke passer sammen, og forældede data. En [fork](/da/docs/repositories) undgår det: den er en kopi af et repository, der deler uændrede data med sin kilde, så miljøet starter på få sekunder ud fra de rigtige data og de rigtige tjenestedefinitioner og optager næsten ingen ekstra diskplads, før det afviger.

> Denne side beskriver et anvendelseseksempel, ikke en kundecase.

## Hvad en fork giver en udvikler

- **Samme forhold som i produktion.** Forken har det overordnede repositorys filer, databaser og compose-definitioner, som de var, da der blev forket.
- **Hastighed.** Det tager omtrent lige lang tid at forke et repository på 1 GB og et på 100 GB. `--up` monterer og starter tjenesterne i samme trin.
- **Isolation.** Forken har sin egen Docker-daemon og sine egne private adresser. Arbejdet i den kan ikke røre det overordnede repository.
- **Lave omkostninger.** Delte blokke gemmes én gang, så kun ændringer optager plads.
- **Sikre adgangsoplysninger.** [Hemmeligheder i repositories](/da/docs/repositories-secrets) kopieres ikke til forks, så en udviklingskopi kan ikke optræde som produktionens identitet over for eksterne tjenester.

Adgangsoplysninger, der er skrevet til filer inde i repositoryet, kopieres med dataene. Se [Hvad Rediacc ikke isolerer](/da/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Opret og kassér et miljø

1. Fork repositoryet, og start det:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Læs proxyruterne i outputtet, eller kør `rdc machine status server-1 --containers`. Forkens ruter ligger under det overordnede repositorys subdomæne, for eksempel `api-fork-feature-x.my-app.server-1.example.com`.
3. Arbejd i forken. `rdc repo diff my-app:feature-x` viser, hvilke filer der er ændret.
4. Fjern den, når du er færdig:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

De samme kommandoer kan køres fra et script eller et CI-job, fordi `rdc` er et kommandolinjeværktøj. Tilføj `--no-wait` til `--up`, når næste trin ikke kræver, at tjenesterne er klar.

## Gem en tilstand, der er værd at gemme

En fork, der viser sig nyttig, kan fryses til et navngivet commit og checkes ud igen senere. Se [Git-lignende branching](/da/docs/repo-branching).

## Relateret

- [Repositories](/da/docs/repositories)
- [Git-lignende branching](/da/docs/repo-branching)
- [rdc repo diff](/da/docs/repo-diff)
- [Gendannelse tilbage i tiden](/da/docs/time-travel-recovery)
- [Opgraderinger uden risiko](/da/docs/risk-free-upgrades)
