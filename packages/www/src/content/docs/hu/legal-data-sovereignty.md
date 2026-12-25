---
title: "Adatszuverenitás"
description: "Hogyan segíti a Rediacc saját üzemeltetésű architektúrája az adatok helyben tartására és az adatszuverenitásra vonatkozó követelmények teljesítését a világ joghatóságaiban."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: hu
sourceHash: "3326dac0ddf1fdf6"
---

Sok ország előírja, hogy a személyes adatokat az országhatáron belül kell tárolni és kezelni, vagy korlátozza a külföldre továbbítást. A Rediaccban az adattárak adatai az ügyfél által választott gépeken maradnak, így ha ezek a gépek az előírt joghatóságban vannak, az adatok is ott maradnak. A forkok ugyanazon a gépen készülnek, a biztonsági mentések pedig a Rediacc üzemeltetett tárába vagy az ügyfél által beállított célhelyekre kerülnek.

Ez az oldal az érintett jogszabályokat sorolja fel. Hogy egy adott telepítés megfelel-e egy jogszabálynak, az attól függ, hol vannak a gépek és a mentési célhelyek, erről pedig az ügyfél dönt.

## Mit változtat a saját üzemeltetés

| Jellemző | Üzemeltetett SaaS | Saját üzemeltetésű Rediacc |
|----------|-------------|---------------------|
| Az adattáradatok helye | A szolgáltató adatközpontjai | Az ügyfél gépei |
| Az adattáradatok határon átnyúló továbbítása | A szolgáltatótól függ | A futó adatoknál nincs, kivéve azt, amit [az üzemeltetett parancsszolgáltatás](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) és az AI-csevegés beolvas. A Rediacc AI esetében a csevegések az Anthropichoz kerülnek, amely azokat az Egyesült Államokban, Európában, Ázsiában és Ausztráliában dolgozhatja fel, az adatokat pedig az Egyesült Államokban tárolja. A mentések a fiók régiójába vagy az ügyfél által választott célhelyre kerülnek |
| A titkosítás hitelesítő adatai | Gyakran a szolgáltató kezeli | Az ügyfél konfigurációja őrzi |
| Tesztmásolatok | Kikerülhetnek az ügyfél ellenőrzése alól | Fork ugyanazon a gépen |

## Ami nem helyben van

A Rediacc fiókszolgáltatását (portál, licencelés, auditnapló, választható konfigurációtár) a Rediacc üzemelteti a regisztrációkor választott régióban. Ez fiókadatokat, titkosított konfigurációs adatblokkokat és a Rediacc által üzemeltetett mentési tárhely használata esetén titkosított biztonsági mentéseket tárol. Az ezekben lévő adattáradatokat nem tudja elolvasni. [Az üzemeltetett parancsszolgáltatás](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) és az AI-csevegés más: ezek működés közben olvasható formában dolgozzák fel a parancsokat, azok kimenetét és amit beolvasnak. Hogy melyik adattípus hol található, és melyik elhelyezés garantált, melyik csak lehetőség szerinti (best effort), azt az [Adatrégiók](/hu/docs/data-regions) oldal írja le.

A szolgáltatás a Cloudflare nevű amerikai cégnél fut, hacsak az ügyfél nem a saját kiszolgálóján futtatja. Az EU-régióban a konfigurációk, az üzemeltetett mentések és az auditfájlok az EU-ban tárolódnak. A konfigurációk és a mentések az ügyfélnél lévő kulcsokkal vannak titkosítva; a fiókadatok a Cloudflare-nél olvashatók. A fiókszolgáltatás minden fiókkal járó csomagban a saját kiszolgálón is futtatható: lásd [Helyszíni telepítés](/hu/docs/on-premise). Az ilyen kiszolgálónak a Rediacc által aláírt tanúsítványra van szüksége. Ha a tanúsítvány lejárt, a gépek nem fogadnak el új vagy megújított licencet ettől a kiszolgálótól. Az adattárak másolása és költöztetése is megvárja a tanúsítvány megújítását. A futó alkalmazások tovább működnek.

## Joghatóságok

Minden tétel megnevezi a jogszabályt és azt a szabálytípust, amelyre a saját üzemeltetés választ ad. Mielőtt támaszkodna rá, ellenőrizze a hatályos szöveget.

| Joghatóság | Jogszabály | Vonatkozó szabály |
|--------------|-----|---------------|
| Európai Unió | [GDPR](https://gdpr-info.eu/) | Az EU/EGT-n kívülre továbbításhoz továbbítási mechanizmus kell. Lásd [GDPR-megfelelőség](/hu/docs/legal-gdpr). |
| Kína | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | A határon átnyúló továbbítás biztonsági értékelést tehet szükségessé. |
| Brazília | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Biztonsági intézkedések és korlátozott nemzetközi adattovábbítás. |
| India | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | A kormány korlátozhatja a továbbítást az általa megnevezett országokba. |
| Törökország | [KVKK](https://kvkk.gov.tr/en/) | A nemzetközi adattovábbítás korlátozott. |
| Dél-Korea | [PIPA](https://www.pipc.go.kr/eng/index.do) | A személyes adatok titkosítása tárolás és továbbítás közben. |
| Japán | [APPI](https://www.ppc.go.jp/en/legal/) | A továbbításhoz megfelelő védelem szükséges a címzettnél. |
| Ausztrália | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | Az APP 8 a külföldi adatközlésre, az APP 11 a biztonságra vonatkozik. |
| Egyesült Arab Emírségek | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Biztonsági intézkedések és korlátozott adattovábbítás. |
| Szaúd-Arábia | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Továbbítási korlátozások és helyben tárolási elvárások. |
| Szingapúr | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Ésszerű biztonság és továbbítási korlátok. |
| Oroszország | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Az orosz állampolgárok személyes adatait Oroszországban lévő kiszolgálókon kell tárolni. |

Azoknál a jogszabályoknál, amelyek titkosítást vagy biztonsági intézkedéseket írnak elő, a Rediacc az adattárankénti nyugalmi titkosítást és az adattárankénti elszigetelést adja technikai intézkedésként.

## Az adatok a joghatóságon belül tartása

1. Futtassa a gépeket az előírt országban vagy régióban.
2. A mentési célhelyeket ugyanabban a joghatóságban lévő tárhelyre irányítsa. Lásd [Mentési célhelyek](/hu/docs/backup-destinations).
3. A jogi követelménynek megfelelő fiókrégiót válassza. A választás végleges.

## Kapcsolódó oldalak

- [Mit követel meg valójában a megfelelőség](/hu/docs/legal-overview)
- [Adatrégiók](/hu/docs/data-regions)
- [GDPR-megfelelőség](/hu/docs/legal-gdpr)
