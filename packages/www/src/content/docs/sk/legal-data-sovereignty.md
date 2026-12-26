---
title: "Dátová suverenita"
description: "Ako architektúra Rediacc na vlastných serveroch podporuje požiadavky na rezidenciu a suverenitu údajov v rôznych jurisdikciách."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: sk
sourceHash: "3326dac0ddf1fdf6"
---

Mnohé krajiny vyžadujú, aby sa osobné údaje ukladali a spracúvali na území štátu, alebo obmedzujú prenosy do zahraničia. Údaje repozitárov v Rediacc zostávajú na strojoch, ktoré si vyberie zákazník, takže ak tieto stroje umiestni v požadovanej jurisdikcii, údaje zostanú tam. Forky vznikajú na tom istom stroji a zálohy smerujú do hosťovaného úložiska Rediacc alebo do cieľov, ktoré nastaví zákazník.

Táto stránka uvádza príslušné zákony. Či konkrétne nasadenie zákon spĺňa, závisí od toho, kde sú stroje a ciele záloh, a o tom rozhoduje zákazník.

## Čo mení vlastný hosting

| Vlastnosť | Hosťovaný SaaS | Rediacc na vlastných serveroch |
|----------|-------------|---------------------|
| Umiestnenie údajov repozitárov | Dátové centrá poskytovateľa | Stroje zákazníka |
| Cezhraničný prenos údajov repozitárov | Závisí od poskytovateľa | Pri prevádzkových údajoch žiadny, s výnimkou toho, čo čítajú [hosťovaná služba príkazov](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat. Pri Rediacc AI idú chaty do spoločnosti Anthropic, ktorá ich môže spracúvať v Spojených štátoch, Európe, Ázii a Austrálii a údaje ukladá v Spojených štátoch. Zálohy smerujú do regiónu účtu alebo do cieľa, ktorý si vyberie zákazník |
| Prihlasovacie údaje na šifrovanie | Často ich spravuje poskytovateľ | Uložené v konfigurácii zákazníka |
| Stagingové kópie | Môžu sa dostať mimo kontroly zákazníka | Fork na tom istom stroji |

## Čo nie je lokálne

Službu účtu Rediacc (portál, licencovanie, auditný záznam, voliteľné úložisko konfigurácií) hosťuje Rediacc v regióne vybranom pri registrácii. Uchováva údaje účtu, šifrované bloby konfigurácie a, ak sa používa úložisko záloh hosťované v Rediacc, šifrované zálohy. Údaje repozitárov v nich prečítať nedokáže. [Hosťovaná služba príkazov](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat sú iné: počas práce spracúvajú príkazy, ich výstup a to, čo čítajú, v čitateľnej podobe. Kde sa nachádza jednotlivý typ údajov a ktoré umiestnenia sú zaručené a ktoré iba v rámci možností, opisujú [Dátové regióny](/sk/docs/data-regions).

Služba beží v Cloudflare, spoločnosti z USA, pokiaľ ju zákazník neprevádzkuje na vlastnom serveri. V regióne EÚ sa konfigurácie, hosťované zálohy a auditné súbory ukladajú v EÚ. Konfigurácie a zálohy sú zašifrované kľúčmi, ktoré má zákazník, údaje účtu sú v Cloudflare čitateľné. Každý balík s účtom môže namiesto toho prevádzkovať službu účtu na vlastnom serveri: pozrite si [Inštaláciu on-premise](/sk/docs/on-premise). Takýto server potrebuje certifikát, ktorý podpisuje Rediacc. Po skončení platnosti certifikátu stroje od tohto servera neprijímajú nové ani predĺžené licencie. Aj kopírovanie a presúvanie repozitárov čaká, kým sa certifikát nepredĺži. Bežiace aplikácie pokračujú.

## Jurisdikcie

Každá položka uvádza zákon a druh pravidla, na ktoré vlastný hosting odpovedá. Skôr ako sa na ne spoľahnete, overte aktuálne znenie.

| Jurisdikcia | Zákon | Príslušné pravidlo |
|--------------|-----|---------------|
| Európska únia | [GDPR](https://gdpr-info.eu/) | Prenosy mimo EÚ/EHP potrebujú mechanizmus prenosu. Pozrite si [Súlad s GDPR](/sk/docs/legal-gdpr). |
| Čína | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Cezhraničné prenosy môžu vyžadovať bezpečnostné posúdenie. |
| Brazília | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Bezpečnostné opatrenia a obmedzené medzinárodné prenosy. |
| India | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Vláda môže obmedziť prenosy do krajín, ktoré určí. |
| Turecko | [KVKK](https://kvkk.gov.tr/en/) | Medzinárodné prenosy sú obmedzené. |
| Južná Kórea | [PIPA](https://www.pipc.go.kr/eng/index.do) | Šifrovanie osobných údajov pri ukladaní a prenose. |
| Japonsko | [APPI](https://www.ppc.go.jp/en/legal/) | Prenosy potrebujú primeranú ochranu u príjemcu. |
| Austrália | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 o poskytovaní do zahraničia a APP 11 o bezpečnosti. |
| Spojené arabské emiráty | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Bezpečnostné opatrenia a obmedzené prenosy. |
| Saudská Arábia | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Obmedzenia prenosu a očakávania lokalizácie. |
| Singapur | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Primeraná bezpečnosť a limity prenosu. |
| Rusko | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Osobné údaje ruských občanov uložené na serveroch v Rusku. |

Pri zákonoch, ktoré vyžadujú šifrovanie alebo bezpečnostné opatrenia, poskytuje Rediacc ako technické opatrenia šifrovanie v pokoji a izoláciu, oboje samostatne pre každý repozitár.

## Ako udržať údaje v jurisdikcii

1. Prevádzkujte stroje v požadovanej krajine alebo regióne.
2. Ciele záloh nasmerujte na úložisko v tej istej jurisdikcii. Pozrite si [Ciele zálohovania](/sk/docs/backup-destinations).
3. Vyberte región účtu, ktorý zodpovedá právnej požiadavke. Voľba je trvalá.

## Súvisiace

- [Čo súlad skutočne vyžaduje](/sk/docs/legal-overview)
- [Dátové regióny](/sk/docs/data-regions)
- [Súlad s GDPR](/sk/docs/legal-gdpr)
