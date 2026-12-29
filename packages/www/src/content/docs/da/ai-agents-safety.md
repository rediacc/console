---
title: Sikkerhed og værn for AI-agenter
description: >-
  Sådan forhindrer Rediacc AI-kodeassistenter i at lække hemmeligheder,
  overskrive adgangsoplysninger eller udvide deres rettigheder: én afgørelse for
  alle indgange, et tilvalg plus et politikloft og en hash-kædet revisionslog.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: da
sourceHash: "deb45322557afc46"
---

Når Claude Code, Cursor, Gemini CLI, Copilot CLI eller en lignende assistent styrer `rdc`, registrerer CLI'en det og anvender et strengere regelsæt end for et menneske ved tastaturet. Værnene holder, også når agenten prøver at argumentere sig uden om dem.

## Hvad agenter kan og ikke kan

- **Tilladt:** at læse konfigurationen med hemmeligheder skjult (`config show`, `config field get`) og at bruge `config field set`, når kun offentlige felter ændres, eller når den korrekte `--current` følger med.
- **Afvist, med et alternativ for mennesker:** enhver `--reveal` (brug `--digest`) og `term connect <machine>` uden et repository (fork et repository, og forbind til forken).
- **Afvist, kan ikke tilsidesættes:** `config edit` i enhver form, `config field rotate`, gendannelse af en konfigurations sikkerhedskopi og `vault disable`. Det samme gælder ændring af politikken, kontoserveren, forbindelsen til konfigurationslageret, adressen på en AI-udbyder, kilden til et cloududbydermodul eller stien til det program, som rdc installerer på maskiner. Et menneske gør disse ting i en terminal.
- **Afvist uden et tilvalg:** ændring af et grand-repository (produktion), ændring af, hvem der må logge ind på en maskine (`config access`, `machine access`), og livscyklushandlinger på klynger eller datastores.

Hver afvisning skrives til [revisionsloggen](/da/docs/ai-agents-safety-audit). Redigering af hele konfigurationsdokumentet har ingen vej for agenter, fordi konfigurationen indeholder disknøglen til hvert repository.

## Sådan registreres agenter

CLI'en behandler en proces som en agent, når `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` eller `COPILOT_CLI` er `1`, eller når `CURSOR_TRACE_ID` er sat, enten i processens eget miljø eller, på Linux, i miljøet for en hvilken som helst overordnet proces, så en agent, der rydder sine egne variabler, stadig registreres. Registreringen kan ikke slås fra, og kald til fjern-MCP tæller altid som agentkald.

## Én afgørelse: tilvalg og politikloft

CLI'en, begge MCP-servere, `rdc --proxy` og webkonsollen deler én afgørelse, så de afviser og tillader det samme. En agent handler kun, hvor begge betingelser er opfyldt.

1. **Politikloftet.** Organisationens politik, indsnævret af teamets politik, afgør, hvilke kommandoer, maskiner og repositories en kalder må bruge, og om ændringer af grand-repositories og klyngehandlinger overhovedet er tilladt. Uden en politikpost må ejere og administratorer handle, og medlemmer må ikke. Gennem kommandotjenesten kræver en ændring af en original app derefter et menneskes adgangsnøgle til netop det trin. Ingen tilsluttet AI foretager en sådan ændring, og det gør ingen opgave, der kører uden et menneske, heller. Kun ejere og administratorer skriver organisationens politik for en gemt konfiguration, en teamadministrator kan også skrive teamets politik, og en lokal konfigurationsfil kan have sin egen politik, som `rdc` kun lader et menneske ændre ([Sikkerhedsmodel](/da/docs/security-model#policy)).
2. **Menneskets tilvalg.** Inden for loftet angiver et menneske det grand-repository eller den klynge, agenten må ændre.
   - **Lokale agenter:** eksportér `REDIACC_ALLOW_GRAND_REPO` (repository-navne eller `*`) eller `REDIACC_ALLOW_CLUSTER_OPS` (klyngenavne eller `*`) i terminalen, og start derefter agenten. En variabel, som agenten sætter midt i sessionen, tæller ikke.
   - **Fjernagenter:** tilvalgene er en del af tilladelsen ([Fjern-MCP-server](/da/docs/ai-agents-mcp-remote)).

Et tilvalg udvider aldrig loftet. Forks kræver intet tilvalg, og et repository, som CLI'en ikke kan identificere, tæller som grand.

Kontrollen er svagere på Windows end på Linux og macOS. Hvis CLI'en ikke kan verificere et tilvalg, afviser den det og oplyser, at verificeringen ikke var tilgængelig. Geninstallation af `rdc` løser det.

En destruktiv ændring af et grand-repository, for eksempel `repo delete`, spørger stadig først: en MCP-klient beder om bekræftelse, og i CLI'en kører mennesket kommandoen igen med `--confirm-grand <repo>`.

Hver afvisning har en stabil fejlkode som `POLICY_DENIED`, `GRAND_REPO_DENIED` eller `AGENT_OPT_IN_MISSING`, så et script kan reagere på koden ([JSON-output](/da/docs/ai-agents-json-output)).

## Grænser for den adfærdsbaserede model

Værnene er adfærdsbaserede, ikke kryptografiske. En agent, der kører som samme bruger som konfigurationsfilen, kan læse og ændre filen direkte, også dens lokale politik. Vil du have kryptografisk håndhævelse, så brug det [krypterede konfigurationslager](/da/docs/config-storage), hvor serveren afviser en skrivning, hvis forudsætningen `--current` ikke passer.

## Hvad Rediacc ikke isolerer

Værnene beskytter Rediaccs egne ressourcer, ikke tredjepartstjenester, hvis adgangsoplysninger ligger i et repository. En fork kopierer det overordnede repositorys disk, inklusive `.env`-filer. Se [Hemmeligheder, maskering og forks](/da/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Relateret

- [Hemmeligheder og maskering](/da/docs/ai-agents-safety-secrets)
- [Revisionslog](/da/docs/ai-agents-safety-audit)
- [Opsætning af MCP-serveren](/da/docs/ai-agents-mcp)
- [Sikkerhedsmodel](/da/docs/security-model)
