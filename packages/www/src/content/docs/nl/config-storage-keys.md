---
title: Sleutels en herstel van de configuratieopslag
description: Ontgrendelsleutels, goedkeuringssleutels, de herstelset, leden en het wijzigen van de organisatiesleutel
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: nl
sourceHash: "4b0fbbc67679a59f"
---

# Sleutels en herstel

Elk lid opent de configuratie met eigen ontgrendelsleutels en keurt gevaarlijke opdrachten goed met een goedkeuringssleutel. Deze pagina behandelt de sleuteltypen, de herstelset, het beheer van leden en het wijzigen van de organisatiesleutel. Zie [Configuratieopslag](/nl/docs/config-storage) voor het instellen.

## Sleuteltypen

| Rol | Welke passkeys | Wat het doet |
|---|---|---|
| **Ontgrendelsleutel** | Een passkey die een PRF-geheim levert | Opent de configuratie |
| **Goedkeuringssleutel** | Elke passkey | Ondertekent goedkeuringen voor gevaarlijke opdrachten |
| **Herstelcode** | `RC1-`-code uit de herstelset | Opent de configuratie als er geen ontgrendelsleutel bij de hand is |

Een organisatie kan **Passkeys verplichten** inschakelen op de pagina **Kluis**. Leden ontgrendelen dan met een passkey, en de herstelcode is de enige andere manier. Ontgrendelsleutels voegt u toe en verwijdert u op de pagina **Kluis**, zonder iets opnieuw te versleutelen.

## Compatibiliteit van passkeys

| Provider | Ontgrendelsleutel | Goedkeuringssleutel |
|---|:---:|:---:|
| YubiKey en andere FIDO2-beveiligingssleutels | Ja | Ja |
| iCloud-sleutelhanger (macOS 15+, iOS 18+) | Ja | Ja |
| Google Wachtwoordmanager | Ja | Ja |
| 1Password, Dashlane | Ja | Ja |
| Bitwarden-extensie | Nee | Ja |
| Windows Hello | Nee | Ja |

Een desktop zonder lokale PRF-authenticator kan een telefoon gebruiken: de browser toont een QR-code en de telefoon keurt het verzoek goed. Hybride PRF vereist iOS 18.4+ of een recente Android.

## Herstelset

Elk lid ontvangt bij het aanmelden een set met de naam van de opslag, het e-mailadres van het account, de code, een QR-code van de code en de herstelstappen. Voordat het aanmelden verdergaat, controleert de browser of u de set heeft bewaard: u voert de laatste 4 tekens van de code in of scant de QR-code. Wordt de herstelcode gebruikt, dan krijgen alle leden van de opslag daarvan bericht. Het lid houdt daarna de code of vervangt hem.

## Bescherming tegen buitensluiten

De server weigert een ontgrendelsleutel te verwijderen, een lid te verwijderen of het vertrek van een lid te accepteren als er dan minder dan twee sleutelhouders en geen herstelcode zouden overblijven. Machinegeheimen en machtigingen voor agents tellen niet als sleutelhouder. Verliest de laatste sleutelhouder alle ontgrendelsleutels en de herstelset, dan kan de opslag niet worden hersteld.

## Leden

U beheert leden op de pagina **Kluisleden** van het portaal.

1. **Toevoegen.** Het nieuwe lid maakt in de browser een sleutelpaar aan, en de ontgrendelde browser van een beheerder verzegelt de organisatiesleutel daarvoor.
2. **Controleren.** Voordat de sleutel wordt gedeeld, leest het lid de code van het eigen scherm voor, telefonisch of persoonlijk, en typt de beheerder die in. Daarna leest de beheerder de kluiscode voor, en typt het lid die in voordat het de sleutel opent. Het portaal toont beide codes op de pagina met de ontgrendelmethoden.
3. **Verwijderen.** De sleutels en tokens van het lid worden direct verwijderd. Tweefactorauthenticatie en opnieuw inloggen zijn verplicht.

## De organisatiesleutel wijzigen

Gebruik de pagina Kluis of voer uit:

```bash
rdc vault rotate-key
```

- De nieuwe sleutel gaat naar elk lid van wie de beheerder de code heeft ingetypt. Elk van hen typt bij de volgende ontgrendeling de kluiscode in, die de beheerder voorleest. Alle anderen worden opnieuw uitgenodigd.
- Een beheerder die met een passkey ontgrendelt, bewaart eerst een nieuwe herstelset. De oude werkt tot de wijziging klaar is.
- Elke configuratie, de geschiedenis en het beleid ervan worden opnieuw versleuteld.
- Verwijderde leden ontvangen niets.
- Machinegeheimen en machtigingen voor agents vervallen en moeten opnieuw worden uitgegeven.

Een organisatie kan ook kiezen voor **Opnieuw uitnodigen na sleutelwijziging**: de nieuwe sleutel gaat dan alleen naar de beheerder, en alle andere leden worden opnieuw lid via een uitnodiging.

## Gerelateerd

- [Configuratieopslag](/nl/docs/config-storage)
- [Beveiliging](/nl/docs/config-storage-security)
- [Beveiligingsmodel](/nl/docs/security-model)
