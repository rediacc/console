---
title: "Resourcelimieten van repository's"
description: "Begrens het geheugen, de CPU, de schijf-I/O en het aantal processen van een repository, en geef die een RAM-volume."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: nl
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Resourcelimieten van repository's

Een repository heeft standaard geen limiet voor geheugen, CPU of I/O, zodat één drukke repository resources kan wegnemen van de host en van alle andere repository's daarop. Een limiet begrenst de repository als geheel: haar containers, de `up()` en `down()` van de Rediaccfile en haar RAM-volume.

## Limieten instellen

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Optie | Betekenis |
|---|---|
| `--memory-max` | Maximum voor het geheugen (`10G`). Bij dat maximum wordt een van de containers van de repository door de OOM-killer gestopt, en niets buiten de repository |
| `--memory-high` | Remdrempel onder het maximum, waarboven geheugen harder wordt teruggevorderd |
| `--cpu-max` | Maximum voor de CPU in cores (`4`, `2.5`) of als percentage (`250%`) |
| `--io-max` | Maximum voor de schijf: een willekeurige combinatie van `rbps=`, `wbps=` (bytes per seconde), `riops=`, `wiops=` (bewerkingen per seconde) |
| `--pids-max` | Maximum voor het aantal processen |
| `--ram-volume` | Grootte van het RAM-volume (zie hieronder) |
| `--clear-limits` | Alle limieten en het RAM-volume verwijderen |
| `--force` | Een geheugenmaximum onder het huidige verbruik van de repository toestaan |

- De waarde `max` verwijdert één limiet, bijvoorbeeld `--memory-max max` of `--io-max wbps=max`.
- Een wijziging geldt voor de draaiende repository zonder herstart.
- Wordt het maximum bereikt, dan wordt alleen de container met het grootste proces gestopt. De andere containers en alle andere repository's blijven draaien.
- `rdc machine status` toont het geheugengebruik ten opzichte van het maximum, de OOM-kills en het RAM-volume, en noemt elke repository zonder geheugenmaximum.

## Wie limieten kan wijzigen

De containers, de Rediaccfile en de terminalsessies van de repository kunnen de limieten niet lezen en niet wijzigen. Een AI-agent die de limieten van een grand-repository wijzigt, heeft `REDIACC_ALLOW_GRAND_REPO` nodig, net als bij een padmachtiging. Voor een fork is niets nodig.

Een fork erft de limieten en het RAM-volume van zijn bovenliggende repository, dus een fork van een begrensde repository draait nooit onbegrensd.

## RAM-volume

`--ram-volume 8G` geeft de repository een RAM-schijf op `.ram` binnen haar koppelpunt. Containers koppelen een pad daarbinnen zoals elk ander pad in de repository, bijvoorbeeld `./.ram/data:/var/lib/data`.

De pagina's ervan tellen mee voor het geheugenmaximum, dus het maximum moet minstens 1 GB boven de grootte van het volume blijven. `--memory-max 10G --ram-volume 8G` wordt geaccepteerd, en `--memory-max 8G --ram-volume 8G` wordt geweigerd.

| Gebeurtenis | Wat er verloren gaat |
|---|---|
| `repo down --unmount`, geplande herstart | Alles wat `down()` niet opslaat |
| Crash, stroomuitval, ongeplande herstart | Alles sinds de laatste `down()` |
| Back-up of fork | Het volume is geen deel van de image. De `up()` van een fork herstelt wat de bovenliggende repository het laatst heeft opgeslagen |

Zolang het volume is aangekoppeld, krijgen `up()` en `down()` de variabele `REDIACC_RAM_DIR`. Het patroon: zet in `up()` opgeslagen gegevens alleen in `$REDIACC_RAM_DIR` terug als `$REDIACC_RAM_DIR/.restored` ontbreekt, en maak daarna die markering aan. Stop in `down()` de diensten en kopieer daarna de gegevens naar een map in de repository waar ze bewaard blijven.

## Uitgaand verkeer van forks

`--egress <policy>` bepaalt wat een fork op het netwerk mag bereiken: `none`, `registry`, `open` of een lijst met hosts, gescheiden door komma's. De images van een fork worden door zijn eigen Docker-daemon gedownload, uit bekende containerregistry's, onder elk beleid behalve `none`. `--egress-shells bound|exempt` bepaalt of terminal- en VS Code-shells dat beleid volgen.

