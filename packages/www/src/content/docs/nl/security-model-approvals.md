---
title: "Beveiligingsmodel: goedkeuringen, sleutelwijziging en herstel"
description: "De rollen van passkeys, hoe gevaarlijke opdrachten worden goedgekeurd, wat er gebeurt als de organisatiesleutel wijzigt en wat te herstellen is."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: nl
sourceHash: "96b3df9a9269fc57"
---

# Beveiligingsmodel: goedkeuringen, sleutelwijziging en herstel

Deze pagina behandelt de passkeys die ontgrendelen en goedkeuren, de goedkeuringsmodi voor gevaarlijke opdrachten, de sleutelwijziging en het herstel. Het bredere model staat in [Beveiligingsmodel](/nl/docs/security-model).

## Rollen van passkeys

| Rol | Passkey | Doel |
|---|---|---|
| Ontgrendelsleutel | Een passkey met PRF: een beveiligingssleutel, een telefoon, iCloud Keychain, Google Password Manager, 1Password | Opent de configuratie |
| Goedkeuringssleutel | Elke passkey, ook Bitwarden | Ondertekent goedkeuringen; opent nooit de configuratie |

Standaard doet één passkey beide als die kan ontgrendelen. Een lid of de organisatie kan een aparte goedkeuringssleutel verplichten. Elk lid houdt de herstelcode en een tweede ontgrendelsleutel.

## Goedkeuringen

- **Veilige modus (standaard).** Eén bevestiging per gevaarlijke opdracht. Elke goedkeuring ondertekent precies die opdracht en is eenmaal geldig.
- **Gevaarlijk toestaan.** De organisatie schakelt het in (standaard uit). Een lid zet het aan voor 15 minuten tot 8 uur, er staat een banner zolang het aan is, en het eindigt wanneer de configuratie wordt vergrendeld.
- **Valt er niet onder.** Ook als Gevaarlijk toestaan aanstaat, wordt voor grand-repository's en het verwijderen van een hele repository om bevestiging gevraagd, en Gevaarlijk toestaan geldt niet voor opdrachten die een AI voorstelt. De AI vraagt het lid om goedkeuring vóór sommige stappen, en andere stappen kunnen zonder vraag worden uitgevoerd.
- **Geplande routines.** Beveiligingscontroles, back-ups en gezondheidscontroles passen alleen de soorten oplossingen toe die een beheerder vooraf heeft goedgekeurd, op de goedgekeurde machines en repository's. Al het andere wacht op een persoon.

## Sleutelwijziging

Het wijzigen van de organisatiesleutel heeft vier gevolgen:

1. Elk huidig lid van wie de beheerder de code heeft vergeleken, ontvangt de nieuwe sleutel.
2. Elke configuratie en haar geschiedenis krijgen nieuwe sleutels.
3. Het eigen geheim van de server wordt vervangen.
4. Verwijderde leden ontvangen niets.

Twee codes worden telefonisch of persoonlijk vergeleken: de beheerder typt de code van elk lid in, en elk lid typt de kluiscode in voordat de nieuwe sleutel wordt gebruikt. De server toont geen van beide codes. Een organisatie kan in plaats daarvan na een sleutelwijziging elk lid opnieuw uitnodigen.

## Wat te herstellen is

![Wegen voor ontgrendeling en herstel](/img/security-unlock-recovery.svg)

| Situatie | Herstel |
|---|---|
| Apparaat kwijt | Ontgrendel met de tweede ontgrendelsleutel en voeg daarna een vervanging toe |
| Ontgrendelsleutels kwijt | Ontgrendel met de herstelset en meld daarna een nieuwe ontgrendelsleutel aan |
| Herstelset kwijt | Maak een nieuwe met een werkende ontgrendelsleutel; de oude afdruk werkt niet meer |
| Alles kwijt | Een eigenaar of beheerder voegt het lid opnieuw toe |
| De laatste sleutelhouder verliest alles | Niet te herstellen, daarom wordt om een tweede ontgrendelsleutel en een tweede sleutelhouder gevraagd |
| Lid verwijderd | De sleutels en tokens van het lid vervallen meteen |

De server weigert het verwijderen van een ontgrendelsleutel, het verwijderen van een lid of het vertrek van een lid als er daarna minder dan twee sleutelhouders en geen herstelcode zouden overblijven.

## Gerelateerd

- [Beveiligingsmodel](/nl/docs/security-model)
- [Beveiligingsadviezen](/nl/docs/security-advisories#approvals)
- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
