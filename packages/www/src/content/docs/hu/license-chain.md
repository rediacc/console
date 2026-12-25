---
title: "Licenclánc és delegáció"
description: "Hogyan teszi a Rediacc kimutathatóvá a licenckiadás manipulálását, és hogyan működik a delegált aláírás helyszíni telepítéseknél."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: hu
sourceHash: "b022967ff67ec012"
---

# Licenclánc és delegáció

A fiókkiszolgáló által kiadott minden licenc egy csak hozzáfűzhető nyilvántartásba kerül, és minden bejegyzés kriptográfiailag kapcsolódik az előzőhöz. A manipuláció, a visszajátszás és a licencmegosztás így magán a gépen is észlelhetővé válik. A helyszíni telepítések ezt delegációs tanúsítvánnyal egészítik ki, amellyel egy helyi kiszolgáló az előfizetés korlátain belül licenceket írhat alá.

## Mi ellen véd a lánc

- **Kihagyott vagy átrendezett bejegyzések.** A sorszámok előfizetésenként monoton növekvők.
- **Módosított előzmények.** Minden bejegyzés az összes előzőhöz kötődik, így egy korábbi licenc módosítása érvényteleníti az utána következőket.
- **A kiszolgáló visszagörgetése.** Minden kiszolgálón a Rediacc-ügynök megjegyzi adattáranként a legmagasabb látott sorszámot, így elutasítja azt a kiszolgálót, amely korábbi állapotra állt vissza.

A gép elutasítja azt a licencet, amely ezen ellenőrzések bármelyikén megbukik, és jelzi az okot. A már telepített licenc újbóli ellenőrzését elfogadja, így az adattárak minden alkalommal rendben elindulnak.

## Mit ellenőriz a gép

| Ellenőrzés | A hiba jelentése |
|---|---|
| Az aláírás érvényes | A licencet hamisították vagy módosították |
| A sorszám nem alacsonyabb az utoljára látottnál | A kiszolgáló visszagörgette a láncot |
| Az ismétlődő sorszám ugyanazt a lánchasht hordozza | Egy elágazott lánc újrahasznált egy számot |
| A lánchash megegyezik a licenc tartalmával | Egy láncbejegyzést módosítottak |

A rögzített láncállapotot csak a teljes szinten ellenőrző műveletek olvassák vagy léptetik. Az adattár indítása sosem módosítja. Lásd: [Mi kell az egyes műveletekhez](/hu/docs/subscription-licensing-operations).

## Hogyan adják ki és újítják meg a licencet

A munkaállomás bejelentkezve kér licencet, a kiszolgáló pedig a következő sorszámmal írja alá. A megújítás a gépről fut, amely nem tárol fiók-hitelesítő adatokat: maga a telepített licenc a jogosultság bizonyítéka. A megújítás megtartja az adattár azonosságát, és új érvényességi időszakot kap. A megújítást sosem utasítják el a gépek száma miatt, míg egy új licencet igen. Lásd: [Licencmegújítás a gépeken](/hu/docs/subscription-licensing-renewal).

A megújítás az alábbi kódok egyikével utasítható el. Az elutasítás érintetlenül hagyja a telepített licencet.

| Kód | Jelentés |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Az aláírás vagy a lánchash nem egyezik a kiszolgáló nyilvántartásával |
| `INVALID_LICENSE_PAYLOAD` | A licenc hibás formátumú |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | A csatolt delegációs tanúsítvány érvénytelen, lejárt vagy visszavonták |
| `LICENSE_IDENTITY_MISMATCH` | A gép nem a licencelt gép, és a 40 napos türelmi idő lejárt |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Az előfizetés beavatkozást igényel |
| `MACHINE_REMOVED` | A gépet eltávolították a fiókból. Lásd: [Miért utasíthatja el a kiszolgáló a megújítást](/hu/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Az adattár másik előfizetéshez tartozik |
| `LICENSE_RENEWAL_FAILED` | Bármely egyéb hiba |

## Delegáció helyszíni telepítéshez

A helyszíni kiszolgáló a saját kulcsával írja alá a licenceket; ezt a kulcsot a fölérendelt fiókkiszolgáló delegációs tanúsítványa hatalmaz fel. A Rediacc-ügynök mindkét szintet ellenőrzi: a tanúsítványt a Rediacc alapján, majd a licencet a tanúsítvány alapján. A gép elutasítja azt a licencet, amely túllépi a tanúsítványban szereplő csomagot, adattárméretet vagy összes kiadást, vagy amelyet a tanúsítvány lejárta után használnak. A gépeket és a havi kiadásokat maga a helyszíni kiszolgáló számolja. Minden előfizetésnek egy aktív tanúsítványa van, amelyet az ügyfelek a portálon a **/account/delegation-certs** címen kezelnek.

Az érvényesség, a csomag alapértelmezései, az egyetlen aktív tanúsítvány kikényszerítése és a portálos munkafolyamat a [Delegációs tanúsítványok](/hu/docs/license-chain-delegation) oldalon olvasható. Az offline megújítás, a forkészlelés és az auditok a [Megújítás és audit elszigetelt hálózatban](/hu/docs/license-chain-air-gapped) oldalon.

## Kapcsolódó oldalak

- [Delegációs tanúsítványok](/hu/docs/license-chain-delegation)
- [Megújítás és audit elszigetelt hálózatban](/hu/docs/license-chain-air-gapped)
- [Helyszíni telepítés](/hu/docs/on-premise)
- [Előfizetés és licencelés](/hu/docs/subscription-licensing)
- [Kiadási csatornák](/hu/docs/release-channels)
