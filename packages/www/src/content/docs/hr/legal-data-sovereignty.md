---
title: "Suverenitet podataka"
description: "Kako arhitektura sustava Rediacc na vlastitim poslužiteljima podržava zahtjeve o smještaju i suverenitetu podataka u različitim jurisdikcijama."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: hr
sourceHash: "3326dac0ddf1fdf6"
---

Mnoge države zahtijevaju da se osobni podaci pohranjuju i obrađuju unutar njihovih granica ili ograničavaju prijenos u inozemstvo. Podaci repozitorija u sustavu Rediacc ostaju na strojevima koje kupac odabere, pa se smještanjem tih strojeva u traženu jurisdikciju podaci zadržavaju ondje. Forkovi nastaju na istom stroju, a sigurnosne kopije idu u hostirano spremište tvrtke Rediacc ili na odredišta koja kupac konfigurira.

Ova stranica navodi propise o kojima je riječ. Zadovoljava li određena instalacija neki propis, ovisi o tome gdje se nalaze strojevi i odredišta sigurnosnih kopija, a o tome odlučuje kupac.

## Što mijenja vlastiti hosting

| Svojstvo | Hostirani SaaS | Rediacc na vlastitim poslužiteljima |
|----------|-------------|---------------------|
| Lokacija podataka repozitorija | Podatkovni centri pružatelja | Strojevi kupca |
| Prekogranični prijenos podataka repozitorija | Ovisi o pružatelju | Nema ga za podatke u radu, osim onoga što [hostirana usluga naredbi](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i AI razgovor čitaju. Uz Rediacc AI razgovori idu društvu Anthropic, koje ih može obrađivati u Sjedinjenim Američkim Državama, Europi, Aziji i Australiji, a podatke pohranjuje u Sjedinjenim Američkim Državama. Sigurnosne kopije idu u regiju korisničkog računa ili na odredište koje kupac odabere |
| Vjerodajnice za šifriranje | Često njima upravlja pružatelj | Čuvaju se u konfiguraciji kupca |
| Testne kopije | Mogu izaći izvan kontrole kupca | Fork na istom stroju |

## Što nije lokalno

Uslugu korisničkih računa (portal, licenciranje, revizijski dnevnik, neobavezno spremište konfiguracija) hostira Rediacc u regiji odabranoj pri registraciji. Ona čuva podatke korisničkog računa, šifrirane konfiguracije i, ako se koristi pohrana sigurnosnih kopija koju hostira Rediacc, šifrirane sigurnosne kopije. Podatke repozitorija u njima ne može čitati. [Hostirana usluga naredbi](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i AI razgovor drukčiji su: tijekom rada obrađuju u čitljivom obliku naredbe, njihov ispis i ono što čitaju. Gdje se nalazi koja vrsta podataka i koji su smještaji zajamčeni, a koji samo po mogućnosti, pogledajte na stranici [Regije podataka](/hr/docs/data-regions).

Usluga radi na Cloudflareu, američkoj tvrtki, osim ako je kupac pokreće na vlastitom poslužitelju. U regiji EU konfiguracije, hostirane sigurnosne kopije i revizijske datoteke pohranjuju se u EU-u. Konfiguracije i sigurnosne kopije šifrirane su ključevima koje drži kupac; podaci korisničkog računa čitljivi su na Cloudflareu. Svaki paket s korisničkim računom može umjesto toga pokretati uslugu korisničkih računa na vlastitom poslužitelju: pogledajte [Instalacija na vlastitoj infrastrukturi](/hr/docs/on-premise). Takvom poslužitelju treba certifikat koji potpisuje Rediacc. Kad certifikat istekne, strojevi od tog poslužitelja ne prihvaćaju nove ni produljene licence. Kopiranje i premještanje repozitorija također čekaju dok se certifikat ne produlji. Pokrenute aplikacije nastavljaju raditi.

## Jurisdikcije

Svaki redak navodi propis i vrstu pravila na koje odgovara vlastiti hosting. Prije nego što se na njega oslonite, provjerite važeći tekst.

| Jurisdikcija | Propis | Mjerodavno pravilo |
|--------------|-----|---------------|
| Europska unija | [GDPR](https://gdpr-info.eu/) | Za prijenose izvan EU-a/EGP-a potreban je mehanizam prijenosa. Pogledajte [Usklađenost s GDPR-om](/hr/docs/legal-gdpr). |
| Kina | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Prekogranični prijenosi mogu zahtijevati sigurnosnu procjenu. |
| Brazil | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Sigurnosne mjere i ograničeni međunarodni prijenosi. |
| Indija | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Vlada može ograničiti prijenose u države koje imenuje. |
| Turska | [KVKK](https://kvkk.gov.tr/en/) | Međunarodni su prijenosi ograničeni. |
| Južna Koreja | [PIPA](https://www.pipc.go.kr/eng/index.do) | Šifriranje osobnih podataka pri pohrani i prijenosu. |
| Japan | [APPI](https://www.ppc.go.jp/en/legal/) | Za prijenos je potrebna primjerena zaštita kod primatelja. |
| Australija | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 o otkrivanju podataka primateljima u inozemstvu i APP 11 o sigurnosti. |
| Ujedinjeni Arapski Emirati | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Sigurnosne mjere i ograničeni prijenosi. |
| Saudijska Arabija | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Ograničenja prijenosa i očekivanje da se podaci drže u zemlji. |
| Singapur | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Razumna sigurnost i ograničenja prijenosa. |
| Rusija | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Osobni podaci ruskih državljana pohranjuju se na poslužiteljima u Rusiji. |

Za propise koji zahtijevaju šifriranje ili sigurnosne mjere, tehničke mjere koje Rediacc pruža su šifriranje svakog repozitorija u mirovanju i izolacija svakog repozitorija.

## Zadržavanje podataka unutar jurisdikcije

1. Strojeve držite u traženoj državi ili regiji.
2. Odredišta sigurnosnih kopija usmjerite na pohranu u istoj jurisdikciji. Pogledajte [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations).
3. Odaberite regiju korisničkog računa koja odgovara pravnom zahtjevu. Izbor je trajan.

## Povezano

- [Pregled usklađenosti](/hr/docs/legal-overview)
- [Regije podataka](/hr/docs/data-regions)
- [Usklađenost s GDPR-om](/hr/docs/legal-gdpr)
