---
title: "Vývojové prostredia pripravené za pár sekúnd"
description: "Forknite produkčný repozitár do izolovaného vývojového prostredia na jedno použitie za pár sekúnd, s rovnakými údajmi a službami."
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: sk
sourceHash: "18f994c9e44e7db7"
---

# Vývojové prostredia pripravené za pár sekúnd

Stagingové prostredia sa od produkcie časom odchyľujú ručnými zmenami, nesúladom verzií a zastaranými údajmi. [Fork](/sk/docs/repositories) tomu predchádza: je to kópia repozitára, ktorá zdieľa nezmenené údaje so zdrojom, takže prostredie sa za pár sekúnd spustí so skutočnými údajmi a skutočnými definíciami služieb a kým sa od zdroja neodchýli, nezaberá takmer žiadne ďalšie miesto na disku.

> Táto stránka opisuje prípad použitia, nie prípadovú štúdiu zákazníka.

## Čo fork dáva vývojárovi

- **Zhoda s produkciou.** Fork má súbory, databázy a definície compose rodiča z okamihu forkovania.
- **Rýchlosť.** Forkovanie repozitára s veľkosťou 1 GB trvá približne rovnako ako repozitára so 100 GB. `--up` v tom istom kroku pripojí repozitár a spustí služby.
- **Izolácia.** Fork má vlastného démona Docker a vlastné súkromné adresy. Práca v ňom sa rodiča nedotkne.
- **Nízke náklady.** Spoločné bloky sa ukladajú raz, takže miesto zaberajú iba zmeny.
- **Bezpečné prihlasovacie údaje.** [Tajomstvá repozitára](/sk/docs/repositories-secrets) sa do forkov nekopírujú, takže vývojová kópia nemôže voči externým službám vystupovať ako produkčná identita.

Prihlasovacie údaje zapísané do súborov v repozitári sa skopírujú spolu s údajmi. Pozrite si [Čo Rediacc neizoluje](/sk/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Vytvorenie a zahodenie prostredia

1. Forknite repozitár a spustite ho:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Vo výstupe si pozrite trasy proxy alebo spustite `rdc machine status server-1 --containers`. Trasy forku sú pod subdoménou rodiča, napríklad `api-fork-feature-x.my-app.server-1.example.com`.
3. Pracujte vo forku. `rdc repo diff my-app:feature-x` ukáže, ktoré súbory sa zmenili.
4. Po skončení ho odstráňte:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Tie isté príkazy fungujú zo skriptu alebo z úlohy CI, pretože `rdc` je nástroj príkazového riadka. Keď ďalší krok nepotrebuje pripravené služby, pridajte k `--up` prepínač `--no-wait`.

## Uchovanie stavu, ktorý stojí za to

Fork, ktorý sa osvedčil, sa dá zmraziť do pomenovaného commitu a neskôr sa dá znova vytvoriť jeho checkout. Pozrite si [Vetvenie ako v Gite](/sk/docs/repo-branching).

## Súvisiace

- [Repozitáre](/sk/docs/repositories)
- [Vetvenie ako v Gite](/sk/docs/repo-branching)
- [rdc repo diff](/sk/docs/repo-diff)
- [Obnova v čase](/sk/docs/time-travel-recovery)
- [Aktualizácie bez rizika](/sk/docs/risk-free-upgrades)
