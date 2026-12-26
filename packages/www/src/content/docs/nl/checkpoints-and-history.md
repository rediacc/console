---
title: "Checkpoints en geschiedenis"
description: "Wat een checkpoint bewaart, hoe u de geschiedenis en de wijzigingen leest, hoe u op een nieuwe kopie teruggaat en wat elk checkpoint in uw abonnement kost."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: nl
sourceHash: "895d77c23b59d58b"
---

# Checkpoints en geschiedenis

Een **checkpoint** is een opgeslagen toestand van een hele repository: de applicatie, de database en de bestanden samen. `rdc repo commit` maakt er in een ogenblik een, bij elke repositorygrootte, omdat een checkpoint alle ongewijzigde gegevens deelt met de werkkopie. Checkpoints geven een beheerder, of een AI-agent die voor een beheerder werkt, een geschiedenis om te lezen, een manier om te zien wat er is veranderd en een veilige manier om terug te gaan.

## Wat een checkpoint is

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

De werkkopie moet aangekoppeld zijn en mag draaien. Het checkpoint legt een bericht, een auteur, het tijdstip en het bovenliggende checkpoint vast, zodat checkpoints een geschiedenis vormen. De werkkopie gaat ongewijzigd verder. De opdracht toont de GUID van het checkpoint en legt in de lokale configuratie vast waar het checkpoint staat.

Een checkpoint is alleen-lezen. Het kan niet worden aangekoppeld of gestart, en niets kan het later wijzigen. Daardoor is het een betrouwbaar punt om naar terug te keren. Als u een checkpoint wilt draaien of bewerken, checkt u het uit naar een nieuwe kopie (zie [Teruggaan](#go-back)).

## Crashconsistent

Een checkpoint van een draaiende applicatie is crashconsistent: het bevat wat een plotselinge stroomuitval op schijf zou achterlaten. Databases met een journaal of write-ahead log (PostgreSQL, MySQL, SQLite en de meeste andere) herstellen zich vanuit die toestand bij de volgende start, zoals na een stroomuitval. Schrijfbewerkingen die nog in het geheugen van de applicatie staan, zitten niet in het checkpoint. Wilt u een volledig rustige toestand, stop de applicatie dan met `rdc repo down` voordat u commit.

## De geschiedenis lezen

```bash
rdc repo log my-app:work
```

`log` toont de checkpoints achter een werkkopie, de nieuwste eerst, met bij elk het bericht, de auteur en het tijdstip. De opdracht leest alleen de geschiedenisrecords, ontgrendelt dus niets en blijft snel, hoeveel checkpoints er ook zijn.

## Zien wat er is veranderd

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` toont de bestanden die zijn toegevoegd, gewijzigd, verwijderd of hernoemd tussen twee verwante toestanden, zoals een checkpoint en de werkkopie, of twee checkpoints. De opdracht werkt zonder de gegevens van de repository te lezen, dus de kosten hangen af van de omvang van de wijziging en niet van de grootte van de repository. `--content <path>` toont een regel-voor-regel-diff van één tekstbestand. Zie [rdc repo diff](/nl/docs/repo-diff) voor alle opties.

## Teruggaan

Teruggaan overschrijft nooit iets. `checkout` kopieert een checkpoint naar een **nieuwe** beschrijfbare kopie, en de werkkopie en alle checkpoints blijven zoals ze waren:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Het eerste argument is een branchnaam op de werkkopie (zie [Branchnamen](#branch-names)) of, zonder `--from`, de volledige GUID van een checkpoint, zoals `rdc repo commit` en `rdc repo log` die tonen. Geschreven als `<guid>@<machine>` noemt het ook de machine waarop het checkpoint staat. Start de nieuwe kopie, controleer die en bewaar of verwijder die. Moet ze de productie vervangen, dan maakt `rdc repo promote my-app:rollback-test` er de productierepository van. Promoveren is destructief, omdat het vervangt wat de productie bevat. Het wijzigt dus een grand-repository en vraagt altijd om goedkeuring: een passkeybevestiging als de configuratie in de [configuratieopslag](/nl/docs/config-storage) staat.

## Samenvoegen

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Samenvoegen is bewust grofmazig. Zonder `--resolve` neemt het doel de hele toestand van de bron over. Met `--resolve ours` of `--resolve theirs` komen bestanden die aan één kant zijn gewijzigd van die kant, en worden bestanden die aan beide kanten zijn gewijzigd in hun geheel overgenomen van de kant die de optie noemt. Er zijn geen samenvoegingen op regelniveau en geen conflictmarkeringen. Zie [Samenvoegen en opruimen](/nl/docs/repo-branching-merge).

## Opruimen

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Niets wordt automatisch verwijderd: er is geen bewaarbeleid. Een checkpoint neemt alleen schijfruimte in voor de gegevens die daarna zijn veranderd, maar dat telt op, dus de opslag groeit met elk checkpoint tot `gc` draait. `gc` verwijdert de checkpoints die door geen enkele branchnaam en geen `HEAD` worden bereikt, en alleen met `--apply`. Wat bij het promoveren is vervangen, de vermeldingen met de tag `pre-promote-`, blijft ongemoeid.

## Branchnamen

```bash
rdc repo branch my-app:work --branch before-migration
```

Een branchnaam wijst naar het laatste checkpoint van een werkkopie, zodat `checkout` die naam kan gebruiken in plaats van een GUID. Branchnamen, `HEAD` en het overzicht van eerdere posities staan in de lokale CLI-configuratie, niet op de machine, dezelfde scheiding die git maakt tussen objecten en refs. Als u een checkpoint naar een andere machine pusht, gaat het checkpoint mee, maar niet de branchnamen ervan.

## Voor AI-agents

De [MCP-server](/nl/docs/ai-agents-mcp) biedt dezelfde bewerkingen als tools: `repo_commit`, `repo_log`, `repo_diff` en `repo_checkout`. Een agent kan vóór een riskante stap een checkpoint maken, lezen wat zijn werk heeft veranderd en op een nieuwe kopie opnieuw beginnen vanaf een checkpoint, zonder de productie aan te raken. Het wijzigen van een productierepository blijft geweigerd, tenzij een mens dat toestaat; zie [Veiligheid van AI-agents](/nl/docs/ai-agents-safety).

## Wat een checkpoint kost

Elk checkpoint is een nieuwe repository met een eigen licentie, en elke checkout ook.

- **Met een account** (Free-account of een betaald abonnement) gebruikt elk checkpoint en elke checkout één serversetup uit het maandelijkse tegoed van het abonnement. De [limieten per abonnement](/nl/docs/subscription-licensing) noemen het aantal serversetups per maand. Eén checkpoint gebruikt precies één setup, en het latere verlengen van de licentie gebruikt er geen.
- **Checkpoints tellen niet mee voor de repositorylimiet.** De limiet telt alleen originele repository's, dus een lange geschiedenis brengt een abonnement nooit over de limiet.
- **Zonder account** (de gratis licentie) gebruikt elk checkpoint en elke checkout een van de 3 gratis licenties die een machine tegelijk mag hebben, elk 48 uur geldig.

Meer checkpoints zijn een reden om over te stappen op een betaald abonnement: het grotere tegoed aan serversetups is genoeg voor regelmatige checkpoints, bijvoorbeeld een vóór elke uitvoering van een agent.

**Gerelateerd:** [Branchen zoals in Git](/nl/docs/repo-branching), [rdc repo diff](/nl/docs/repo-diff), [Tutorial over branchen](/nl/docs/tutorial-branching), [Veiligheid van AI-agents](/nl/docs/ai-agents-safety).
