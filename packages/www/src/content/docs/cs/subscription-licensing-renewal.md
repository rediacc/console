---
title: "Prodlužování licencí na strojích"
description: "Jak si stroje samy prodlužují licence pro zálohy bez dohledu a jak číst zablokovanou zálohu."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: cs
sourceHash: "eae778938efb6be3"
---

# Prodlužování licencí na strojích

Plánované zálohy běží bez dohledu a potřebují licenci, která nevypršela. Licence forku platí nejvýše 7 dní a stroje nemají žádné přihlašovací údaje k účtu. Tuto mezeru uzavírá samostatné prodlužování: stroj si licenci prodlouží na základě vlastní nainstalované licence, bez tokenu a bez přihlášení.

## Jak prodloužení funguje

Každá licence zaznamenává adresu serveru účtů, který ji podepsal. Stroj svou nainstalovanou licenci předloží tomuto serveru, ten ověří vlastní podpis a vrátí čerstvou licenci s novou platností. Stroj ji nainstaluje a znovu ověří. Stroj, který obsluhuje dva servery účtů, prodlužuje licence vůči oběma. Prodloužení také po migraci virtuálního stroje znovu sváže licenci se strojem.

Každá plánovaná záloha se nejprve pokusí o prodloužení. Pokus probíhá v rámci možností, takže odmítnutí, problém se sítí ani starší agent Rediacc nikdy nezabrání samotné záloze. Licence lze také obnovit ručně z pracovní stanice:

```bash
rdc plan refresh -m <machine>
```

Po přihlášení příkaz znovu načte licence stroje z účtu. Bez přihlášení si stroj sám prodlouží ty své licence, u kterých je to potřeba, stejně jako před zálohou.

Jeden repozitář se zaniklou licencí neblokuje ostatní na stejném stroji.

## Proč je prodloužení odmítnuto

| Příčina | Řešení |
|---|---|
| Předplatné zaniklo, je pozastavené nebo mu uplynula ochranná lhůta | Fakturace. Prodlužování se obnoví, jakmile je předplatné aktivní |
| Delegační certifikát vypršel nebo byl odvolán | Prodlužte certifikát na serveru on-premise |
| Stroj už nesouhlasí a uplynula 40denní lhůta | Nechte licenci vydat znovu z aktuálního stroje |

Prodloužení se nikdy neodmítá kvůli počtu strojů ani proto, že byl stroj odebrán.

Odmítnuté prodloužení nechá nainstalovanou licenci beze změny a stroj na ni běží dál, dokud její platnost definitivně neskončí.

## Jak číst zablokovanou zálohu

Když licencování zálohu odmítne, stroj to zaznamená. Zkontrolujete to pomocí:

```bash
rdc machine status <machine> --licenses
```

Sloupec `backups` obsahuje `BLOCKED` s důvodem a stejný text je vypsán pod tabulkou jako chyba. Sloupec `renewed` ukazuje výsledek posledního prodloužení bez dohledu včetně kódu odmítnutí ze serveru, který rozlišuje problém s fakturací od problému s certifikátem. Úspěšné prodloužení nebo záloha, která projde kontrolou, značku vymaže. Nic není potřeba potvrzovat.

## Související

- [Co která operace potřebuje](/cs/docs/subscription-licensing-operations)
- [Stroje a clustery](/cs/docs/subscription-licensing-slots)
- [Řetězec licencí a delegace](/cs/docs/license-chain)
