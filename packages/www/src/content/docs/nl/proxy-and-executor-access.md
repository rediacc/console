---
title: Toegang van de executor en machinepassen
description: Hoe mensen en de opdrachtdienst machines bereiken, en hoe u de adressen beperkt van waaruit SSH-sleutels mogen verbinden
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: nl
sourceHash: "2db6e84fc71217bb"
---

# Toegang van de executor en machinepassen

Mensen en de opdrachtdienst bereiken machines met kortlevende passen, en een organisatie kan de netwerkadressen beperken van waaruit elke SSH-sleutel mag verbinden. Zie [Proxy en executor](/nl/docs/proxy-and-executor) voor het uitvoeringsmodel.

## Machinepassen

Een machinepas is een SSH-certificaat dat ongeveer 8 uur geldig is, ondertekend door een certificeringsautoriteit die de beheerders van de organisatie in bezit hebben. Machines vertrouwen de autoriteit, niet afzonderlijke sleutels. Een verwijderd lid verliest de toegang tot machines wanneer de pas verloopt, of meteen via de noodafsluiting.

## Een hostidentiteit vastleggen

De opdrachtdienst verbindt alleen met machines waarvan de hostsleutel is vastgelegd. Een gewijzigde hostsleutel wordt geweigerd totdat een beheerder de nieuwe bevestigt.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` toont de scan zonder die vast te leggen. De webconsole biedt dezelfde stap en toont de vingerafdruk ter bevestiging.

## Bronadressen beperken

De sectie `access` van de configuratie bevat de toegestane IPv4- en IPv6-bereiken voor SSH-sleutels, ingesteld voor de hele configuratie, per sleutel of per machine. Een machine accepteert een sleutel dan alleen vanaf de adressen waarvandaan haar executor verbindt.

1. Registreer een sleutel met de bereiken van de gehoste executor:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   De twee bereiken zijn waargenomen uitgaande bereiken van de gehoste executor, geen gepubliceerde lijst, dus ze kunnen veranderen.

2. Wijs de sleutel toe aan een machine:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   Met `--ipv4`, `--ipv6` en `--clear-ranges` past u de bereiken voor die machine aan.

3. Bekijk eerst een voorbeeld en schrijf daarna de toegangsregels naar de machine:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Lees de geldende regels met `rdc machine access show <machine>`.

`machine setup` past de toegangsregels opnieuw toe, zodat een opnieuw opgebouwde machine haar beperkingen terugkrijgt.

## Geweigerde pushes

| Fout | Betekenis | Actie |
|---|---|---|
| `ACCESS_LOCKOUT` | De push zou de huidige SSH-sessie buitensluiten, omdat het adres ervan buiten de bereiken van de gebruikte sleutel valt. Er wordt niets geschreven. | Voeg het huidige adres toe aan de bereiken, of push vanaf een toegestaan adres |
| `ACCESS_FILE_CHANGED` | Het bestand op de machine is intussen gewijzigd. Er is niets toegepast. | Voer de push opnieuw uit |

## Gerelateerd

- [Proxy en executor](/nl/docs/proxy-and-executor)
- [Beveiligingsmodel](/nl/docs/security-model)
- [Webconsole](/nl/docs/web-console)
