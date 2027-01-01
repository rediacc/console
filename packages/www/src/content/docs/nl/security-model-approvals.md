---
title: "Beveiligingsmodel: goedkeuringen, sleutelwijziging en herstel"
description: "Waarom sommige opdrachten een tik op de passkey vragen, hoe u ze tot 8 uur toestaat, wat een sleutelwissel doet en wat te herstellen is."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: nl
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Beveiligingsmodel: goedkeuringen, sleutelwijziging en herstel

Deze pagina behandelt de passkeys die ontgrendelen en goedkeuren, de goedkeuringsmodi voor gevaarlijke opdrachten, de sleutelwijziging en het herstel. Het bredere model staat in [Beveiligingsmodel](/nl/docs/security-model).

## Rollen van passkeys

| Rol | Passkey | Doel |
|---|---|---|
| Ontgrendelsleutel | Een passkey met PRF: een beveiligingssleutel, een telefoon, iCloud Keychain, Google Password Manager, 1Password | Opent de configuratie |
| Goedkeuringssleutel | Elke passkey, ook Bitwarden | Ondertekent goedkeuringen; opent nooit de configuratie |

Standaard doet één passkey beide als die kan ontgrendelen. Een lid of de organisatie kan een aparte goedkeuringssleutel verplichten. Elk lid houdt de herstelcode. Een aparte goedkeuringssleutel op een ander apparaat wordt aanbevolen.

## Goedkeuringen

- **Veilige modus (standaard).** Eén bevestiging per gevaarlijke opdracht. Elke goedkeuring ondertekent precies die opdracht en is eenmaal geldig.
- **Gevaarlijk toestaan.** De organisatie schakelt het in (standaard uit). Een lid zet het aan voor 15 minuten tot 8 uur. In die tijd worden gevaarlijke opdrachten zonder tik uitgevoerd, behalve de uitzonderingen hieronder. Er staat een banner zolang het aan is, en het eindigt wanneer de configuratie wordt vergrendeld.
- **Valt er niet onder.** Ook als Gevaarlijk toestaan aanstaat, wordt voor grand-repository's en het verwijderen van een hele repository om bevestiging gevraagd, en Gevaarlijk toestaan geldt niet voor opdrachten die een AI voorstelt. De AI vraagt het lid om goedkeuring vóór sommige stappen, en andere stappen kunnen zonder vraag worden uitgevoerd.
- **Geplande routines.** Beveiligingscontroles, back-ups en gezondheidscontroles passen alleen de soorten oplossingen toe die een beheerder vooraf heeft goedgekeurd, op de goedgekeurde machines en repository's. Al het andere wacht op een persoon.

## Welke opdrachten om een passkey vragen

In de webconsole vragen deze opdrachten om een passkey. Elke andere opdracht wordt zonder passkey uitgevoerd. Een voorbeeldweergave (`--dry-run`, of een opdracht die alleen een voorbeeld toont totdat `--apply` wordt opgegeven) wijzigt niets en vraagt geen passkey.

| Onderdeel | Opdrachten |
|---|---|
| Repository's | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Back-ups | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Machines | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Clusters en datastores | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Configuratie en kluis | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Overig | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Sommige opdrachten vragen er alleen in bepaalde gevallen om:

- **Op een oorspronkelijke repository, niet op een kopie:** `repo merge` en `repo pull`.
- **Met een optie die een machine koopt:** `repo push --provision` en `repo migrate --provision`.
- **Met een optie die gegevens weggooit:** `ops up --discard-snapshots` en `ops up --discard-disks`.
- **Met een optie waarmee een machineopdracht meer doet:** `machine repair --with-backup`, `machine repair --window-override` en `machine restart-services --include-docker`.
- **Met een wachtwoord voor de eerste login op een machine:** `machine add --password`.

De lijst zegt hoe een opdracht wordt bevestigd, en niet dat elke opdracht in de webconsole kan worden uitgevoerd.

### rdc in een terminal

Een organisatie kan `rdc` ook in een terminal om een passkey laten vragen. De schakelaar is **Om een passkey vragen in de terminal** op de pagina Organisatiebeveiliging. Bij organisaties die sinds versie 5.0.0 zijn aangemaakt, staat hij vanaf het begin aan, en bij oudere staat hij vanaf het begin uit. Een eigenaar of beheerder zet hem aan na het bevestigen van de eigen identiteit, en uit met een passkey.

Zolang de schakelaar aanstaat:

- `rdc` vraagt om een passkey bij dezelfde opdrachten als de webconsole, en ook wanneer een opdracht een geheim toont (`--reveal`) of een configuratie koppelt met een machinegeheim (`vault enable --machine-secret`).
- `rdc` toont een link en een controlecode. Open de link in een browser of op een telefoon, vergelijk de code en bevestig met een passkey. Daarna gaat de opdracht verder.
- Alleen een configuratie uit de kluis vraagt erom. Een configuratie die alleen een bestand op een computer is, doet dat nooit.
- Een script, een planning en een computer die met een machinegeheim is gekoppeld, kunnen deze opdrachten niet uitvoeren, omdat er niemand is om te antwoorden. `rdc` stopt meteen met een foutmelding. De enige oplossing daarvoor is de schakelaar voor de hele organisatie uit te zetten.
- Iemand zonder passkey krijgt meteen een foutmelding. Die persoon voegt een passkey toe op de pagina Kluis en voert de opdracht opnieuw uit. Wie de enige eigenaar van de organisatie is en geen passkey heeft, doet eerst hetzelfde, ook om de schakelaar uit te zetten.

De schakelaar beschermt tegen vergissingen. Hij houdt niemand tegen die een gestolen apparaat heeft: `rdc` van vóór versie 5.0.0 vraagt er niet om, en een aangepaste versie kan de vraag weglaten. Bescherm apparaten met schijfversleuteling en een schermvergrendeling, en verwijder een verloren apparaat meteen.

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
| Ontgrendelsleutel kwijt, aparte goedkeuringssleutel bij de hand | Ontgrendel met de herstelset, verwijder de verloren sleutel met de goedkeuringssleutel en voeg daarna een nieuwe ontgrendelsleutel toe |
| Ontgrendelsleutel kwijt, geen goedkeuringssleutel | Ontgrendel met de herstelset en meld de sleutel als verloren op de pagina **Sleutelslots**. Na 3 tot 7 dagen kan die worden verwijderd, voeg daarna een nieuwe ontgrendelsleutel toe |
| Herstelset kwijt | Maak een nieuwe met een werkende ontgrendelsleutel; de oude afdruk werkt niet meer |
| Alles kwijt | Een eigenaar of beheerder voegt het lid opnieuw toe |
| De laatste sleutelhouder verliest alles | Niet te herstellen, daarom wordt om de herstelset en een tweede sleutelhouder gevraagd |
| Lid verwijderd | De sleutels en tokens van het lid vervallen meteen |

De server weigert het verwijderen van een ontgrendelsleutel, het verwijderen van een lid of het vertrek van een lid als er daarna minder dan twee sleutelhouders en geen herstelcode zouden overblijven.

## Gerelateerd

- [Beveiligingsmodel](/nl/docs/security-model)
- [Beveiligingsadviezen](/nl/docs/security-advisories#approvals)
- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
