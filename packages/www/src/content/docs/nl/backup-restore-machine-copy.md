---
title: "Kopieën van machine naar machine"
description: "Stuur een repository naar een andere machine, haal hem terug, bekijk wat een push heeft achtergelaten en migreer een repository tussen machines."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: nl
sourceHash: "5dd0a8dd9f858783"
---

# Kopieën van machine naar machine

`rdc repo push` en `rdc repo pull` kopiëren een versleutelde repository via SSH tussen twee machines die al in de configuratie staan. Bij het kopiëren zelf komt geen accountserver en geen cloudopslag kijken. Beide opdrachten vereisen een geldige repositorylicentie, en een gratis licentie is genoeg ([Wat elke bewerking nodig heeft](/nl/docs/subscription-licensing-operations)). Wilt u naar een eerder tijdstip terug kunnen, gebruik dan [snapshots](/nl/docs/backup-restore-snapshots).

Elke opdracht werkt op één repository, aangeduid met een ref (`name`, `name:tag` of `name@machine`). U kunt niet alle repository's in één keer opgeven.

## Push

```bash
rdc repo push my-app --to server-1
```

De image wordt met dezelfde GUID gekopieerd, dus dit is een back-up of migratie, geen fork. Voer voor een onafhankelijke kopie eerst `rdc repo fork` uit en push de fork. De eerste push neemt de hele image mee. Latere pushes sturen alleen de gewijzigde blokken ten opzichte van een bewaarde basisimage, zonder opties. De kopie komt aan als back-upartefact, niet als draaiende repository. Maak er zo een draaiende repository van:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Optie | Effect |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Bestemming. Een opslagnaam wordt geweigerd |
| `--provision <provider>` | Het doel via een cloudprovider aanmaken als het ontbreekt |
| `--checkpoint` | Niet geaccepteerd in deze versie. De app start vanaf zijn schijf |
| `--force` | Een bestaande back-up overschrijven |
| `--bwlimit <limit>` | Limiet voor de overdracht, zoals `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | De basisimage of de strategie voor blokdelta's zelf kiezen |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Ontkoppel de repository als deze aangekoppeld is. Pull weigert een aangekoppelde repository te overschrijven, behalve bij repository's op basis van een map.
2. Voer de pull uit. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` en `--strategy` werken als bij push.
3. Geef `--up` mee om in dezelfde opdracht aan te koppelen en te deployen, of voer daarna `rdc repo up` uit.

## Bekijken wat een push heeft achtergelaten

```bash
rdc repo list --machine server-1
```

De kopie verschijnt onder haar eigen naam. Een tweede rij met een kale GUID is de bewaarde basis die de volgende push incrementeel maakt. `rdc backup list --machine <machine>` leest alleen de mappen `hot/` en `cold/` van geplande uitvoeringen en toont een gepushte kopie dus niet.

## Migreren

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Een migratie verloopt in twee fasen: een bulkkopie terwijl de repository draait en een korte stop voor het verschil. De repository wordt verplaatst, dus de bronimages worden daarna verwijderd. Geef `--keep-source` mee om ze te behouden. Push laat de bron ongemoeid.

| Optie | Effect |
|--------|--------|
| `--provision <provider>` | Het doel aanmaken via een provider zoals `hetzner` of `linode` |
| `--checkpoint` | Niet geaccepteerd in deze versie. De app start vanaf zijn schijf |
| `--skip-dns` | Het bijwerken van DNS-records overslaan |
| `--bwlimit`, `--delta-base`, `--strategy` | Zoals bij push |

## Gerelateerd

- [Back-up en herstel](/nl/docs/backup-restore)
- [Back-up downloaden](/nl/docs/backup-download)
- [Repository's](/nl/docs/repositories)
