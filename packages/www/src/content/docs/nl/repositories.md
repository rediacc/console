---
title: "Repository's"
description: "Maak aan, koppel aan, toon, fork en verwijder versleutelde repository's op externe machines."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: nl
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repository's

Een repository is een versleutelde, geïsoleerde eenheid op een externe machine, met een eigen sleutel, die in de configuratie van de klant wordt bewaard. Zodra de repository is aangekoppeld, biedt ze een geïsoleerd bestandssysteem voor applicatiegegevens, een eigen Docker-daemon die los staat van die van de host, en een privénetwerkbereik met een eigen adres voor elke dienst.

## Een repository aanmaken

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` en `--size` (bijvoorbeeld `5G` of `50G`) zijn verplicht. De opdracht genereert de waarden van de repository, waaronder:

- **GUID van de repository**: identificeert de repository op de machine.
- **Schijfsleutel**: de wachtwoordzin die de schijf van de repository en haar back-ups opent. Die wordt in de configuratie van de klant bewaard, in het veld `credential`, en niet op de machine opgeslagen.

> **Bewaar de schijfsleutel veilig.** Als de schijfsleutel verloren gaat, kunnen de gegevens niet worden hersteld.

## Koppelen en ontkoppelen

Aankoppelen hoort bij het deployen: `rdc repo up` ontsleutelt de repository, koppelt die aan en voert daarna de Rediaccfile uit. Er is geen aparte opdracht om aan te koppelen.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` wordt in deze versie niet geaccepteerd. De app start vanaf zijn schijf. Zie [Diensten](/nl/docs/services) voor starten en stoppen.

## De status controleren en repository's tonen

```bash
rdc repo status my-app
rdc repo list -m server-1
```

De lijst toont een kolom `Type`:

| Type | Betekenis |
|---|---|
| `grand` | Een repository op het hoogste niveau |
| `fork` | Een fork van een andere repository |
| `unknown` | De CLI kan de repository niet indelen, meestal een restant van een afgebroken bewerking |

Ruim onbekende vermeldingen op met [`rdc machine prune --prune-unknown`](/nl/docs/pruning#delete-unknown-images-with---prune-unknown).

## Forken

Een fork is een nieuwe, zelfstandige repository met een eigen GUID en een eigen netwerkbereik. Een fork deelt ongewijzigde gegevens met de bovenliggende repository. Hij is dus binnen seconden klaar, ongeacht de grootte, en neemt pas extra schijfruimte in naarmate hij verandert.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Een fork begint met de schijfsleutel en gegevens van de bovenliggende repository, inclusief inloggegevens die in bestanden staan. Zie [Wat Rediacc niet isoleert](/nl/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Geheimen, GPU-machtigingen en machtigingen voor privileges worden niet gekopieerd. Een fork begint zonder deze zaken. Zie [Repositorygeheimen](/nl/docs/repositories-secrets).
- Met `--no-wait` is de opdracht klaar zodra de containers zijn gestart. Volg de voortgang met `rdc machine status <machine> --containers`.

Zie [Branchen zoals in Git](/nl/docs/repo-branching) om forks vast te leggen, een naam te geven en samen te voegen zoals git-commits.

## Eigendom herstellen

Bestanden die vanaf een werkstation zijn geüpload, behouden het eigendom van de lokale gebruiker. Geef ze aan de universele gebruiker `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` stelt een andere eigenaar in. `--root-owned` geeft bestanden van root aan die eigenaar, met `--dry-run` om vooraf te kijken en `--undo` om het ongedaan te maken. De [migratiegids](/nl/docs/migration) laat zien wanneer u dit gebruikt.

## Controleren en een sjabloon toepassen

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` controleert de integriteit van het bestandssysteem. `template list` toont de beschikbare sjablonen.

## Verwijderen

```bash
rdc repo delete my-app
```

Een app wordt gestopt, en de machine ervan bewaart de schijf minstens 7 dagen. Tot dan kunt u de app terughalen, met haar gegevens, haar geheimen en haar cloudback-ups:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Een fork wordt meteen verwijderd, en de gegevens ervan kunnen niet worden teruggehaald. Een persoon kan ook een app meteen verwijderen, met `--now` aan een terminal. Een AI-agent kan dat niet.

Voeg `--dry-run` toe om vooraf te kijken. Voeg bij `--now` ook `--purge-backups` toe om de cloudback-ups te laten verwijderen na het [uitstel voor verwijderingen](/nl/docs/backup-restore-retention#delayed-destruction), standaard 7 dagen, in plaats van ze te laten verlopen.

## Gerelateerd

- [Opslag en grootte](/nl/docs/repositories-storage): grootte wijzigen, trimmen en automatisch groeien
- [Resourcelimieten](/nl/docs/repositories-limits): geheugen, CPU, I/O en RAM-volume
- [Repositorygeheimen](/nl/docs/repositories-secrets): inloggegevens bij het deployen
- [Een repository migreren](/nl/docs/repositories-migrate): het verloop van een verplaatsing en opruimen
- [Diensten](/nl/docs/services)
