---
title: Proxy en executor
description: Hoe opdrachten uit de browser en van een thin client via een opdrachtdienst lopen die haar identiteit bewijst voordat er iets naartoe wordt gestuurd
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: nl
sourceHash: "fdd407b762b26c62"
---

# Proxy en executor

Standaard draait `rdc` op de machine van de beheerder, met diens configuratie en SSH-sleutels, en maakt het rechtstreeks verbinding met de servers. Het proxymodel splitst dit in tweeën: een thin client en een **opdrachtdienst** (de executor) die het werk uitvoert. De knop Uitvoeren van de [webconsole](/nl/docs/web-console) en de optie `--proxy` van de CLI zijn allebei thin clients en spreken hetzelfde protocol.

## De bedoeling van een opdracht

Een thin client stuurt de identificatie van de opdracht (haar pad in het CLI-contract, bijvoorbeeld `repo up`) en de parameters. De opdrachtdienst zoekt de opdracht op in hetzelfde contract en voert haar uit via haar eigen SSH-verbinding. De uitvoer stroomt terug naar de client.

De opdrachtdienst is de CLI, als server gestart met `rdc serve`, in een van twee opstellingen:

- **`--mode daemon`** draait op een host die de organisatie zelf beheert die u aanmeldt zoals elke CLI (zie [Aanmelden en synchroniseren](/nl/docs/config-storage-sync)). SSH verlaat nooit het netwerk van de organisatie, en geen enkel systeem van Rediacc ziet een geheim. De dienst heeft `REDIACC_TOKEN` nodig, ingesteld op een accounttoken met de rechten `proxy:exec` en `audit:write`, aangemaakt door een eigenaar of beheerder, en luistert op `127.0.0.1`, tenzij `--host` anders aangeeft. Een adres dat geen loopback is, wordt geweigerd tenzij `--tls-cert` en `--tls-key` zijn opgegeven; in dat geval biedt de daemon HTTPS aan, zodat bearertokens nooit onversleuteld over een netwerk gaan.
- **`--mode container`** draait in een container die Rediacc in elke regio host, met een aparte container voor elke organisatie. De container slaat geen configuratiesleutel op. Hij opent delen van de configuratie in zijn werkgeheugen terwijl hij werkt: [wat de dienst opent, en hoe lang](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Gehoste sessies

De gehoste opdrachtdienst ontvangt nooit de organisatiesleutel.

1. **Bewezen identiteit.** De dienst ondertekent haar sessieaanbod, en de browser of CLI controleert de handtekening aan de hand van sleutels die in de client zijn ingebouwd. Een herschreven aanbod komt niet door de controle, en er wordt niets naartoe gestuurd.
2. **Gebonden sessie.** Materiaal dat voor één sessie, organisatie en doel is verzonden, gaat in een andere niet open.
3. **Sleutels voor delen van de configuratie.** Bij elke opdracht stuurt de client de opdracht, de goedkeuring ervan en de sleutels van de configuratiedelen die de dienst daarvoor opent. De dienst houdt deze delen vast totdat de opdracht is beëindigd. De AI-chat, geplande uitvoeringen en externe MCP hebben [hun eigen regels](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Verzegelde uitvoer.** De uitvoer komt versleuteld terug, zodat de accountserver en de edge alleen versleutelde tekst vervoeren.
5. **Limieten.** Een sessie eindigt na 30 minuten inactiviteit, na hooguit 8 uur en wanneer de configuratie in de browser wordt vergrendeld.

Een sessie hoort bij één machtiging en één team. Een gebruiker in twee teams krijgt twee sessies met twee configuraties, en de configuratie van het ene team wordt nooit aan het andere geleverd. Een machtiging blijft 30 minuten na het laatste gebruik geldig. Als de executor een sessie niet meer kent (`EXECUTOR_SESSION_UNKNOWN`, bijvoorbeeld na een herstart), opent de CLI een nieuwe en herhaalt ze de opdracht één keer.

Bij een gevaarlijke opdracht hoort een goedkeuring die met de goedkeuringssleutel van het lid voor precies die opdracht is ondertekend, en de dienst gebruikt elke goedkeuring één keer. Werk zonder toezicht, zoals geplande routines en machtigingen voor agents, ontvangt de machines en repository's die ervoor zijn goedgekeurd, met de SSH-sleutel, de instellingen en het statusdeel van de configuratie.

## Wijzigingen in de configuratie

Een opdracht die een repository aan de configuratie toevoegt, zoals `repo create` of `repo fork`, slaat de wijziging in de configuratieopslag op voordat ze een machine aanraakt. `repo delete` werkt eerst op de machine en wijzigt daarna de configuratie. Als die wijziging niet kan worden opgeslagen, blijft de vermelding staan, en een tweede `rdc repo delete` zonder `--proxy` handelt dit af. De gehoste dienst heeft geen sleutel waarmee een configuratie kan worden opgeslagen. Hij geeft de wijziging terug, en de browser of `rdc` controleert die en slaat ze op, binnen wat het team van het lid mag wijzigen. Een gelijktijdige wijziging vanaf een ander apparaat wordt samengevoegd en opnieuw geprobeerd. Een wijziging via externe MCP wacht, verzegeld, totdat een persoon die in de browser goedkeurt. Als een nieuwe repository niet kan worden opgeslagen, stopt de opdracht voordat er iets op de machine gebeurt en meldt ze `CONFIG_WRITE_UNAVAILABLE` of `CONFIG_WRITE_FAILED`, zodat er geen volume of fork zonder vermelding in de configuratie bestaat. Een time-out of verbroken stroom verwijdert nooit een repositoryvermelding waarvan de taak misschien nog draait. Een wijzigende opdracht mislukt ook met `AUDIT_UNAVAILABLE` als haar auditgebeurtenis niet kan worden afgeleverd.

## Wat via een proxy kan worden uitgevoerd

Elke opdracht in het contract heeft een kenmerk `proxyCapable`, en de opdrachtdienst dwingt dat af, wat de client ook stuurt.

| Soort opdracht | Geschikt voor proxy |
|---|:---:|
| Op het machinevlak, niet-interactief (deploy, back-up, status, logboeken) | Ja |
| Op het configuratievlak, in het contract gemarkeerd voor gebruik op afstand (zoals `config show`, `config set`, `machine add`) | Ja |
| Op het configuratievlak, niet gemarkeerd (zoals `config edit`; de webconsole stuurt deze naar haar configuratie-editor) | Nee |
| Interactief (terminals, VS Code-sessies) | Nee, er is geen TTY |
| Overdrachten aan de clientkant, zoals `rdc repo sync` | Nee, de executor heeft geen toegang tot de bestanden van de client |

De webconsole leest hetzelfde kenmerk om te bepalen of een opdracht een knop Uitvoeren krijgt.

## Goedkeuring met een passkey via `--proxy`

Vraagt een opdracht om een passkey, bijvoorbeeld voor een wijziging aan een originele app, dan toont `rdc --proxy` de link naar de goedkeuringspagina, een QR-code en een controlecode, en wacht. De pagina toont dezelfde controlecode; beide worden vóór het bevestigen vergeleken. De goedkeuring geldt voor precies deze opdracht, die daarna één keer wordt uitgevoerd. Een opdracht die een vraag stelt, eindigt zonder iets te wijzigen. Een ja start een nieuwe uitvoering met een eigen goedkeuring. Sommige opdrachten kunnen niet op deze manier worden goedgekeurd en worden geweigerd, waaronder opdrachten die geen server noemen, zoals die voor een cluster of datastore, en `rdc repo migrate`. Een AI-agent of een script zonder terminal krijgt de vraag niet.

## Bekende machines en toegang

De opdrachtdienst weigert een machine zonder vastgelegde hostidentiteit (`SSH_HOST_KEY_UNPINNED`). Leg die één keer vast met `rdc machine scan-keys <machine>`, of bevestig de vingerafdruk in de webconsole. Machinepassen, beperkingen op bronadressen en de bijbehorende fouten staan in [Toegang van de executor en machinepassen](/nl/docs/proxy-and-executor-access).

## Taken

Elke opdracht op het machinevlak draait als een taak op de machine, zodat een verbroken verbinding het werk nooit stopt. Korte taken geven hun resultaat in hetzelfde verzoek terug, en langere geven een taak-id terug waarmee u de status opvraagt of op het einde wacht. Zie [Taken, tickets en polling](/nl/docs/proxy-and-executor-jobs).

## Gerelateerd

- [Webconsole](/nl/docs/web-console)
- [Configuratieopslag](/nl/docs/config-storage)
- [Beveiligingsmodel](/nl/docs/security-model)
