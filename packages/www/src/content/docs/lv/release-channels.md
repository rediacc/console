---
title: "Laidienu kanāli"
description: "Ar ko atšķiras Edge un Stable un kuru kanālu izmantot."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: lv
sourceHash: "ae269d80d87b7991"
---

Rediacc piegādā CLI atjauninājumus pa diviem kanāliem: **Stable** un **Edge**. Abi savienojas ar to pašu produktu, tāpēc konts, tā plāns un ierobežojumi abos ir vienādi. Kanāli atšķiras tikai ar to, cik ātri laidiens nonāk instalācijā.

## Kanālu salīdzinājums

| | Stable | Edge |
|---|---|---|
| **Izvietošanas biežums** | Pēc 7 dienu pārbaudes laika Edge kanālā | Katra apvienošana main zarā |
| **Piemērots** | Produkcijas videi un maksas darba slodzēm | Agrīnai piekļuvei un izvērtēšanai |
| **Kompromiss** | Jaunākās iespējas pienāk līdz 7 dienām vēlāk | Jaunāks, mazāk pārbaudīts kods |
| **Plāni, ierobežojumi, konts un dati** | Vienādi | Vienādi |

Edge ir noklusējums: instalēšanas skripti un `rdc update` to izmanto, ja vien kanāls nav izvēlēts vai jau saglabāts konfigurācijā. Produkcijas videi un maksas darba slodzēm izvēlas Stable. Kritiskus steidzamos labojumus var izlaist Stable kanālā, negaidot pārbaudes laika beigas.

## Kā notiek pārcelšana uz Stable

1. Katra apvienošana main zarā uzreiz tiek izlaista Edge kanālā.
2. Pēc 7 dienām Edge kanālā laidienu pārceļ uz Stable.
3. Kritisks steidzams labojums var nonākt abos kanālos vienlaikus.

Tāpēc Stable atpaliek no Edge ne vairāk kā par 7 dienām, un pārbaudes laikā regresijas atklājas, pirms tās nonāk Stable.

## Viens produkts, divi kanāli

Konts atrodas savā datu reģionā (`eu.rediacc.cloud`, `us.rediacc.cloud` vai `asia.rediacc.cloud`) neatkarīgi no kanāla. Kanāla maiņa nekad neskar kontu, tā datus vai abonementu. Skatiet [Datu reģioni](/lv/docs/data-regions).

## Kanāla maiņa

CLI izmanto instalēšanas laikā izvēlēto kanālu. Instalēšanas komandas, pakotņu pārvaldnieka iestatīšana un Docker tagi katram kanālam ir lapā [Instalēšana](/lv/docs/installation). Lai mainītu kanālu instalētam CLI:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Versiju politika

Izvietojuma galvenais administrators lapā **/account/admin/version-policy** iestata vecākās klientu versijas, ko pakalpojums pieņem, tāpēc laidienu var izņemt no lietošanas, negaidot, līdz katra instalācija atjauninās. Katram klienta veidam (CLI, darbvirsma un tīmeklis) ir sava rinda.

1. **Add** ar klienta veida nosaukumu blakus uzrakstam **Add policy for:** atver jaunu rindu klienta veidam, kuram tās nav.
2. **Edit** iestata **Min Version**, zem kuras pakalpojums klientu noraida, un **Warn Version**, zem kuras klientam paziņo, ka tas jāatjaunina.
3. **Save** vai jaunā rindā **Add** reģistrē izmaiņu ar laiku un administratoru, kas to veica.

## Saistītās lapas

- [Instalēšana](/lv/docs/installation)
- [Datu reģioni](/lv/docs/data-regions)
