---
title: "Kanály vydaní"
description: "Čím sa líšia Edge a Stable a ktorý kanál používať."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: sk
sourceHash: "ae269d80d87b7991"
---

Rediacc doručuje aktualizácie CLI dvoma kanálmi, **Stable** a **Edge**. Oba sa pripájajú k tomu istému produktu, takže účet, jeho balík a limity sú na oboch rovnaké. Kanály sa líšia iba tým, ako skoro sa vydanie dostane k inštalácii.

## Porovnanie kanálov

| | Stable | Edge |
|---|---|---|
| **Frekvencia nasadenia** | Po 7 dňoch overovania na Edge | Po každom zlúčení do main |
| **Vhodný na** | Produkciu a platené záťaže | Skorý prístup a skúšanie |
| **Kompromis** | Najnovšie funkcie prídu až o 7 dní neskôr | Novší, menej otestovaný kód |
| **Balíky, limity, účet a údaje** | Rovnaké | Rovnaké |

Predvolený je Edge: inštalačné skripty a `rdc update` ho použijú, pokiaľ nezvolíte iný kanál alebo iný už nie je uložený v konfigurácii. Pre produkciu a platené záťaže zvoľte Stable. Kritické opravy sa môžu vydať na Stable bez čakania na overovanie.

## Ako funguje povýšenie

1. Každé zlúčenie do main sa hneď vydá na Edge.
2. Po 7 dňoch na Edge sa vydanie povýši na Stable.
3. Kritická oprava môže ísť na oba kanály naraz.

Stable preto za Edge zaostáva najviac o 7 dní a overovanie zachytí regresie skôr, než sa k nemu dostanú.

## Jeden produkt, dva kanály

Účet je vo svojom dátovom regióne (`eu.rediacc.cloud`, `us.rediacc.cloud` alebo `asia.rediacc.cloud`) bez ohľadu na to, ktorý kanál beží. Prepnutie kanála sa nikdy nedotkne účtu, jeho údajov ani predplatného. Pozrite si stránku [Dátové regióny](/sk/docs/data-regions).

## Prepnutie kanála

CLI používa kanál zvolený pri inštalácii. Inštalačné príkazy, nastavenie správcov balíčkov a tagy Docker pre jednotlivé kanály sú v časti [Inštalácia](/sk/docs/installation). Prepnutie nainštalovaného CLI:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Pravidlá verzií

Hlavný správca nasadenia nastavuje na **/account/admin/version-policy** najstaršie verzie klientov, ktoré služba prijíma, takže vydanie možno vyradiť bez čakania, kým sa aktualizuje každá inštalácia. Každý typ klienta (CLI, desktop a web) má vlastný riadok.

1. **Add** s názvom typu klienta pri **Add policy for:** otvorí nový riadok pre typ klienta, ktorý ho ešte nemá.
2. **Edit** nastaví **Min Version**, pod ktorou služba klienta odmietne, a **Warn Version**, pod ktorou klientovi oznámi, aby sa aktualizoval.
3. **Save**, v novom riadku **Add**, zaznamená zmenu s časom a správcom, ktorý ju urobil.

## Súvisiace

- [Inštalácia](/sk/docs/installation)
- [Dátové regióny](/sk/docs/data-regions)
