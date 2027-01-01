---
title: "Produljenje licenci na strojevima"
description: "Kako strojevi sami produljuju svoje licence za sigurnosne kopije bez nadzora i kako protumačiti blokiranu sigurnosnu kopiju."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: hr
sourceHash: "eae778938efb6be3"
---

# Produljenje licenci na strojevima

Zakazane sigurnosne kopije izvode se bez nadzora i trebaju licencu koja nije istekla. Licenca forka traje najviše 7 dana, a strojevi nemaju vjerodajnice korisničkog računa. Samostalno produljenje to rješava: stroj produljuje na temelju vlastite instalirane licence, bez tokena i bez prijave.

## Kako radi produljenje

Svaka licenca bilježi adresu poslužitelja korisničkih računa koji ju je potpisao. Stroj svoju instaliranu licencu predočuje tom poslužitelju, koji provjerava vlastiti potpis i vraća novu licencu s novim rokom valjanosti. Stroj je instalira i ponovno provjerava. Stroj koji radi s dva poslužitelja korisničkih računa produljuje licence kod svakoga od njih. Produljenje ujedno ponovno veže licencu uz stroj nakon premještanja VM-a.

Svaka zakazana sigurnosna kopija najprije pokušava produljenje. Taj pokušaj nije uvjet: odbijanje, mrežni problem ili stariji Rediacc agent nikada ne sprječavaju samu sigurnosnu kopiju. Licence se mogu osvježiti i ručno s radne stanice:

```bash
rdc plan refresh -m <machine>
```

Ako ste prijavljeni, naredba ponovno dohvaća licence stroja s računa. Bez prijave stroj sam produljuje svoje licence koje su na redu, kao i prije sigurnosne kopije.

Jedan repozitorij s isteklom licencom ne blokira ostale na istom stroju.

## Zašto se produljenje odbija

| Uzrok | Rješenje |
|---|---|
| Pretplata je prestala vrijediti, obustavljena je ili joj je prošao poček | Riješite naplatu. Produljenje se nastavlja kada pretplata ponovno bude aktivna |
| Delegacijski certifikat istekao je ili je opozvan | Produljite certifikat na vlastitom poslužitelju |
| Stroj se više ne podudara i prošlo je razdoblje od 40 dana | Izdajte licencu ponovno s trenutačnog stroja |

Produljenje se nikada ne odbija zbog broja strojeva, niti zato što je neki stroj uklonjen.

Odbijeno produljenje ne dira instaliranu licencu, a stroj na njoj radi dalje do njezina konačnog isteka.

## Kako protumačiti blokiranu sigurnosnu kopiju

Kada licenciranje odbije sigurnosnu kopiju, stroj to zabilježi. Provjerite s:

```bash
rdc machine status <machine> --licenses
```

Stupac `backups` prikazuje `BLOCKED` s razlogom, a isti se tekst ispisuje ispod tablice kao pogreška. Stupac `renewed` prikazuje ishod posljednjeg produljenja bez nadzora, uključujući poslužiteljev kod odbijanja, po kojem se problem s naplatom razlikuje od problema s certifikatom. Uspješno produljenje ili sigurnosna kopija koja prođe provjeru uklanja oznaku. Ništa ne treba potvrđivati.

## Povezano

- [Što je potrebno za svaku operaciju](/hr/docs/subscription-licensing-operations)
- [Strojevi i klasteri](/hr/docs/subscription-licensing-slots)
- [Lanac licenci i delegiranje](/hr/docs/license-chain)
