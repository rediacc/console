---
title: "Canale de lansare"
description: "Cu ce diferă Edge de Stable și ce canal să folosiți."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: ro
sourceHash: "ae269d80d87b7991"
---

Rediacc distribuie actualizările CLI prin două canale, **Stable** și **Edge**. Ambele se conectează la același produs, deci un cont, planul și limitele lui sunt identice pe oricare dintre ele. Canalele diferă doar prin cât de repede ajunge o versiune la o instalare.

## Comparația canalelor

| | Stable | Edge |
|---|---|---|
| **Ritmul de lansare** | După 7 zile de rulare de probă pe Edge | La fiecare merge în main |
| **Potrivit pentru** | Producție și sarcini de lucru plătite | Acces timpuriu și evaluare |
| **Compromis** | Funcțiile cele mai noi ajung cu până la 7 zile mai târziu | Cod mai nou, mai puțin testat |
| **Planuri, limite, cont și date** | Aceleași | Aceleași |

Edge este varianta implicită: scripturile de instalare și `rdc update` îl folosesc dacă nu este ales un canal sau dacă nu este deja salvat unul în configurație. Pentru producție și sarcini de lucru plătite se alege Stable. Remedierile critice pot fi lansate pe Stable fără să aștepte perioada de probă.

## Cum funcționează promovarea

1. Fiecare merge în main este lansat imediat pe Edge.
2. După 7 zile pe Edge, versiunea este promovată pe Stable.
3. O remediere critică poate ajunge pe ambele canale deodată.

Stable rămâne deci în urma Edge cu cel mult 7 zile, iar perioada de probă prinde regresiile înainte să ajungă la el.

## Un produs, două canale

Un cont se află în regiunea lui de date (`eu.rediacc.cloud`, `us.rediacc.cloud` sau `asia.rediacc.cloud`), indiferent de canalul folosit. Schimbarea canalului nu atinge niciodată contul, datele sau abonamentul. Vedeți [Regiunile de date](/ro/docs/data-regions).

## Schimbarea canalului

CLI-ul folosește canalul ales la instalare. Comenzile de instalare, configurarea managerului de pachete și etichetele Docker pentru fiecare canal se află în [Instalare](/ro/docs/installation). Pentru a schimba canalul unui CLI instalat:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Politica de versiuni

Administratorul root al unei instalări stabilește la **/account/admin/version-policy** cele mai vechi versiuni de client pe care le acceptă serviciul, astfel încât o versiune poate fi retrasă fără să aștepte actualizarea tuturor instalărilor. Fiecare tip de client (CLI, desktop și web) are propriul rând.

1. **Add** cu numele tipului de client, lângă **Add policy for:**, deschide un rând nou pentru un tip de client care nu are unul.
2. **Edit** stabilește **Min Version**, sub care serviciul refuză clientul, și **Warn Version**, sub care clientului i se cere să se actualizeze.
3. **Save**, sau **Add** într-un rând nou, consemnează modificarea, cu ora și administratorul care a făcut-o.

## Pagini conexe

- [Instalare](/ro/docs/installation)
- [Regiunile de date](/ro/docs/data-regions)
