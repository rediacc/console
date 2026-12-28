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
sourceHash: "6b4e354e9c6350ca"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kopieën van machine naar machine

`rdc repo push` en `rdc repo pull` kopiëren een versleutelde repository via SSH tussen twee machines die al in de configuratie staan. Bij het kopiëren zelf komt geen accountserver en geen cloudopslag kijken. Beide opdrachten vereisen een geldige repositorylicentie, en een gratis licentie is genoeg ([Wat elke bewerking nodig heeft](/nl/docs/subscription-licensing-operations)). Wilt u naar een eerder tijdstip terug kunnen, gebruik dan [snapshots](/nl/docs/backup-restore-snapshots).

Elke opdracht werkt op één repository, aangeduid met een ref (`name`, `name:tag` of `name@machine`). U kunt niet alle repository's in één keer opgeven.

## Een fork op een andere machine

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Hiermee wordt een tijdelijke fork gemaakt en naar `server-1` gestuurd. Daarna wordt de tijdelijke fork van de eerste machine verwijderd en wordt de kopie op de andere machine gestart. In de configuratie staat de kopie als `my-app-server-1:staging`. Zonder `--up` wordt de kopie niet gestart.

- Het origineel blijft draaien en verandert niet.
- Alle gegevens van de app gaan mee, ook opgeslagen wachtwoorden. Resourcelimieten niet.
- Na een onderbreking voert u dezelfde opdracht opnieuw uit. Die gaat verder waar hij gebleven was.

Heeft `server-1` geen domein, dan heeft de kopie geen openbaar adres. Zo geeft u de kopie een adres:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

De image wordt met dezelfde GUID gekopieerd, dus dit is een back-up of migratie, geen fork. Voor een onafhankelijke kopie [maakt u een fork op de andere machine](#a-fork-on-another-machine). De eerste push neemt de hele image mee. Latere pushes sturen alleen de gewijzigde blokken ten opzichte van een bewaarde basisimage, zonder opties. De kopie komt aan als back-upartefact, niet als draaiende repository. Maak er zo een draaiende repository van:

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

1. Ontkoppel de repository als deze aangekoppeld is. Pull weigert een repository te vervangen die in gebruik is, ook een repository op basis van een map.
2. Voer de pull uit. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` en `--strategy` werken als bij push.
3. Geef `--up` mee om in dezelfde opdracht aan te koppelen en te deployen, of voer daarna `rdc repo up` uit.

## Wanneer de kopie op de bestemming nieuwer kan zijn

Een push of pull vervangt de kopie op de bestemming alleen wanneer die kopie een eerdere toestand is van wat wordt verzonden. Elke gewone verversing is zo'n geval, en er wordt niets gevraagd.

| De kopie op de bestemming | Wat er gebeurt |
|-----------------------------|--------------|
| Is wat een eerdere overdracht vanaf hier daar heeft achtergelaten | Wordt vervangen |
| Is daar sindsdien gebruikt, of er is iets anders op haar plaats gezet | De overdracht wordt geweigerd voordat er iets wordt verzonden, ook met `--force` |
| Niets bewijst welke de oudste is | Wordt opzij gezet, en de overdracht gaat door |

Het resultaat van de overdracht noemt een kopie die opzij is gezet, met haar grootte en laatste schrijfactie. Ze blijft bestaan totdat een persoon die verwijdert. `rdc machine health` meldt die kopie, en meldt ook geweigerde overdrachten, met exitcode 1 totdat iemand beslist. Op de machine die de kopie bevat, toont dit elke kopie met de opdrachten waarmee u die terughaalt of verwijdert:

```bash
sudo renet repository put-aside --list
```

De eerste overdracht na een update kan een kopie één keer opzij zetten, omdat geen eerdere overdracht een registratie heeft achtergelaten. Per repository wordt één kopie bewaard. Wanneer er over een tweede twijfel bestaat, wordt de overdracht geweigerd.

Het starten van een standby telt als gebruik, en de volgende push ernaartoe wordt geweigerd. Wilt u een standby uitproberen, maak dan daar een fork van de kopie en start de fork.

Een schrijfactie telt op basis van haar tijdstip. rdc ziet geen schrijfactie die een bestand in een repository op basis van een map precies zijn oude tijd teruggeeft, zoals `rsync --inplace -t` of een VeraCrypt-container dat kunnen.

Een pull controleert niet eerst de vrije ruimte. Hij heeft op de machine die ophaalt maximaal de grootte van de repository nodig. Raakt de schijf vol, dan mislukt de pull, wordt wat is opgehaald verwijderd en blijft de kopie daar zoals ze was.

De rdc die de overdracht start, beslist dit. Daarom heeft elke computer en elke taak die pusht een actuele rdc nodig.

## Bekijken wat een push heeft achtergelaten

```bash
rdc repo list --machine server-1
```

De kopie verschijnt onder haar eigen naam. Een tweede rij met een kale GUID is de bewaarde basis die de volgende push incrementeel maakt. `rdc backup list --machine <machine>` leest alleen de mappen `hot/` en `cold/` van geplande uitvoeringen en toont een gepushte kopie dus niet.

## Migreren

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Een migratie verloopt in twee fasen: een bulkkopie terwijl de repository draait en een korte stop voor het verschil. De repository wordt verplaatst: op de oude machine draait daarna niets meer. De schijf ervan wordt daar minstens 7 dagen bewaard, of met `--keep-source` totdat een persoon die verwijdert. Zie [De oude schijf](/nl/docs/repositories-migrate#the-old-disk). Push laat de bron ongemoeid.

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
