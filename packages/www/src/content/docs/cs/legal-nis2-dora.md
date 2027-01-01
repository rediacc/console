---
title: "NIS2 a DORA"
description: "Jak Rediacc řeší požadavky směrnice EU o kybernetické bezpečnosti NIS2 a požadavky DORA na digitální provozní odolnost."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: cs
sourceHash: "8703b08bc5497725"
---

NIS2 a DORA stanovují požadavky na kybernetickou bezpečnost a provozní odolnost pro kritická odvětví a finanční sektor EU. Rediacc dodává technická opatření a důkazy k incidentům. Zařazení mezi základní subjekty, posouzení rizik a podání zůstávají na organizaci.

## NIS2

[Směrnice (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) se vztahuje na „základní“ a „důležité“ subjekty.

| Požadavek | Co nabízí Rediacc |
|-------------|--------------------|
| Řízení rizik (čl. 21) | Šifrování uložených dat a izolace pro každý repozitář zvlášť, přístup ke strojům jen přes SSH, auditní log. |
| Řešení incidentů (čl. 21 odst. 2 písm. b)) | Záznamy síťových toků každého repozitáře a časová osa vyšetřování, která z nich vychází, jsou plánované pro placené tarify a na účtech, které hostuje Rediacc, zatím nejsou dostupné. Záznamy toků ukazují objem a cíl, ne obsah. |
| Kontinuita provozu (čl. 21 odst. 2 písm. c)) | `rdc repo push` a `rdc repo pull` do šifrovaných cílů záloh a forky pro návrat zpět. |
| Dodavatelský řetězec (čl. 21 odst. 2 písm. d)) | Data repozitářů zůstávají na strojích zákazníka, s výjimkou hostovaných záloh a toho, co čtou [hostovaná příkazová služba](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat. Hostované zálohy jsou uloženy šifrované u Cloudflare, americké společnosti. Služba účtů Rediacc zůstává dodavatelem, pokud ji zákazník neprovozuje sám. S Rediacc AI je dalším dodavatelem v řetězci Anthropic. |
| Bezpečnost sítě (čl. 21 odst. 2 písm. e)) | Každý repozitář má vlastního démona Dockeru a vlastní síť. |
| Šifrování (čl. 21 odst. 2 písm. h)) | Uložená data každého repozitáře jsou šifrována jeho vlastním klíčem. Úložiště konfigurací je šifrováno na straně klienta. |
| Řízení přístupu (čl. 21 odst. 2 písm. i)) | Klíče SSH, API tokeny s omezeným rozsahem a vazbou na IP adresu, volitelné dvoufaktorové ověřování. |
| Hlášení incidentů (čl. 23) | Vyhlášení incidentu spustí lhůty 24 hodin a 72 hodin. Měsíc na závěrečnou zprávu běží od oznámení incidentu. |

### Hlášení incidentů

Vyhlášení incidentu zaznamená okamžik, kdy se o něm organizace dozvěděla, a spustí od něj tři lhůty: 24 hodin pro včasné varování, 72 hodin pro oznámení a jeden kalendářní měsíc po oznámení pro závěrečnou zprávu. Podepsaná zpráva pro každou fázi ve formátech PDF, JSON a STIX 2.1, s mapováním polí na směrnici, je plánovaná a na účtech, které hostuje Rediacc, zatím není dostupná.

Zda je incident významný a co se odešle týmu CSIRT nebo příslušnému orgánu, posuzuje nadále zákazník a hlášení podává také on. Viz [Reakce na incident](/cs/docs/incident-response) a [Zprávy o incidentu](/cs/docs/incident-reports).

## DORA

[Nařízení (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) se vztahuje na banky, pojišťovny, investiční podniky a poskytovatele služeb souvisejících s kryptoaktivy.

| Požadavek | Co nabízí Rediacc |
|-------------|--------------------|
| Řízení rizik v oblasti IKT (čl. 6) | Šifrování, izolace, auditní log a zálohy jako vrstva technických opatření. |
| Ochrana (čl. 9) | Šifrování uložených dat a izolace pro každý repozitář zvlášť, přístup jen přes SSH. |
| Detekce (čl. 10) | Detektory anomálií pro neobvyklý provoz jsou plánované a na účtech, které hostuje Rediacc, zatím nejsou dostupné. Auditní log umožňuje kontrolu podle uživatelů a týmů. |
| Reakce a obnova (čl. 11) | Forky pro návrat zpět a zkoušku obnovy, navíc zálohy do více cílů. |
| Riziko spojené s třetími stranami v IKT (čl. 28-30) | Data repozitářů zůstávají na infrastruktuře instituce, s výjimkou hostovaných záloh a toho, co čtou hostovaná příkazová služba a AI chat. Hostované zálohy jsou uloženy šifrované u Cloudflare, americké společnosti. Používání služby účtů Rediacc může být přesto potřeba zaregistrovat jako službu IKT. |
| Testování odolnosti (čl. 24-27) | Testujte na forku místo na produkci. |

### Testování na forku

1. Vytvořte fork produkčního repozitáře pomocí `rdc repo fork`.
2. Spusťte testy na forku.
3. Odstraňte fork pomocí `rdc repo delete name:tag`.

Fork je kopie na stejném stroji, která obsahuje produkční data, takže se na ni vztahuje řízení přístupu a případná anonymizace stejně jako na produkci.

## Související

- [Přehled souladu s předpisy](/cs/docs/legal-overview)
- [Cíle záloh](/cs/docs/backup-destinations)
- [Reakce na bezpečnostní incident](/cs/docs/security-incident-response)
