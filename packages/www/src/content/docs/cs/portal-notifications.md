---
title: Oznámení v portálu a e-mailová upozornění
description: Stránka Oznámení pro upozornění k licencím, zálohám a účtu a stránka Upozornění, která určuje, jaké e-maily portál posílá.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: cs
sourceHash: "bb35d442e0f794b3"
---

# Oznámení v portálu a e-mailová upozornění

Portál hlásí události na dvou místech. Oznámení jsou seznam upozornění k licencím, zálohám a účtu přímo v portálu. Stránka Upozornění určuje, které z těchto událostí přijdou také e-mailem.

## Oznámení

Stránka Oznámení na **/account/notices** slouží k tomu, abyste zjistili, co vyžaduje pozornost, aniž byste čekali na e-mail: licence, které se blíží termín aktualizace, záloha, která selhala, nebo certifikát, kterému brzy skončí platnost. Oznámení se uchovávají 180 dní. Zvonek v záhlaví portálu ukazuje počet nepřečtených a otevírá několik nejnovějších a Zobrazit vše vede na celou stránku.

Hlavní akce:

- **Přečteno** označí jedno oznámení jako přečtené. **Vše přečteno** ve zvonku takto označí všechna.
- **Skrýt** odstraní oznámení ze seznamu.
- **Zobrazit podrobnosti** rozbalí oznámení, které sdružuje několik repozitářů nebo licencí. Názvy repozitářů se objeví po odemčení úložiště konfigurací; do té doby každá položka ukazuje prvních 8 znaků svého GUID.
- **Otevřít časovou osu** se objeví u oznámení o forenzní anomálii a přejde na časovou osu dotčeného repozitáře.
- **Další** listuje dál do historie.

Oznámení o licencích uvádí u každé licence termín aktualizace a datum definitivního konce platnosti. Přesný příkaz, který každou z nich aktualizuje, ukáže `rdc plan status`. Licenci, jejíž repozitář už neexistuje, odstraníte příkazem `rdc plan retire <guid>` nebo tlačítkem Skrýt na stránce Tarif.

### Vyskakovací okna

Nové oznámení se také zobrazí ve vyskakovacím okně vpravo dole v portálu, vždy jen na jedné kartě prohlížeče. Oznámení, která existovala před první návštěvou v daném prohlížeči, nevyskakují.

- **Označit jako přečtené** oznámení vyřídí a sníží počet u zvonku.
- **Zavřít** skryje vyskakovací okno a ponechá oznámení nepřečtené.
- Informační a varovná okna zmizí po 10 sekundách; při najetí myší nebo zaměření se odpočet pozastaví. Kritická okna zůstávají, dokud s nimi něco neuděláte.
- Najednou se zobrazí nejvýše tři a `+N more` otevře zvonek.

Přepínač **Zobrazovat nová oznámení ve vyskakovacích oknech** v části **V portálu** na stránce Upozornění vyskakovací okna vypne. Zvonek funguje dál beze změny.

## Upozornění

Stránka Upozornění na **/account/notifications** slouží k výběru e-mailů, které portál posílá. Předvolby má každý člen vlastní a každý přepínač platí okamžitě.

Stránka má tři skupiny:

- **Zabezpečení.** Změny hesla, e-mailu a dvoufaktorového ověřování se posílají vždy a mají štítek Povinné. Přihlášení z nového zařízení, schválení zařízení pro CLI, vytvoření API tokenu, zablokování po neúspěšných přihlášeních a zrušení relací lze vypnout.
- **Organizace a produkt.** Přijaté pozvánky, změny rolí a týmů, připomenutí aktualizace a konce platnosti repozitářů, připomenutí prodloužení licence, stav záloh, konec platnosti certifikátu, testovací licence a delegačního certifikátu a varování o forenzních anomáliích. Událost se posílá jen tehdy, když se člena vzhledem k jeho roli týká.
- **Newsletter.** Volby Odebírat a Zrušit odběr řídí zasílání novinek o produktu a newsletteru, nezávisle na výše uvedených e-mailech k účtu.
