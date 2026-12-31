---
title: "Opschonen"
description: "Verwijder verweesde resten in de datastore, onbekende images van repository's en restanten in de lokale configuratie, om schijfruimte vrij te maken en de toestand consistent te houden."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: nl
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Opschonen

Opschonen verwijdert toestand die niet meer bij een bestaande resource hoort. Twee opdrachten dekken twee gebieden, en elke opdracht werkt los van de andere. Beide voeren de wijzigingen standaard uit, dus voer ze eerst uit met `--dry-run`. Een dry run schrijft niets, noch op de machine, noch in de configuratie.

| Opdracht | Ruimt op |
|---|---|
| `rdc machine prune <machine>` | Resten in de datastore op de machine, en optioneel verweesde of onbekende images van repository's |
| `rdc config prune` | Restanten in de lokale configuratie: certificaatcache, verlopen archieven, verwijzingen naar niets |

Snapshots in de chunkopslag worden hier niet opgeschoond. De server doet dat volgens een [bewaarbeleid](/nl/docs/backup-restore-retention). Gebruik [`rdc repo trim`](/nl/docs/repositories-storage#reclaim-space-with-trim) om ruimte binnen actieve repository's vrij te maken.

## De machine opschonen

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

De basisuitvoering ruimt op wat verwijderde repository's achterlaten: lege koppelmappen, verouderde vergrendelbestanden, snapshots van afgebroken back-ups, verweesde VS Code-sandboxes, verweesde firewallketens en verweesde SSH-`authorized_keys`-vermeldingen van repository's die niet meer actief zijn. Sommige categorieën leggen andere bloot, dus een tweede uitvoering vangt die op. Bij een schone datastore eindigt de dry run met `No orphaned resources found. Datastore is clean.`

### Images van repository's verwijderen

Twee opties die u zelf moet opgeven, verwijderen ook images van repository's. Beide controleren eerst: een repository die op de machine is aangekoppeld of draait, wordt gemeld en overgeslagen, en `--force-delete-mounted` heft dat op.

- `--orphaned-repos` is grofmazig. De optie verwijdert elke image die door geen enkel configuratiebestand in `~/.config/rediacc/` wordt genoemd, inclusief forks die met andere tools zijn gemaakt.
- `--prune-unknown` werkt gericht en is de keuze voor routinematig opschonen. De optie verwijdert alleen images die in geen van die configuratiebestanden staan en in de state mirror van de machine niet als fork zijn gemarkeerd.

Een image die een configuratie noemt, wordt nooit verwijderd, en de image waarvan een geconfigureerde fork afstamt ook niet. Wilt u zo'n bovenliggende image verwijderen, verwijder dan eerst de forks ervan: de opdracht noemt ze. De image van een verwijderde repository wordt alleen weggehaald op de machine waar die is verwijderd. Op een andere machine blijft de image staan, wat `--force` of `--grace-days` ook zeggen, en de uitvoering noemt de opdracht die haar daar verwijdert: `rdc repo admin orphan delete <guid>@<machine>`. Hetzelfde geldt als de gearchiveerde vermelding niet zegt waar de repository is verwijderd. `--force` beëindigt alleen de respijtperiode van gearchiveerde images. De optie slaat geen enkele vraag over. Van een configuratie die op de accountserver is opgeslagen, worden zowel de kopie op de server als het lokale bestand gelezen, dus een lokale wijziging die nog niet is geüpload, telt ook. Bij een configuratie die niet gelezen kan worden, wordt de opdracht geweigerd, ook met `--force`, en eindigt ze met een exitcode die niet nul is.

Vlak voor elke verwijdering worden de machine en alle configuraties opnieuw gelezen. Een image die intussen is aangekoppeld, hersteld of geregistreerd, wordt overgeslagen, en de opdracht meldt waarom. Kan een configuratie halverwege niet meer worden gelezen, dan stopt de opdracht, meldt ze wat ze heeft verwijderd en wat ze heeft laten staan, ook in JSON, en eindigt ze met exitcode 1.

In de webconsole en via `rdc serve` leest de opdracht maar één configuratie. Ze toont de images die deze configuratie zelf heeft gearchiveerd, en verwijdert er geen. Voer de opdracht met `rdc` op een computer uit om ze te verwijderen.

### Onbekende schijfimages verwijderen met `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repository's die zijn aangemaakt voordat de state mirror bestond en sindsdien niet opnieuw zijn aangekoppeld, staan in `rdc repo list -m` als `unknown`, wat ze ook zijn. Bekijk de dry run voordat u iets verwijdert.

Een fork starten met `rdc repo up` legt vast dat het een fork is, en `--prune-unknown` verwijdert nooit een vastgelegde fork. Alleen een repository die door een configuratie wordt genoemd, kan op deze manier worden gestart. Een oorspronkelijke repository wordt alleen beschermd door een configuratie die deze computer kan lezen. Hoort een image op de lijst bij een configuratie op een andere computer, voer de opdracht dan hier niet uit zonder `--dry-run`: de uitvoering kan die image verwijderen.

De uitvoering toont de GUID, grootte en leeftijd van elke image en de gelezen configuraties. Configuraties op andere computers zitten daar niet bij, dus een image die door een daarvan wordt gebruikt, kan op de lijst staan.

### Verwijderen wat pushes hebben bewaard

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Een push naar een andere machine bewaart een kopie van de image op beide machines, zodat de volgende push alleen het verschil verstuurt. `--push-bases` toont deze kopieën en verwijdert niets anders. Alleen een kopie die dat zeker is, wordt verwijderd: de machine of een configuratie heeft de push geregistreerd. Een kopie die iemand als app heeft geopend, blijft staan, net als alles waarover de uitvoering niet zeker is. Eerst wordt de ruimte getoond en om bevestiging gevraagd. De volgende push van deze apps verstuurt de hele image één keer. Een AI en een uitvoering in de webconsole krijgen alleen de lijst. Een verwijderde repository neemt zijn kopieën op beide machines mee en noemt de kopieën die een machine heeft behouden. Die verwijdert `--push-bases` later.

## De configuratie opschonen

`rdc config prune` werkt alleen op het lokale configuratiebestand, zonder SSH. De opdracht ruimt drie groepen op:

1. **Vermeldingen in de certificaatcache** waarvan de repository, machine of GUID niet meer in de configuratie staat.
2. **Verlopen gearchiveerde repository's**, meer dan 90 dagen geleden verwijderd, als een andere vermelding in de configuratie dezelfde schijfsleutel heeft. Een vermelding die de enige kopie van een schijfsleutel bevat, blijft staan, hoe oud ze ook is, en de opdracht noemt haar. Jongere vermeldingen worden gemeld met het aantal resterende dagen.
3. **Verwijzingen naar niets**: een machine die aan een strategie is gekoppeld die niet meer bestaat, en strategiefilters die een repository noemen die niet meer bestaat. Een repository in de `--include`-lijst van een back-upstrategie wordt alleen uit de lijst gehaald als ze is verwijderd, of na een vraag, omdat een app die een andere naam heeft gekregen, anders haar back-up zou verliezen. Als de nieuwe naam zeker is, wordt de lijst daaraan aangepast. De laatste naam van een lijst blijft altijd staan, omdat een lege lijst alle originelen betekent.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Optie | Effect |
|------|--------|
| `--purge-archived` | Verwijdert elke gearchiveerde repository met haar schijfsleutel, ongeacht de leeftijd. Back-ups van deze repository's kunnen dan niet meer worden geopend. De opdracht toont ze allemaal, markeert de enige kopieën van een sleutel en vraagt een mens het aantal vermeldingen te typen. Agents worden geweigerd |
| `--orphan-repos` | Verplaatst repositoryvermeldingen die op geen enkele machine staan naar het archief. Elke vermelding behoudt haar schijfsleutel en haar repositorygeheimen. Een AI doet dit alleen met goedkeuring van een mens. Voer eerst `rdc config reconcile` uit |
| `--gone-machine-repos` | Archiveert vermeldingen die staan op een machine die niet meer in de configuratie voorkomt. Selecteert alleen deze groep |

Actieve resources, inloggegevens, het accountblok en bekende hosts worden nooit aangeraakt.

## Veiligheid

- **Meerdere configuraties.** Beide opties lezen elk configuratiebestand op de computer, dus een repository in `production.json` overleeft het opschonen met `staging.json`. Een verouderde configuratie biedt die bescherming niet.
- **Gearchiveerde vermeldingen.** Een repository die met `--archive-config` is verwijderd, kan worden hersteld met `rdc repo admin archive restore <guid>`. Na 90 dagen verwijderen beide opschoonopdrachten de vermelding, tenzij ze de enige kopie van haar schijfsleutel bevat. Zo'n vermelding verdwijnt alleen als een mens haar definitief verwijdert met `rdc repo admin archive purge <guid>`.
- **Respijtperiode voor images.** Beide opties laten de image van een gearchiveerde repository 7 dagen staan op de machine waar die is verwijderd, tenzij `--force` is opgegeven. `--grace-days` gaat voor `defaults.pruneGraceDays`, en die gaat voor 7. Stel de standaard in met `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Dat verkort de 90 dagen niet. Als de klokken van de computer en de machine verschillen, telt de vroegste tijd.
- **Hele machines en datastores.** `rdc machine deprovision` en `rdc datastore delete` worden geweigerd zolang er een image in staat die de huidige configuratie niet noemt, zolang daar nog een verwijderde app wordt bewaard, of als de images niet kunnen worden opgevraagd. `--force` verandert daar niets aan. Een machine die niet meer bestaat of niet meer antwoordt, haalt u uit de configuratie met `rdc machine remove`, dat niets vernietigt.

## Gerelateerd

- [Bewaarbeleid en opslag](/nl/docs/backup-restore-retention)
- [Repository's](/nl/docs/repositories)
- [Back-up downloaden](/nl/docs/backup-download)
