---
title: Obevakat fönster och maskinnyckel
description: "Låt agenten fortsätta arbeta över natten när ingen är där: ett fönster på 8, 12 eller 24 timmar eller en maskinnyckel, och riskerna med båda."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: sv
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Som standard händer ingenting på ett teams maskiner när ingen är på plats. En teamadministratör kan låta agenten fortsätta arbeta obevakad under ett bestämt fönster, och en ägare i organisationen kan i stället välja en maskinnyckel, som fungerar i högst 30 dagar. Båda gäller bara säkra åtgärder som får köras automatiskt ([Agentiska arbetsflöden](/sv/docs/agentic-operations#findings)).

## Öppna ett fönster

1. Vid upplåsningen kryssar en teamadministratör i **Låt agenten arbeta när ingen är här**.
2. Välj 8, 12 eller 24 timmar.
3. Läs varningen nedan och kryssa i dess ruta. Den är inte ikryssad från början, och fönstret öppnas först när den är ikryssad. Godkännandet registreras med textens version, tidpunkten, användaren och organisationen. Om texten får en ny version får du frågan igen före nästa användning.

Under fönstret:

- Exekveraren öppnar de godkända maskinerna och repositoryna, konfigurationens SSH-nyckel och inställningar i sitt arbetsminne ([detaljer](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Godkännandet ligger förseglat på kontoservern tills det upphör att gälla.
- Den kör kontrollerna med teamets intervall och utför bara säkra åtgärder.
- Alla andra åtgärder och alla val som kan leda till dataförlust väntar som ett frågekort i den automatiska chatten, och teamets administratörer får ett meddelande och ett larm.
- Exekveraren rapporterar varannan minut. Ett fönster som har varit tyst i 10 minuter markeras som stoppat, ett fynd om att agenten har stannat öppnas, och både administratören som öppnade fönstret och teamets administratörer larmas.

## När fönstret slutar

Exekveraren påbörjar inget nytt arbete och ber administratören som öppnade fönstret att välja ett av två svar. **Fortsätt tills den pågående uppgiften är klar (högst 2 timmar)** låter den pågående uppgiften fortsätta tills den är klar, som längst tills godkännandet upphör att gälla, och tar sedan bort containern. **Ta bort containern nu** tar bort den direkt. När arbetet har avslutats släpper exekveraren de öppnade delarna av konfigurationen. Agentens chatthistorik sparas.

## Risker

Medan ingen ser på kan agenten stoppa en tjänst, radera data som en åtgärd berör eller göra en felaktig ändring. Rediacc använder AI, och AI kan göra fel. Rediaccs villkor gäller för allt som agenten gör i ett fönster.

Steg som kan leda till dataförlust täcks aldrig av ett fönster, ett tillstånd eller en behörighet. Varje sådant steg ställer sin egen fråga när det körs. Läget är avstängt för alla installationer tills den gällande samtyckestexten har markerats som granskad av Rediacc, och alternativet är inaktiverat fram till dess, med den orsaken angiven.

## Maskinnyckeln

En ägare i organisationen kan välja en nyckel som maskinen håller, för obevakade kontroller utan fönster. Den öppnar de godkända maskinerna och repositoryna, konfigurationens SSH-nyckel och inställningar, och den innehåller inte organisationsnyckeln. Den har samma begränsning till säkra åtgärder och samma krav på att texten är granskad.

Risktexten är strängare: tills den återkallas eller upphör att gälla (efter högst 30 dagar) kan nyckeln på maskinen öppna de godkända maskinerna och repositoryna med deras hemligheter. Godkännandet registreras separat, och nyckeln visas med knappen **Återkalla**. En stulen nyckel är ett intrång, och ägaren informeras genom intrångsmeddelandet. Aktivera den bara på en maskin som är betrodd både fysiskt och administrativt.

## Relaterat

- [Agentiska arbetsflöden](/sv/docs/agentic-operations)
- [Säkerhetsmeddelanden](/sv/docs/security-advisories)
- [Säkerhetsmodell](/sv/docs/security-model)
