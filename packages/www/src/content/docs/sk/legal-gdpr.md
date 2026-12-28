---
title: "Súlad s GDPR"
description: "Ako architektúra Rediacc s vlastným hostingom zodpovedá požiadavkám GDPR na ochranu údajov a súkromia."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: sk
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Všeobecné nariadenie o ochrane údajov (GDPR) upravuje, ako sa získavajú, spracúvajú a uchovávajú osobné údaje osôb v EÚ. Plné znenie: [Regulation (EU) 2016/679](https://gdpr-info.eu/).

Rediacc beží na vlastných serveroch, takže údaje repozitárov zostávajú na strojoch zákazníka a zákazník rozhoduje, čo obsahujú. Táto stránka priraďuje príslušné články k správaniu produktu. Právnu zodpovednosť nesie prevádzkovateľ.

## Priradenie článkov

| Článok | Požiadavka | Funkcia Rediacc |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), zásady | Minimalizácia, integrita, dôvernosť | Forky vznikajú na tom istom stroji bez prenosu cez sieť. Každý repozitár je v pokoji zašifrovaný vlastným kľúčom. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), vymazanie | Vymazanie osobných údajov na žiadosť | `rdc repo delete` zastaví aplikáciu a jej stroj odstráni disk po najmenej 7 dňoch, alebo hneď, keď človek pridá `--now`. Pozrite časť Vymazanie nižšie. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), ochrana už od návrhu | Ochrana súkromia v predvolenom nastavení | Šifrovanie je vždy zapnuté. Repozitáre sú navzájom izolované. Úložisko konfigurácií je zašifrované na strane klienta. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), sprostredkovateľ | Spracúvanie treťou stranou | Forky a klony zostávajú na strojoch zákazníka. Zálohy smerujú do cieľov, ktoré si zákazník vyberie; hosťované úložisko Rediacc beží v Cloudflare, americkej spoločnosti, a prijíma ich zašifrované. Pri tom, čo čítajú hosťovaná služba príkazov a AI chat, je sprostredkovateľom Rediacc. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), záznamy | Záznamy o spracovateľských činnostiach | Auditný záznam pokrýva overenie, tokeny API, operácie s úložiskom konfigurácií, licencovanie a operácie so strojmi, s exportom do JSON zo stránky aktivity v portáli. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), bezpečnosť | Primerané technické opatrenia | Šifrovanie v pokoji, izolácia jednotlivých repozitárov, prístup k strojom iba cez SSH, tokeny API s obmedzeným rozsahom a voliteľné dvojfaktorové overenie. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), oznámenie porušenia | Oznámenie do 72 hodín | Odpočet lehoty incidentu meria 72 hodín od okamihu, keď sa o ňom prevádzkovateľ dozvie, a správy po etapách priraďujú svoje polia k Art. 33(3). |

## Vymazanie

Žiadosť sa zvyčajne týka jednej osoby. Záznamy o tejto osobe vymažte priamo v aplikácii. Skôr vytvorené kópie ich stále obsahujú: forky, zálohy a disky uvedené nižšie.

`rdc repo delete` zastaví aplikáciu a jej stroj uchováva šifrovaný zväzok najmenej 7 dní, aby sa chyba dala vrátiť. Aplikáciu bez tohto čakania vymaže človek tak, že pri termináli spustí `rdc repo delete <repo>@<machine> --now`. Ten istý príkaz ukončí čakanie aplikácie, ktorá je už odstránená. Zväzok forku sa odstráni hneď.

Tieto veci po zväzku zostanú, ak ich neodstránite:

- **Cloudové zálohy** zaniknú určitý čas po odstránení, ak ho schválil človek. Po odstránení bez tohto schválenia, napríklad skriptom alebo AI, zostávajú, kým ich človek neodstráni príkazom `rdc backup purge`. Ak ich chce človek vymazať skôr, pridá `--now --purge-backups`: vymazávanie sa začne, keď uplynie [čakacia doba pred odstránením](/sk/docs/backup-restore-retention#delayed-destruction) nastavená pre účet, predvolene po 7 dňoch. Pri čakacej dobe 0 sa začne hneď.
- **Položky konfigurácie.** Položka konfigurácie odstránenej aplikácie alebo forku zostáva, spolu s kľúčom disku, ktorý otvára ich zálohy, kým ju natrvalo nevymažete, napríklad cez `rdc repo admin archive purge <name>`. Po `--now` príkaz ukáže, ako vymazať aj kľúč.
- **Staré disky po presune.** `rdc repo migrate` ponechá starý disk na starom stroji najmenej 7 dní, s `--keep-source` až dovtedy, kým ho človek neodstráni. `rdc repo deleted list` ukazuje každý uchovávaný disk s najskorším časom jeho odstránenia.
- **Kópie odložené bokom.** Kópia, ktorú push alebo pull [odložil bokom](/sk/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer), zostane, kým ju človek neodstráni.

Kópie na iných strojoch, zálohy v iných cieľoch a exporty musí odstrániť zákazník.

## Oznámenie porušenia

V platených balíkoch funkcia Incident Response po vyhlásení incidentu spustí odpočet lehôt 24 hodín a 72 hodín. Mesiac na záverečnú správu plynie od oznámenia. Záznamy sieťových tokov pre vybrané repozitáre sú v účtoch hosťovaných v Rediacc plánované a zatiaľ nie sú dostupné. Ukazujú objem a cieľ, nie obsah. Či sa porušenie musí oznámiť a čo treba podať, posudzuje prevádzkovateľ. Pozrite si stránku [Správy o incidentoch](/sk/docs/incident-reports).

## Neprodukčné kópie

Fork produkcie obsahuje produkčné údaje. Hook `up()` v Rediaccfile môže po vytvorení forku spustiť skripty na očistenie údajov, ktoré napríklad odstránia osobné údaje z databáz a tokeny z relácií, aby vývojové kópie mali štruktúru bez identít. Rediacc takéto skripty nespúšťa automaticky; patria zákazníkovi.

## Prevádzkovateľ a sprostredkovateľ

Pri údajoch repozitárov je zákazník prevádzkovateľom aj sprostredkovateľom. Pri tom, čo [hosťovaná služba príkazov](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat čítajú z repozitárov, je sprostredkovateľom Rediacc. Ak organizácia prijala text o Rediacc AI, na chat odpovedá Anthropic Ireland, Limited ako ďalší sprostredkovateľ spoločnosti Rediacc a odovzdáva ho ďalej Cloudflare, Inc. Rediacc prevádzkuje službu účtov, ktorá spracúva údaje účtov, napríklad e-maily členov, licenčné záznamy a auditné udalosti, a uchováva konfigurácie a hosťované zálohy zašifrované kľúčmi, ktoré má zákazník. Služba beží v Cloudflare, americkej spoločnosti, ak ju zákazník neprevádzkuje na vlastnom serveri. Voľba regiónu je trvalá: pozrite si stránku [Dátové regióny](/sk/docs/data-regions).

## Súvisiace

- [Čo súlad skutočne vyžaduje](/sk/docs/legal-overview)
- [Dátová suverenita](/sk/docs/legal-data-sovereignty)
- [Úložisko konfigurácií](/sk/docs/config-storage)
