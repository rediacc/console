---
title: Veiligheid en vangrails voor AI-agents
description: >-
  Hoe Rediacc voorkomt dat AI-codeassistenten geheimen lekken, inloggegevens
  overschrijven of rechten uitbreiden: één beslissing voor elk kanaal, een
  opt-in plus een beleidsplafond, en een auditlogboek met hashketen.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: nl
sourceHash: "deb45322557afc46"
---

Wanneer Claude Code, Cursor, Gemini CLI, Copilot CLI of een vergelijkbare assistent `rdc` bestuurt, merkt de CLI dat en past hij strengere regels toe dan voor een mens aan het toetsenbord. De vangrails blijven gelden, ook als de agent zich eruit probeert te praten.

## Wat agents wel en niet kunnen

- **Toegestaan:** de configuratie lezen met verborgen geheimen (`config show`, `config field get`), en `config field set` als alleen openbare velden wijzigen, of als de juiste `--current` wordt meegegeven.
- **Geweigerd, met een alternatief voor een mens:** elke `--reveal` (gebruik `--digest`), en `term connect <machine>` zonder repository (maak een fork van een repository en maak verbinding met de fork).
- **Geweigerd, zonder mogelijkheid tot omzeilen:** `config edit` in elke vorm, `config field rotate`, het terugzetten van de back-up van een configuratie en `vault disable`. Dat geldt ook voor het wijzigen van het beleid, de accountserver, de koppeling met de configuratieopslag, het adres van een AI-provider, de bron van een cloudprovidermodule of het pad van het programma dat rdc op machines installeert. Een mens doet deze dingen in een terminal.
- **Geweigerd zonder opt-in:** een grand-repository (productie) wijzigen, wijzigen wie op een machine mag inloggen (`config access`, `machine access`), en bewerkingen voor de levenscyclus van clusters of datastores.

Elke weigering wordt in het [auditlogboek](/nl/docs/ai-agents-safety-audit) geschreven. Bewerkingen van het hele configuratiedocument zijn voor agents niet mogelijk, omdat de configuratie de schijfsleutel van elke repository bevat.

## Hoe agents worden herkend

De CLI behandelt een proces als agent wanneer `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` of `COPILOT_CLI` gelijk is aan `1`, of wanneer `CURSOR_TRACE_ID` is ingesteld, in de eigen omgeving of, op Linux, in de omgeving van een bovenliggend proces. Een agent die zijn eigen variabelen wist, wordt dus nog steeds herkend. De herkenning kan niet worden uitgeschakeld, en externe MCP-aanroepen tellen altijd als aanroepen van een agent.

## Eén beslissing: opt-in en beleidsplafond

De CLI, beide MCP-servers, `rdc --proxy` en de webconsole delen één beslissing, dus ze weigeren dezelfde dingen en staan dezelfde dingen toe. Een agent handelt alleen waar beide voorwaarden gelden.

1. **Het beleidsplafond.** Het organisatiebeleid, verder ingeperkt door het teambeleid, bepaalt welke opdrachten, machines en repository's een aanroeper mag gebruiken, en of wijzigingen aan grand-repository's en clusterbewerkingen überhaupt zijn toegestaan. Zonder beleidsrecord mogen eigenaren en beheerders handelen en leden niet. Via de opdrachtdienst vraagt een wijziging aan een originele app dan om de passkey van een mens voor die ene stap. Geen enkele verbonden AI doet zo'n wijziging, en ook geen taak die zonder mens draait. Alleen eigenaren en beheerders schrijven het organisatiebeleid van een opgeslagen configuratie, een teambeheerder kan ook het beleid van dat team schrijven, en een lokaal configuratiebestand kan een eigen beleid bevatten, dat `rdc` alleen door een mens laat wijzigen ([Beveiligingsmodel](/nl/docs/security-model#policy)).
2. **De opt-in van een mens.** Binnen het plafond noemt een mens de grand-repository of het cluster dat de agent mag wijzigen.
   - **Lokale agents:** exporteer `REDIACC_ALLOW_GRAND_REPO` (namen van repository's, of `*`) of `REDIACC_ALLOW_CLUSTER_OPS` (namen van clusters, of `*`) in de terminal en start dan de agent. Een variabele die de agent halverwege de sessie instelt, telt niet.
   - **Externe agents:** de opt-ins horen bij de machtiging ([Externe MCP-server](/nl/docs/ai-agents-mcp-remote)).

Een opt-in verruimt het plafond nooit. Forks hebben geen opt-in nodig, en een repository die de CLI niet kan herkennen, telt als grand.

De controle is op Windows zwakker dan op Linux en macOS. Als de CLI een opt-in niet kan verifiëren, wijst hij deze af en meldt hij dat verificatie niet beschikbaar was; `rdc` opnieuw installeren lost dat op.

Een destructieve wijziging aan een grand-repository, zoals `repo delete`, vraagt nog steeds eerst om bevestiging: een MCP-client toont een vraag, en op de CLI voert de mens de opdracht opnieuw uit met `--confirm-grand <repo>`.

Elke weigering heeft een stabiele foutcode zoals `POLICY_DENIED`, `GRAND_REPO_DENIED` of `AGENT_OPT_IN_MISSING`, zodat een script op de code kan vertakken ([JSON-uitvoer](/nl/docs/ai-agents-json-output)).

## Grenzen van het gedragsmodel

De vangrails werken op gedrag, niet cryptografisch. Een agent die draait als dezelfde gebruiker als het configuratiebestand, kan het bestand rechtstreeks lezen en wijzigen, inclusief het lokale beleid ervan. Gebruik voor cryptografische handhaving de [versleutelde configuratieopslag](/nl/docs/config-storage), waar de server een schrijfactie weigert waarvan de voorwaarde `--current` niet klopt.

## Wat Rediacc niet isoleert

De vangrails beschermen de eigen resources van Rediacc, niet de diensten van derden waarvan de inloggegevens in een repository staan. Een fork kopieert de schijf van de bovenliggende repository, inclusief `.env`-bestanden. Zie [Geheimen, maskering en forks](/nl/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Gerelateerd

- [Geheimen, maskering en forks](/nl/docs/ai-agents-safety-secrets)
- [Auditlogboek](/nl/docs/ai-agents-safety-audit)
- [MCP-server instellen](/nl/docs/ai-agents-mcp)
- [Beveiligingsmodel](/nl/docs/security-model)
