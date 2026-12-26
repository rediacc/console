---
title: "Adatrégiók"
description: "Hol tárolódnak a fiók adatai, mi garantált régiónként, és hogyan működik az adatok regionális elhelyezése."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: hu
sourceHash: "5f34880b7a0065fa"
---

# Adatrégiók

A fiók egy adatrégióban jön létre, és az adatai az adott régió tárhelyén maradnak. A választás végleges: a fiók nem költöztethető másik régióba, és nincs átköltöztetési lehetőség. A régiót az alapján érdemes megválasztani, hogy jogilag hol kell lennie az adatoknak, nem pedig az alapján, hogy ma hol vannak a kiszolgálók.

## Régiók

| Régió | Domain | Hely |
|---|---|---|
| Európa (EU) | `eu.rediacc.cloud` | Európai Unió |
| Egyesült Államok (US) | `us.rediacc.cloud` | Észak-Amerika keleti része |
| Ázsia és a csendes-óceáni térség | `asia.rediacc.cloud` | Ázsia és a csendes-óceáni térség |

A hely egy Cloudflare-régió, nem egy adatközpont városa, és a Cloudflare, amely egyesült államokbeli vállalat, nem ígér konkrét várost.

A termék a `rediacc.cloud` domaineken fut. A dokumentáció és a marketingoldal a `www.rediacc.com` címen érhető el. Az ottani régióválasztó regisztrációkor a látogató tartózkodási helye alapján javasol régiót, bejelentkezéskor pedig egy rövid, megszakítható visszaszámlálás után a fiók régiójába irányít. A saját telepítést használó vállalatok a választó „Enterprise ügyfél?” lehetőségét használják. A régió megkereséséhez csak az e-mail-cím domainje jut el a kiszolgálóhoz, a cím pedig csak előre kitölti a bejelentkezési oldalt.

## Ami a régióban marad

- **Fiókadatok:** e-mail-cím, név, szervezet, csapattagságok, gépnevek és az auditnapló. Ezek a Cloudflare-nél olvashatók.
- **Számlázási és előfizetési nyilvántartások:** csomag, aktiválások és licenckiadások.
- **Titkosított konfigurációs blobok:** a kliensen titkosítva, a kiszolgáló számára olvashatatlanok.
- **Üzemeltetett biztonsági mentések:** feltöltés előtt az ügyfélnél lévő kulcsokkal titkosítva.
- **Tranzakciós e-mailek:** jelszó-visszaállítás, bejelentkező linkek és értesítések, regionális végpontról küldve. Az ázsiai és csendes-óceáni régió az EU-végpontot használja.

## Ami globális

- **CLI kiadási állományok:** nyilvános binárisok globális CDN-en.
- **Marketingoldal és dokumentáció:** világszerte peremhelyszínekről kiszolgálva.

## Infrastruktúra régiónként

| Összetevő | EU | US | Ázsia és a csendes-óceáni térség |
|---|---|---|---|
| Adatbázis | Kelet-európai helyjavaslat | Kelet-észak-amerikai helyjavaslat | Ázsiai és csendes-óceáni helyjavaslat |
| Konfigurációs, mentési és auditnapló-tárhely | EU joghatóság (garantált) | Nincs joghatóság (legjobb szándék szerint) | Nincs joghatóság (legjobb szándék szerint) |
| E-mail | Frankfurt | Virginia | Frankfurt |

Az EU régióban a konfigurációk, a biztonsági mentések és az auditnapló tárhelye garantált joghatóság alá tartozik, amelyet a Cloudflare szigorú korlátozásként érvényesít. Az adatbázis elhelyezése, valamint az egyesült államokbeli és az ázsiai és csendes-óceáni tárhely helyjavaslatokat használ, amelyek csak a legjobb szándék szerint teljesülnek. A Cloudflare nem garantálja, hogy a javasolt régióban futnak.

A Cloudflare továbbra is az Egyesült Államok jogának hatálya alá tartozó amerikai vállalat. A fiókszolgáltatás minden fiókkal járó csomagnál saját kiszolgálón is futtatható, lásd: [Helyszíni telepítés](/hu/docs/on-premise).

Minden régiónak saját adatbázisa és tárhelye van, és nincsenek régiókon átívelő lekérdezések. Három adatfolyam lépi át a régióhatárokat. Az ázsiai és csendes-óceáni régió e-mailjei az EU-végpontról indulnak. A telemetria minden régióból egyetlen EU-beli végpontra érkezik. Ha egy szervezet elfogadta a Rediacc AI-ról szóló szöveget, a csevegései a Cloudflare világméretű hálózatán keresztül jutnak el az Anthropichoz. Az Anthropic ezeket az Egyesült Államokban, Európában, Ázsiában és Ausztráliában dolgozhatja fel, az adatokat pedig az Egyesült Államokban tárolja. A részleteket az [Adatfeldolgozási megállapodás](/hu/data-processing-agreement) tartalmazza.

## A konfiguráció titkosítása

A konfigurációs blobokat a kliens feltöltés előtt titkosítja, így a kiszolgáló csak rejtjelezett adatot tárol. Egyetlen szervezeti kulcs titkosít minden konfigurációt, és minden tag passkey-vel vagy helyreállítási kóddal nyitja meg. Ez a kulcs soha nincs meg a kiszolgálón. Lásd: [Konfigurációtár](/hu/docs/config-storage).

## Megfelelőségi felülvizsgálathoz

- Egy felhasználói fiók pontosan egy régióban létezik.
- Minden régiónak saját adatbázisa és tárhely-bucketje van.
- A Rediacc a szervezeti kulcsot csak lepecsételt formában tárolja, és nem tudja megnyitni. Az üzemeltetett parancsszolgáltatás megkapja a konfiguráció azon részeinek kulcsait, amelyeket megnyit ([mely részeket, és mennyi időre](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Kapcsolódó oldalak

- [GDPR-megfelelőség](/hu/docs/legal-gdpr)
- [Adatszuverenitás](/hu/docs/legal-data-sovereignty)
- [Konfigurációtár](/hu/docs/config-storage)
- [Fiókkezelés](/hu/docs/account-management)