Een fork waaraan niemand een beleid heeft gegeven, heeft `registry`: de fork zelf bereikt niets daarbuiten, en alleen zijn Docker-daemon downloadt images. Wilt u dat een fork naar buiten kan verbinden, noem dan de adressen die hij nodig heeft: `rdc repo policy set orders:test --egress api.example.com`. Een programma in de fork dat zelf een registry benadert, heeft daar ook de host van die registry nodig. Een fork kan nog steeds namen opzoeken via de nameservers van zijn machine, en hij kan met een token de meetwaarden van de machine lezen. `--egress none` maakt ook een einde aan het opzoeken van namen.

Een fork bevat de echte gegevens en wachtwoorden van de app, dus het maakt uit wie zijn netwerk mag openen:

| Wat | Een persoon aan een terminal | Een AI-agent, een script |
|---|---|---|
| Afzonderlijke namen en adressen voor de containers | Ja | Ja, maximaal 16, tenzij een persoon `none` heeft ingesteld |
| Het hele internet (`open`) of een bereik zoals `10.0.0.0/8` | Ja | Nee |
| Het internet voor zijn eigen terminal (`--egress-shells exempt`) | Ja | Ja |
| Mailers, planningen en workers laten draaien (`--workers run`) | Ja | Nee |
| Het netwerk sluiten, de workers tegenhouden | Ja | Ja |

Een agent kan ook het adres van een echte maildienst noemen. `rdc repo policy get orders:test` en `rdc machine status <machine>` tonen wie welk adres heeft genoemd, en wanneer.

Een naam moet de naam van één host zijn: `com`, `github.io` of `127.1` worden voor een agent geweigerd. Een naam die een agent heeft opgegeven, opent hoogstens 32 openbare adressen en wordt om de paar minuten opnieuw opgezocht. Het beleid werkt op adres. Een naam achter een gedeelde front-end, zoals een CDN, opent ook de andere sites daar.

Een fork bereikt ook de rest van zijn eigen machine niet: geen andere repository, niet de router, geen mailserver van de host. Een app die zijn eigen openbare naam aanroept, bijvoorbeeld een inlogpagina op `auth-test.example.com`, heeft die naam in het beleid nodig. Verwijst de naam naar deze machine en heeft een agent hem opgegeven, dan gaan alleen de poorten 80 en 443 open. Een machine achter een eigen router (NAT) kent haar openbare adres niet, dus daar gaat elke poort van dat adres open. De fork kan dan alles gebruiken wat elke app op deze machine publiek op het web aanbiedt, de echte app inbegrepen.

Het beleid geldt voor de containers. De terminal van de fork heeft een eigen instelling: `--egress-shells bound`, de standaard, houdt die onder hetzelfde beleid. Laat dat zo wanneer een AI-agent in de fork werkt.

Een container in een fork gebruikt `--network host` of `none`. Andere Docker-netwerken worden geweigerd zolang zijn netwerk beperkt is.

## Workers van een fork

Een fork houdt de diensten tegen die e-mail versturen, planningen uitvoeren of een wachtrij afwerken. `renet compose up` laat ze weg, en Docker weigert elke andere start van zo'n dienst. Heeft een `up()` er een nodig, bijvoorbeeld met `renet compose exec worker`, dan mislukt die en noemt de dienst. Een eigen opdracht draait wel in de image van een worker, zoals een migratie: `renet compose run worker bin/migrate`. Een dienst wordt op twee manieren herkend:

- Hij heeft het label `rediacc.park`.
- Zijn naam bevat een van deze als heel woord: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Een meervoud of een getal achter het woord telt ook, zoals in `mail-worker-2` of `webhooks`. Dat geldt ook voor `mail` gevolgd door een ander woord, zoals in `mail-sender`. Een deel van een woord telt niet: `micronaut` blijft draaien.

Een dienst die niet wordt herkend, wordt niet tegengehouden, ook niet wanneer hij zelf e-mail verstuurt. Geef hem het label `rediacc.park` om hem aan te wijzen. Andersom heeft een dienst die alleen de naam van een worker heeft, zoals een message broker met de naam `queue`, het label `rediacc.park: none` nodig om te starten.

`rdc repo policy set orders:test --workers run` laat ze in die ene fork draaien vanaf zijn volgende start, en `--workers held` houdt ze weer tegen. Zijn netwerk blijft zoals zijn beleid zegt, dus een mailer die onder `registry` draait, bereikt nog steeds geen mailserver. Alleen een persoon aan een terminal kan `run` opdragen. De opdracht weigert een AI-agent, een script en `--yes`.

Op een Kubernetes-cluster hervat de volgende start de CronJobs en workers die Rediacc had gestopt. Een CronJob die door iemand anders is opgeschort, blijft opgeschort, en de opdracht noemt hem. Het netwerkbeleid van een fork geldt niet voor een cluster: `--egress` heeft geen effect op de pods ervan.

