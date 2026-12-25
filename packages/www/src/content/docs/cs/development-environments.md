---
title: "Vývojová prostředí, která se spustí za pár sekund"
description: "Vytvořte za pár sekund z produkčního repozitáře fork jako izolované, jednorázové vývojové prostředí se stejnými daty a službami."
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: cs
sourceHash: "18f994c9e44e7db7"
---

# Vývojová prostředí, která se spustí za pár sekund

Testovací (staging) prostředí se od produkce postupně vzdalují ručními zásahy, rozdílnými verzemi a zastaralými daty. [Fork](/cs/docs/repositories) se tomu vyhne: je to kopie repozitáře, která se zdrojem sdílí nezměněná data. Prostředí tak během sekund nastartuje se skutečnými daty a skutečnými definicemi služeb a zpočátku nezabírá téměř žádné další místo na disku, dokud se nezačne odlišovat.

> Tato stránka popisuje příklad použití, ne případovou studii zákazníka.

## Co vývojář s forkem získá

- **Shodu s produkcí.** Fork má soubory, databáze a definice compose původního repozitáře z okamžiku vytvoření forku.
- **Rychlost.** Vytvoření forku trvá u repozitáře o velikosti 1 GB i 100 GB přibližně stejně. `--up` v jednom kroku připojí a spustí služby.
- **Izolaci.** Fork má vlastního démona Dockeru a vlastní privátní adresy. Práce v něm se původního repozitáře nemůže dotknout.
- **Nízké náklady.** Sdílené bloky se ukládají jednou, takže místo zabírají jen změny.
- **Bezpečné přihlašovací údaje.** [Tajné údaje repozitáře](/cs/docs/repositories-secrets) se do forků nekopírují, takže vývojová kopie nemůže u externích služeb vystupovat jako produkce.

Přihlašovací údaje zapsané do souborů uvnitř repozitáře se kopírují spolu s daty. Viz [Co Rediacc neizoluje](/cs/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Vytvoření a zrušení prostředí

1. Vytvořte fork repozitáře a spusťte ho:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Přečtěte si trasy proxy ve výstupu, nebo spusťte `rdc machine status server-1 --containers`. Trasy forku leží pod subdoménou původního repozitáře, například `api-fork-feature-x.my-app.server-1.example.com`.
3. Pracujte ve forku. `rdc repo diff my-app:feature-x` ukáže, které soubory se změnily.
4. Až budete hotovi, odstraňte ho:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Stejné příkazy lze spustit ze skriptu nebo z úlohy CI, protože `rdc` je nástroj příkazového řádku. Když další krok nepotřebuje, aby služby už byly připravené, přidejte k `--up` přepínač `--no-wait`.

## Uchování užitečného stavu

Fork, který se osvědčí, lze zmrazit do pojmenovaného commitu a později z něj znovu udělat checkout. Viz [Větvení jako v Gitu](/cs/docs/repo-branching).

## Související

- [Repozitáře](/cs/docs/repositories)
- [Větvení jako v Gitu](/cs/docs/repo-branching)
- [rdc repo diff](/cs/docs/repo-diff)
- [Obnova zpět v čase](/cs/docs/time-travel-recovery)
- [Aktualizace bez rizika](/cs/docs/risk-free-upgrades)
