---
title: "Podatkovne regije"
description: "Kje so shranjeni podatki uporabniškega računa, kaj je zagotovljeno v posamezni regiji in kako deluje regionalna hramba podatkov."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: sl
sourceHash: "5f34880b7a0065fa"
---

# Podatkovne regije

Uporabniški račun se ustvari v eni podatkovni regiji in njegovi podatki se hranijo v shrambi te regije. Izbira je trajna: uporabniškega računa ni mogoče premakniti v drugo regijo, poti za selitev ni. Regijo izberite glede na to, kje morajo biti podatki po zakonu, ne glede na to, kje so danes strežniki.

## Regije

| Regija | Domena | Lokacija |
|---|---|---|
| Evropa (EU) | `eu.rediacc.cloud` | Evropska unija |
| Združene države (US) | `us.rediacc.cloud` | Vzhod Severne Amerike |
| Azija in Pacifik | `asia.rediacc.cloud` | Azija in Pacifik |

Lokacija je regija Cloudflare, ne mesto podatkovnega centra. Cloudflare je ameriško podjetje in mesta ne zagotavlja.

Izdelek teče na domenah `rediacc.cloud`. Dokumentacija in predstavitvena spletna stran sta na `www.rediacc.com`, kjer izbirnik regije ob registraciji predlaga regijo glede na lokacijo obiskovalca, ob prijavi pa po kratkem odštevanju, ki ga je mogoče preklicati, preusmeri v regijo uporabniškega računa. Podjetja z lastno uvedbo uporabijo v izbirniku možnost »Stranka Enterprise?«. Za iskanje regije se pošlje samo domena e-poštnega naslova, naslov pa le vnaprej izpolni stran za prijavo.

## Kaj ostane v regiji

- **Podatki uporabniškega računa:** e-poštni naslov, ime, organizacija, članstva v ekipah, imena strojev in revizijski dnevnik. Pri Cloudflare so berljivi.
- **Zapisi o obračunavanju in naročninah:** paket, aktivacije in izdaje licenc.
- **Šifrirani konfiguracijski bloki:** šifrirajo se na odjemalcu, strežnik jih ne more prebrati.
- **Gostovane varnostne kopije:** pred nalaganjem šifrirane s ključi, ki jih ima stranka.
- **Transakcijska e-pošta:** ponastavitve gesel, povezave za prijavo in obvestila, poslana z regionalne končne točke. Azija in Pacifik uporablja končno točko v EU.

## Kaj je globalno

- **Izdaje CLI:** javne binarne datoteke v globalnem omrežju CDN.
- **Predstavitvena spletna stran in dokumentacija:** strežeta se po vsem svetu z robnih lokacij.

## Infrastruktura po regijah

| Komponenta | EU | US | Azija in Pacifik |
|---|---|---|---|
| Podatkovna zbirka | Namig: vzhodna Evropa | Namig: vzhod Severne Amerike | Namig: Azija in Pacifik |
| Shramba konfiguracij, varnostnih kopij in revizijskega dnevnika | Jurisdikcija EU (zagotovljena) | Brez jurisdikcije (po najboljših močeh) | Brez jurisdikcije (po najboljših močeh) |
| E-pošta | Frankfurt | Virginia | Frankfurt |

V regiji EU je shramba za konfiguracije, varnostne kopije in revizijski dnevnik vezana na zagotovljeno jurisdikcijo, ki jo Cloudflare uveljavlja kot strogo omejitev. Umestitev podatkovne zbirke ter shramba v regijah US ter Azija in Pacifik uporabljata namige o lokaciji, ki se upoštevajo po najboljših močeh. Cloudflare ne zagotavlja, da tečejo v predlagani regiji.

Cloudflare ostaja ameriško podjetje, za katero velja ameriško pravo. Z vsakim paketom z uporabniškim računom lahko strežnik uporabniških računov poganjate tudi na lastnem strežniku: glejte [Namestitev na lastni infrastrukturi](/sl/docs/on-premise).

Vsaka regija ima svojo podatkovno zbirko in shrambo, poizvedb prek več regij ni. Regije prečkajo trije tokovi podatkov. E-pošta za Azijo in Pacifik odhaja s končne točke v EU. Telemetrija iz vseh regij gre na eno končno točko v EU. Če je organizacija sprejela besedilo o Rediacc AI, gredo njeni klepeti prek svetovnega omrežja Cloudflare k družbi Anthropic. Anthropic jih lahko obdeluje v Združenih državah Amerike, Evropi, Aziji in Avstraliji, podatke pa hrani v Združenih državah Amerike. Podrobnosti so v [Pogodbi o obdelavi podatkov](/sl/data-processing-agreement).

## Šifriranje konfiguracije

Konfiguracijski bloki so pred nalaganjem šifrirani na odjemalcu, zato ima strežnik samo šifrirano besedilo. En ključ organizacije šifrira vse konfiguracije, vsak član pa ta ključ odklene s ključem za dostop ali obnovitveno kodo. Strežnik ključa organizacije nikoli nima. Glejte [Shramba konfiguracij](/sl/docs/config-storage).

## Za pregled skladnosti

- Uporabniški račun obstaja v natanko eni regiji.
- Vsaka regija ima svojo podatkovno zbirko in shrambo S3.
- Rediacc ključ organizacije hrani samo v zapečateni obliki in ga ne more odpreti. Gostovana ukazna storitev prejme ključe delov konfiguracije, ki jih odpre ([katere dele in za koliko časa](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Povezane strani

- [Skladnost z GDPR](/sl/docs/legal-gdpr)
- [Podatkovna suverenost](/sl/docs/legal-data-sovereignty)
- [Shramba konfiguracij](/sl/docs/config-storage)
- [Upravljanje uporabniškega računa](/sl/docs/account-management)
