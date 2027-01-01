---
title: "Machines en clusters"
description: "Hoeveel machines een licentie dekt, waarom een nieuwe machine de eerste 7 dagen gratis is, wat er boven de limiet gebeurt en hoe clusters worden geteld."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: nl
sourceHash: "fe45ab4fe73577b3"
---

# Machines en clusters

Een licentie dekt maximaal 5 machines die de apps van de klant draaien, allemaal tegelijk. Een nieuwe machine is de eerste 7 dagen gratis, dus voor een korte test, een verhuizing of een vervanging op een andere machine is geen extra licentie nodig. Het aantal licenties per abonnement staat op de [prijzenpagina](/nl/pricing).

## Hoe een machine wordt geteld

<!-- proof: machine-limits, machine-judgement -->

- Een machine telt mee vanaf de achtste dag na haar eerste app-licentie, zolang een app erop een licentie heeft waarvan de verlengingsdatum niet is verstreken.
- Er zijn tegelijk zoveel nieuwe machines mogelijk als het abonnement dekt, en nooit meer dan 100 tenzij de bestelling anders zegt. Nieuw werk op nog een machine wordt geweigerd en er wordt niets aangemaakt. Het herstellen van de eigen gegevens van de klant werkt daar toch; werk bij een oudere `rdc` die eerst bij.
- Een machine wordt geteld aan de hand van haar hardware- en systeemidentiteit. Een machine die naar nieuwe hardware is verplaatst, blijft dezelfde machine als haar licentie binnen 40 dagen na uitgifte wordt vernieuwd, of binnen 72 uur bij een gratis abonnement waarvoor nooit is betaald. Een opnieuw geïnstalleerd systeem is een nieuwe machine.
- Een machine die alleen een gepushte kopie bewaart, die nooit is gestart, telt niet mee.

| Abonnement | Gedekte machines | Nieuwe machines tegelijk |
|---|---|---|
| Free-account | 2 | 2 |
| Professional, gratis voor wie in aanmerking komt | 3 (1 tot de goedkeuring rond is) | 3 (1) |
| Professional | 5 per licentie | hetzelfde aantal |
| Business | 5 per licentie | hetzelfde aantal, hoogstens 100 |
| Enterprise | 5 per licentie, of het aantal van de bestelling | 100, of het aantal van de bestelling |

## Een machine verwijderen

<!-- proof: new-work-judgement -->

Verwijder een machine die niet meer wordt gebruikt, en haar plaats is meteen vrij. Alles erop blijft draaien: apps, licentieverlengingen, back-ups en het herstellen van de eigen gegevens van de klant. Alleen nieuw werk wacht daar 7 dagen. Is de machine na 7 dagen nog in gebruik, dan komt ze vanzelf terug en telt ze weer mee. Een uitgeschakelde machine blijft verwijderd. Een eigenaar of beheerder kan elke machine verwijderen en dat binnen 24 uur ongedaan maken. Tijdens de eerste 7 dagen kan ook degene die een machine heeft toegevoegd haar verwijderen, en dat op dezelfde manier ongedaan maken.

## Boven de limiet

<!-- proof: machine-judgement, new-work-judgement -->

Zijn er meer machines dan het abonnement dekt, dan stopt niets wat draait en zijn er geen extra kosten.

| Wanneer | Wat wacht | Wat doorgaat |
|---|---|---|
| Vanaf de dag dat een machine meetelt en het abonnement vol is | Nieuw werk op de extra machines: aanmaken, kopiëren, een app hierheen verplaatsen, testherstel | Draaiende apps, herstarts, verlengingen, back-ups |
| Na 30 dagen | Hetzelfde werk op alle machines | Hetzelfde, en een app verplaatsen naar een gedekte machine |
| De eigen gegevens van de klant herstellen | Wacht nooit. Werk bij een oudere `rdc` die eerst bij | Werkt op elke machine, ook op een verwijderde |
| Weer binnen het abonnement, na het verwijderen van een machine of het toevoegen van een licentie | Niets | Alles, meteen |

De extra machines zijn de laatst toegevoegde, tenzij een eigenaar of beheerder andere kiest. De eigenaar krijgt een e-mail op dag 5 van een nieuwe machine die extra zal zijn, op de dag dat het abonnement wordt overschreden, en 7 en 23 dagen later. De laatste drie noemen de extra machines en de dag vanaf wanneer nieuw werk op alle machines wacht. Die periode begint met de e-mail over de overschrijding van het abonnement. Lijkt de telling niet te kloppen, antwoord dan op de e-mail of schrijf naar de [ondersteuning](/nl/contact): een persoon kijkt het na. Tot het antwoord er is, wacht geen werk vanwege de telling en staan de 30 dagen stil.

## Maandelijkse uitgiften van repositorylicenties

De gebruikspagina in het portaal en `rdc plan status -m <machine>` tonen de stand voor de huidige kalendermaand (UTC). Een app telt één keer per machine en maand. Een extra licentie voor die app op die machine, bijvoorbeeld via `rdc plan refresh`, telt niet mee. De eigen verlengingen van de machine en mislukte pogingen tellen ook niet mee.

## Clusters

Clustering hoort bij een Enterprise-overeenkomst, via een gecertificeerde lokale partner of rechtstreeks via Rediacc. Het is geen optie die u zelf kunt afnemen.

1. **Een node is een machine.** Het cluster zelf wordt niet geteld, maar elke node die apps draait wel.
2. **Bouwen is gratis.** Het cluster aanmaken, nodes toevoegen en het control plane opzetten vragen geen licentie. Een node telt mee zodra er een app op staat, en de eerste 7 dagen zijn gratis, net als bij elke machine.
3. **Een clusterfork op bestaande nodes** voegt geen machine toe. Elke repository in het geforkte cluster krijgt bij het eerste gebruik een eigen licentie.
4. **Een cluster verkleinen** of vernietigen maakt de plaatsen van de nodes vrij.
5. **Groei stopt niets.** Een cluster met meer nodes dan het abonnement dekt, blijft draaien. Nieuw werk wacht zoals beschreven onder [Boven de limiet](#over-the-limit).

Het aantal machines voor clusters wordt in de bestelling afgesproken. Zie [Contact](/nl/contact) om dat gesprek te beginnen.

## Gerelateerd

- [Abonnement en licenties](/nl/docs/subscription-licensing)
- [Licenties verlengen op machines](/nl/docs/subscription-licensing-renewal)
