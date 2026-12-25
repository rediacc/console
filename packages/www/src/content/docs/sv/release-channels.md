---
title: "Utgivningskanaler"
description: "Hur Edge och Stable skiljer sig åt och vilken kanal du ska köra."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: sv
sourceHash: "ae269d80d87b7991"
---

Rediacc levererar uppdateringar av CLI:t genom två kanaler, **Stable** och **Edge**. Båda ansluter till samma produkt, så ett konto, dess plan och dess gränser är identiska i båda. Kanalerna skiljer sig bara i hur snabbt en version når en installation.

## Jämför kanalerna

| | Stable | Edge |
|---|---|---|
| **Utgivningstakt** | Efter 7 dagars provtid på Edge | Vid varje sammanslagning till main |
| **Passar för** | Produktion och betalda arbetslaster | Tidig åtkomst och utvärdering |
| **Avvägning** | De nyaste funktionerna kommer upp till 7 dagar senare | Nyare, mindre testad kod |
| **Planer, gränser, konto och data** | Samma | Samma |

Edge är standard: installationsskripten och `rdc update` använder den om ingen kanal är vald eller redan sparad i konfigurationen. Välj Stable för produktion och betalda arbetslaster. Kritiska snabbrättningar kan ges ut till Stable utan att vänta ut provtiden.

## Så går en version från Edge till Stable

1. Varje sammanslagning till main ges ut till Edge direkt.
2. Efter 7 dagar på Edge går versionen vidare till Stable.
3. En kritisk snabbrättning kan gå till båda kanalerna samtidigt.

Stable ligger därför högst 7 dagar efter Edge, och provtiden fångar regressioner innan de når Stable.

## En produkt, två kanaler

Ett konto finns i sin dataregion (`eu.rediacc.cloud`, `us.rediacc.cloud` eller `asia.rediacc.cloud`) oavsett vilken kanal som körs. Byte av kanal påverkar aldrig kontot, dess data eller dess abonnemang. Se [Dataregioner](/sv/docs/data-regions).

## Byt kanal

CLI:t använder den kanal som valdes vid installationen. Installationskommandon, konfiguration av pakethanteraren och Docker-taggar per kanal finns i [Installation](/sv/docs/installation). Så här byter du kanal för ett installerat CLI:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Versionspolicy

Rotadministratören för en installation anger de äldsta klientversioner som tjänsten godtar på **/account/admin/version-policy**, så att en version kan tas ur bruk utan att du behöver vänta på att alla installationer uppdateras. Varje klienttyp (CLI, skrivbord och webb) har en egen rad.

1. **Add** med klienttypens namn, bredvid **Add policy for:**, öppnar en ny rad för en klienttyp som saknar rad.
2. **Edit** anger **Min Version**, under vilken tjänsten nekar klienten, och **Warn Version**, under vilken klienten uppmanas att uppdatera.
3. **Save**, eller **Add** på en ny rad, registrerar ändringen med tidpunkten och den administratör som gjorde den.

## Relaterat

- [Installation](/sv/docs/installation)
- [Dataregioner](/sv/docs/data-regions)
