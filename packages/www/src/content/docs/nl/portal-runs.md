---
title: Uitvoeringen in het portaal
description: "De geschiedenis van de laatste 30 dagen: elke opdracht die op de machines is uitgevoerd, met filters, resultaat, stappen en een link naar de details."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: nl
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Uitvoeringen in het portaal

Uitvoeringen is de geschiedenis van opdrachten op **/account/console/runs**. Elke opdracht die de executor van de organisatie uitvoert, laat een regel achter, dus u hoeft op de pagina geen machine te kiezen. Een mislukte uitvoering en een uitvoering die direct klaar was, staan net als alle andere in de lijst.

## Filterknoppen

Vier knoppen beperken de lijst. Er is altijd precies één actief, en als u wisselt, begint de lijst opnieuw bij de nieuwste uitvoering:

- **Van mij** toont de uitvoeringen die de ingelogde gebruiker heeft gestart. Dit is geselecteerd wanneer u de pagina opent.
- **Team** toont de uitvoeringen van het team van de gebruiker.
- **Lopend** toont de uitvoeringen die nog bezig zijn.
- **Mislukt** toont de uitvoeringen die zijn mislukt.

Het tekstvak boven de tabel filtert de geladen regels op opdracht, machine of repository.

## De lijst met uitvoeringen

De nieuwste regels staan bovenaan, 25, 50 of 100 per pagina. U bladert met **Vorige** en **Volgende**. De pagina toont geen totaal, omdat het tellen van alle uitvoeringen van de organisatie meer zou kosten dan de lijst waard is. De huidige pagina wordt elke paar seconden opnieuw gelezen, zodat een lopende regel de executor bijhoudt zonder dat u de pagina hoeft te herladen.

Elke regel toont:

- **Opdracht**, het opdrachtpad, bijvoorbeeld een `repo up`-uitvoering.
- **Machine**, de machine waarop deze is uitgevoerd, leeg bij een uitvoering zonder machine.
- **Toestand**, als label: Bezig, Losgekoppeld, Gelukt, Waarschuwingen, Mislukt, Geannuleerd of Contact verloren. Contact verloren betekent dat de executor de uitvoering niet meer meldt, dus het resultaat is onbekend.
- **Gestart**, als relatieve tijd.
- **Stappen**, een gestapelde balk bij een uitvoering die stappen met tijden heeft gemeld. Als u de balk opent, ziet u de stappen met de langzaamste eerst.
- **Details van uitvoering**, een link naar de [eigen pagina van de uitvoering](/nl/docs/portal-run-detail).

Als geen enkele uitvoering bij de knop en de tekst past, meldt de tabel dat in plaats van regels te tonen. Uitvoeringen worden 30 dagen bewaard en daarna gewist, dus oudere geschiedenis staat niet in de lijst.
