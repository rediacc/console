---
title: Säkerhet och spärrar för AI-agenter
description: >-
  Så hindrar Rediacc AI-kodassistenter från att läcka hemligheter, skriva över
  inloggningsuppgifter eller höja sina rättigheter: ett beslut för alla vägar in,
  opt-in plus ett policytak och en hashkedjad granskningslogg.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: sv
sourceHash: "deb45322557afc46"
---

När Claude Code, Cursor, Gemini CLI, Copilot CLI eller en liknande assistent styr `rdc` upptäcker CLI:t det och tillämpar strängare regler än för en människa vid tangentbordet. Spärrarna håller även när agenten försöker prata sig förbi dem.

## Vad agenter får och inte får göra

- **Tillåtet:** att läsa konfigurationen med maskerade hemligheter (`config show`, `config field get`) och att köra `config field set` när bara offentliga fält ändras, eller när rätt `--current` följer med.
- **Nekas, med ett alternativ för en människa:** all användning av `--reveal` (använd `--digest`) och `term connect <machine>` utan ett repository (forka ett repository och anslut till forken).
- **Nekas, utan undantag:** `config edit` i alla former, `config field rotate`, återställning av en konfigurations säkerhetskopia och `vault disable`. Detsamma gäller att ändra policyn, kontoservern, kopplingen till konfigurationslagret, adressen till en AI-leverantör, källan för en molnleverantörsmodul eller sökvägen till programmet som rdc installerar på maskiner. En människa gör detta i en terminal.
- **Nekas utan opt-in:** att ändra ett grand-repository (produktion), att ändra vem som får logga in på en maskin (`config access`, `machine access`) och livscykelåtgärder för kluster eller datalager.

Varje nekande skrivs till [granskningsloggen](/sv/docs/ai-agents-safety-audit). Det finns ingen väg för en agent att redigera hela konfigurationsdokumentet, eftersom konfigurationen innehåller disknyckeln för varje repository.

## Så upptäcks agenter

CLI:t behandlar en process som en agent när `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` eller `COPILOT_CLI` är `1`, eller när `CURSOR_TRACE_ID` är satt, i processens egen miljö eller, på Linux, i miljön för någon överordnad process. En agent som tömmer sina egna variabler upptäcks alltså ändå. Upptäckten kan inte stängas av, och fjärranrop via MCP räknas alltid som agentanrop.

## Ett beslut: opt-in och policytak

CLI:t, båda MCP-servrarna, `rdc --proxy` och webbkonsolen delar ett och samma beslut, så de nekar och tillåter samma saker. En agent får bara agera när båda villkoren är uppfyllda.

1. **Policytaket.** Organisationens policy, begränsad av teamets policy, avgör vilka kommandon, maskiner och repositoryn en anropare får använda och om ändringar i grand-repositoryn och klusteråtgärder alls är tillåtna. Utan en policypost får ägare och administratörer agera, men inte medlemmar. Via kommandotjänsten kräver en ändring av en originalapp sedan en människas passkey för just det steget. Ingen ansluten AI gör en sådan ändring, och det gör inte heller någon uppgift som körs utan en människa. Bara ägare och administratörer skriver organisationens policy för en lagrad konfiguration, en teamadministratör kan också skriva policyn för sitt team, och en lokal konfigurationsfil kan ha en egen policy, som `rdc` bara låter en människa ändra ([Säkerhetsmodell](/sv/docs/security-model#policy)).
2. **Människans opt-in.** Inom taket anger en människa vilket grand-repository eller kluster agenten får ändra.
   - **Lokala agenter:** exportera `REDIACC_ALLOW_GRAND_REPO` (namn på repositoryn, eller `*`) eller `REDIACC_ALLOW_CLUSTER_OPS` (namn på kluster, eller `*`) i terminalen och starta sedan agenten. En variabel som agenten sätter under sessionen räknas inte.
   - **Fjärragenter:** opt-in ingår i behörigheten ([Fjärr-MCP-server](/sv/docs/ai-agents-mcp-remote)).

En opt-in vidgar aldrig taket. Forkar behöver ingen opt-in, och ett repository som CLI:t inte kan identifiera räknas som grand.

Kontrollen är svagare på Windows än på Linux och macOS. Om CLI:t inte kan verifiera en opt-in nekas den, och CLI:t meddelar att verifieringen inte var tillgänglig. Installera om `rdc` för att åtgärda det.

En destruktiv ändring i ett grand-repository, till exempel `repo delete`, kräver ändå en bekräftelse först: en MCP-klient visar en fråga, och i CLI:t kör människan om kommandot med `--confirm-grand <repo>`.

Varje nekande har en stabil felkod som `POLICY_DENIED`, `GRAND_REPO_DENIED` eller `AGENT_OPT_IN_MISSING`, så att ett skript kan styra efter koden ([JSON-utdata](/sv/docs/ai-agents-json-output)).

## Gränser för beteendemodellen

Spärrarna styr beteendet och är inte kryptografiska. En agent som körs som samma användare som äger konfigurationsfilen kan läsa och ändra filen direkt, även dess lokala policy. Behöver du kryptografiskt skydd använder du det [krypterade konfigurationslagret](/sv/docs/config-storage), där servern nekar en skrivning vars villkor i `--current` inte stämmer.

## Det här isolerar Rediacc inte

Spärrarna skyddar Rediaccs egna resurser, inte tjänster från tredje part vars inloggningsuppgifter ligger i ett repository. En fork kopierar originalets disk, inklusive `.env`-filer. Se [Hemligheter, maskering och forkar](/sv/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Relaterat

- [Hemligheter och maskering](/sv/docs/ai-agents-safety-secrets)
- [Granskningslogg](/sv/docs/ai-agents-safety-audit)
- [Konfigurera MCP-servern](/sv/docs/ai-agents-mcp)
- [Säkerhetsmodell](/sv/docs/security-model)
