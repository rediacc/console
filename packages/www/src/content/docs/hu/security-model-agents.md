---
title: "Biztonsági modell: ügynökök és irányelv"
description: "Mit érhet el egy ügynökengedély és egy távoli MCP URL, meddig érvényesek, és hogyan korlátozza őket a szervezeti és csapatirányelv."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: hu
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Biztonsági modell: ügynökök és irányelv

Egy AI-ügynök távoli MCP URL-en keresztül csatlakozik a Rediacc rendszeréhez. Ez az oldal leírja, mit érhet el ez az URL, és melyik irányelv korlátozza. A tágabb modell a [Biztonsági modell](/hu/docs/security-model) oldalon található.

## Ügynökök és távoli MCP

![A távoli MCP folyamata](/img/security-remote-mcp-flow.svg)

Az ügynökengedély a kulcs birtokosa egy távoli MCP URL mögött. Egy konfigurációt nyit meg, vagy csak azokat a gépeket és adattárakat, amelyeket az engedély megnevez. Az az engedély, amely gépeket nevez meg, adattárat viszont nem, az ezeken a gépeken lévő adattárakat éri el. A szervezeti kulcsot soha nem hordozza. Az ügynök legfeljebb azt olvassa, amit a hozzá tartozó személy. Az üzemeltetett parancsszolgáltatás a megnyitott részeket a hívások között is a munkamemóriájában tarthatja, amíg az engedély véget nem ér ([részletek](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Élettartam.** Az URL alapértelmezés szerint 7 napig, legfeljebb 30 napig él, utána lejár vagy visszavonják. A lejárt engedéllyel rendelkező klienst a rendszer újbóli hitelesítésre küldi.
- **Hatókör.** Egy engedély egyetlen régió (eu, us vagy asia) egyetlen konfigurációjára vonatkozik. A más régiónak bemutatott URL-t a rendszer a helyes régió megnevezésével elutasítja, és soha nem továbbítja. A helyszíni telepítések egyetlen régiót alkotnak.
- **Jóváhagyás.** Az ügynök csak ott cselekszik, ahol ezt az emberi hozzájárulás és az irányelv felső határa egyaránt engedi. Egyes lépések egy személy jóváhagyására várnak, más lépések pedig kérdés nélkül is futhatnak.
- **Korlátok.** Az ügynök nem szerkesztheti az irányelvet, nem olvashat titkos értékeket, és nem bővítheti a saját engedélyét.
- **Hatósugár.** Az URL önmagában semmit nem nyit meg. A kiszivárgott hitelesítő adattal a felhasználó nevében lehet eljárni az egyetlen konfiguráción, amíg az engedély le nem jár vagy vissza nem vonják. A fiókportálról vonhatja vissza.

Az eszközök kimenete eljut a felhasználó által csatlakoztatott modellszolgáltatóhoz, amelyet nem a Rediacc választ ki. Lásd [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety).

### Helyszíni telepítés

A helyszíni telepítéseknél nincs üzemeltetett összetevő az útvonalon. Az üzemeltetett szolgáltatás határát a gazdagéphez való hozzáférés váltja fel, az eszközhívások pedig az ügyfél saját parancsszolgáltatásán futnak.

## Irányelv

![Az irányelv felső határa](/img/security-policy-ceiling.svg)

Az ügynök csak ott cselekszik, ahol ezt az emberi hozzájárulás, valamint a szervezeti és a csapatirányelv metszete egyaránt engedi.

Az irányelv egy külön, lepecsételt rekord. A kiszolgáló nem tudja elolvasni, a visszajátszott vagy felcserélt rekord pedig nem megy át az integritás-ellenőrzésen.

- **Ki írja.** A szervezeti irányelvet csak a szervezet tulajdonosa vagy adminisztrátora írja. Egy csapat irányelvét a csapatadminisztrátor, a tulajdonos vagy az adminisztrátor írja.
- **Hogyan.** Az íráshoz 2FA, emelt jogosultságú munkamenet és jóváhagyás szükséges.
- **Ki olvassa.** Minden tag és minden őket kiszolgáló parancsszolgáltatás.
- **Zárak.** A szervezet által zárolt beállítást a csapatirányelv figyelmen kívül hagyja.
- **Nincs irányelv.** Az irányelvbejegyzés nélküli konfiguráció szerepkör szerinti alapértelmezést használ: a tulajdonosok és adminisztrátorok cselekedhetnek, a tagok nem. A parancsszolgáltatáson keresztül még a tulajdonos vagy az adminisztrátor is csak az adott egyetlen lépéshez adott passkey-jel módosíthat eredeti alkalmazást. A rendszer a webkonzolon kéri, az asszisztens kártyáján is, az `rdc --proxy` pedig kiírja a jóváhagyási oldal hivatkozását. Csatlakoztatott MI egyetlen eredetit sem módosít.

## Kapcsolódó oldalak

- [Biztonsági modell](/hu/docs/security-model)
- [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety)
- [Biztonsági modell: konzol, gépek és böngésző](/hu/docs/security-model-console)