| Wat er met de fork gebeurt | Zijn netwerkbeleid en zijn workers |
|---|---|
| Opnieuw geforkt, of naar een andere machine gepusht | De nieuwe kopie start met `registry` en `held` |
| Verplaatst met `rdc repo migrate` | Beide gaan mee. Geeft geen persoon de opdracht tot de verplaatsing, dan blijven de workers tegengehouden en gaat een open netwerk niet mee. Heeft een persoon een van beide op elk van de twee machines ingesteld, dan telt de strengste instelling |
| Gepromoveerd | De app is een origineel en laat zijn workers draaien. De oude gegevens ervan worden een fork met `registry` en `held` |

## Forks die met een oudere versie zijn gemaakt

Een fork die met een oudere versie is gemaakt, heeft nog geen beleid, en misschien werkt iemand er elke dag mee. Wanneer een machine wordt bijgewerkt, wordt elke fork één keer bekeken:

| De fork op dat moment | Wat er gebeurt |
|---|---|
| Hij draait | Hij blijft zoals hij is: open, met zijn workers |
| Een crash of herstart heeft hem gestopt, en hij heeft autostart | Hetzelfde |
| Hij staat uit | Hij krijgt `registry` en `held` bij zijn volgende start, die meldt dat hij eerder open was |
| Hij staat uit, en zijn eigen licentie of zijn registratie op de machine zegt dat hij een app is | Niets, tenzij zijn image laat zien dat hij van de app is gekopieerd. `rdc` noemt hem, en vraagt het bij zijn volgende start aan een terminal |

Een machine die opnieuw opstart, bekijkt niets. Een fork die vanzelf start, draait zoals voorheen totdat `rdc` weer met die machine werkt.

Zolang een persoon niet over zo'n fork heeft beslist, noemen `rdc machine status` en `rdc repo list` hem. Beslis er één keer over:

- `rdc repo policy set orders:test --egress open --workers run` houdt hem open.
- `rdc repo policy set orders:test --egress registry --workers held` sluit hem af.

## Fork of herstelde app

Van een repository die met `rdc repo fork` is gemaakt, is bekend dat het een fork is. Een back-up ziet er hetzelfde uit, of hij nu een kopie wordt of de app zelf. Een kopie start beperkt, net als een fork, en de back-up van een fork wordt altijd een kopie. Bij de back-up van een app kijkt `rdc backup restore` eerst of de app nog op zijn machine staat:

| De app is | Aan een terminal | In een script |
|---|---|---|
| Nog op zijn machine | Er wordt gevraagd. Enter betekent een kopie | Een kopie, zodat niets zijn e-mail twee keer verstuurt |
| Er niet meer op | Er wordt gevraagd. Enter betekent de app zelf | De app zelf |
| Op een machine die niet antwoordt | Er wordt gevraagd. Enter betekent de app zelf | De app zelf, met een waarschuwing |

`--lineage fork` of `--lineage original` zegt het vooraf. Wanneer de machine niet antwoordt, vraagt de webconsole om die keuze, en wordt een AI-agent geweigerd. Een AI-agent kan alleen `fork` zeggen. De app zelf start met een open netwerk en met al zijn workers.

Een repository die eerder is hersteld of geüpload in een tag van een bestaande app, zoals `orders:old`, kan beide zijn. Totdat iemand zegt wat het is, houdt ze haar netwerk en haar workers, en elke start toont een waarschuwing. Zeg het één keer:

- `rdc repo policy set orders:old --lineage original` voor een echte app.
- `rdc repo policy set orders:old --lineage fork` voor een kopie.

Alleen een persoon aan een terminal kan het zeggen. De opdracht weigert een AI-agent, een script en `--yes`, en wijzigt dan niets. Als u die een kopie noemt, kunnen AI-agents die ook wijzigen of verwijderen zoals elke andere fork, dus de opdracht vraagt het voordat ze dat doet.

Voordat dat is gezegd, kan een persoon ook het netwerk ervan beperken met `--egress`. Wat voor een fork is ingesteld, blijft gelden wanneer een machine haar registratie ervan kwijtraakt: een fork die zijn workers tegenhield, blijft ze tegenhouden.

`rdc machine status <machine>` toont het beleid van elke fork, of zijn workers draaien, en wie dat heeft gezegd en wanneer. De opdracht noemt elke repository die nog op een antwoord wacht. Deze regels gelden voor wat via `rdc` wordt opgedragen. Wie root is op de machine, is er niet aan gebonden, dus root-toegang hoort alleen bij mensen die hierover mogen beslissen.

## Gerelateerd

- [Repository's](/nl/docs/repositories)
- [Opslag en grootte](/nl/docs/repositories-storage)
- [Diensten](/nl/docs/services)
