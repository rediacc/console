---
title: "Lanac licenci i delegiranje"
description: "Kako Rediacc izdavanje licenci čini otpornim na neprimjetne izmjene i kako radi delegirano potpisivanje za instalacije na vlastitoj infrastrukturi."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: hr
sourceHash: "b022967ff67ec012"
---

# Lanac licenci i delegiranje

Svaka licenca koju izda poslužitelj korisničkih računa upisuje se u evidenciju u koju se samo dodaje, a svaki je zapis kriptografski povezan s prethodnim. Izmjene, ponovljene upotrebe i dijeljenje licenci tako se mogu otkriti na samom stroju. Instalacije na vlastitoj infrastrukturi to proširuju delegacijskim certifikatom, koji vlastitom poslužitelju omogućuje potpisivanje licenci unutar ograničenja pretplate.

## Od čega lanac štiti

- **Preskočeni ili premješteni zapisi.** Redni brojevi po pretplati samo rastu.
- **Izmijenjena povijest.** Svaki je zapis vezan uz sve prethodne, pa izmjena neke prošle licence poništava sve koje slijede.
- **Vraćanje poslužitelja unatrag.** Rediacc agent na svakom poslužitelju pamti najveći redni broj koji je vidio za svaki repozitorij, pa se poslužitelj koji se vrati u prošlost odbija.

Stroj odbija licencu koja ne prođe bilo koju od ovih provjera i javlja razlog. Ponovna provjera već instalirane licence prihvaća se, pa se repozitoriji svaki put normalno pokreću.

## Što stroj provjerava

| Provjera | Neuspjeh znači |
|---|---|
| Potpis je valjan | Licenca je krivotvorena ili izmijenjena |
| Redni broj nije manji od posljednjeg viđenog | Poslužitelj je vratio lanac unatrag |
| Ponovljeni redni broj nosi isti hash lanca | Lanac se račvao i isti je broj ponovno upotrijebljen |
| Hash lanca odgovara sadržaju licence | Zapis u lancu je izmijenjen |

Samo radnje koje provjeravaju na punoj razini čitaju ili pomiču zapisano stanje lanca. Pokretanje repozitorija nikada ga ne pomiče. Pogledajte [Što je potrebno za svaku operaciju](/hr/docs/subscription-licensing-operations).

## Kako se licenca izdaje i produljuje

Radna stanica traži licencu dok je autentificirana, a poslužitelj je potpisuje sljedećim rednim brojem. Produljenje se pokreće sa stroja, koji nema vjerodajnice korisničkog računa: sama je instalirana licenca dokaz prava. Produljenje zadržava identitet repozitorija i dobiva nova razdoblja valjanosti. Produljenje se nikada ne odbija zbog broja strojeva, dok se nova licenca može odbiti. Pogledajte [Produljenje licenci na strojevima](/hr/docs/subscription-licensing-renewal).

Produljenje se može odbiti s jednim od ovih kodova. Odbijanje ne dira instaliranu licencu.

| Kod | Značenje |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Potpis ili hash lanca ne odgovara zapisu poslužitelja |
| `INVALID_LICENSE_PAYLOAD` | Licenca je neispravnog oblika |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Priloženi delegacijski certifikat nije prošao provjeru, istekao je ili je opozvan |
| `LICENSE_IDENTITY_MISMATCH` | Stroj nije licencirani stroj, a razdoblje odgode od 40 dana je prošlo |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Pretplata zahtijeva pozornost |
| `MACHINE_REMOVED` | Stroj je uklonjen s korisničkog računa. Pogledajte [Zašto se produljenje odbija](/hr/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Repozitorij pripada drugoj pretplati |
| `LICENSE_RENEWAL_FAILED` | Bilo koji drugi neuspjeh |

## Delegiranje za instalacije na vlastitoj infrastrukturi
<!-- proof: delegated-key, one-active -->

Vlastiti poslužitelj potpisuje licence vlastitim ključem, a za to ga ovlašćuje delegacijski certifikat nadređenog poslužitelja korisničkih računa. Rediacc agent provjerava obje razine: certifikat prema tvrtki Rediacc, a zatim licencu prema certifikatu. Stroj odbija licencu koja prekoračuje paket, veličinu repozitorija ili ukupan broj izdavanja iz certifikata, ili koja se koristi nakon isteka certifikata. Sam vlastiti poslužitelj broji strojeve i mjesečna izdavanja. Svaka pretplata ima jedan aktivan certifikat, a kupci njime upravljaju na portalu na adresi **/account/delegation-certs**.

Valjanost, zadane vrijednosti po paketu, provođenje pravila o jednom aktivnom certifikatu i postupak na portalu opisani su na stranici [Delegacijski certifikati](/hr/docs/license-chain-delegation). Produljenje bez pristupa internetu, otkrivanje račvanja lanca i revizije opisani su na stranici [Produljenje i revizija bez pristupa internetu](/hr/docs/license-chain-air-gapped).

## Povezano

- [Delegacijski certifikati](/hr/docs/license-chain-delegation)
- [Produljenje i revizija bez pristupa internetu](/hr/docs/license-chain-air-gapped)
- [Instalacija na vlastitoj infrastrukturi](/hr/docs/on-premise)
- [Pretplata i licenciranje](/hr/docs/subscription-licensing)
- [Kanali izdanja](/hr/docs/release-channels)
