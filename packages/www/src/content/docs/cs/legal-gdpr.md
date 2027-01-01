---
title: "Soulad s GDPR"
description: "Jak self-hosted architektura Rediacc odpovídá požadavkům GDPR na ochranu údajů a soukromí."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: cs
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Obecné nařízení o ochraně osobních údajů (GDPR) upravuje, jak se shromažďují, zpracovávají a uchovávají osobní údaje fyzických osob v EU. Úplné znění: [Nařízení (EU) 2016/679](https://gdpr-info.eu/).

Rediacc je self-hosted, takže data repozitářů zůstávají na strojích zákazníka a zákazník rozhoduje, co obsahují. Tato stránka přiřazuje příslušné články k chování produktu. Právní odpovědnost zůstává na správci.

## Přehled článků

| Článek | Požadavek | Co nabízí Rediacc |
|---------|-------------|--------------------|
| [Čl. 5](https://gdpr-info.eu/art-5-gdpr/), zásady | Minimalizace, integrita, důvěrnost | Forky vznikají na stejném stroji bez přenosu po síti. Každý repozitář je v klidu šifrovaný vlastním klíčem. |
| [Čl. 17](https://gdpr-info.eu/art-17-gdpr/), výmaz | Odstranění osobních údajů na žádost | `rdc repo delete` zastaví aplikaci a její stroj odstraní disk po nejméně 7 dnech, nebo ihned, když člověk přidá `--now`. Viz Výmaz níže. |
| [Čl. 25](https://gdpr-info.eu/art-25-gdpr/), záměrná ochrana | Ochrana soukromí ve výchozím nastavení | Šifrování je vždy zapnuté. Repozitáře jsou od sebe izolované. Úložiště konfigurací se šifruje na straně klienta. |
| [Čl. 28](https://gdpr-info.eu/art-28-gdpr/), zpracovatel | Zpracování třetí stranou | Forky a klony zůstávají na strojích zákazníka. Zálohy míří do cílů, které si zákazník vybere; hostované úložiště Rediacc běží u americké společnosti Cloudflare a přijímá je zašifrované. U toho, co čtou hostovaná příkazová služba a AI chat, je zpracovatelem Rediacc. |
| [Čl. 30](https://gdpr-info.eu/art-30-gdpr/), záznamy | Záznamy o zpracování | Auditní log zahrnuje ověřování, API tokeny, operace úložiště konfigurací, licencování a operace na strojích, s exportem do JSON ze stránky aktivit v portálu. |
| [Čl. 32](https://gdpr-info.eu/art-32-gdpr/), zabezpečení | Vhodná technická opatření | Šifrování v klidu, izolace jednotlivých repozitářů, přístup ke strojům jen přes SSH, API tokeny s omezeným rozsahem a volitelné dvoufaktorové ověřování. |
| [Čl. 33](https://gdpr-info.eu/art-33-gdpr/), ohlášení porušení | Ohlášení do 72 hodin | Lhůty incidentu počítají 72 hodin od zjištění a postupně podávané zprávy přiřazují svá pole k čl. 33 odst. 3. |

## Výmaz

Žádost se obvykle týká jedné osoby. Záznamy o této osobě odstraňte přímo v aplikaci. Dříve vytvořené kopie je stále obsahují: forky, zálohy a disky uvedené níže.

`rdc repo delete` zastaví aplikaci a její stroj uchovává šifrovaný svazek nejméně 7 dní, aby bylo možné chybu vrátit. Aplikaci bez tohoto čekání vymaže člověk tak, že u terminálu spustí `rdc repo delete <repo>@<machine> --now`. Stejný příkaz ukončí čekání aplikace, která už je odstraněná. Svazek forku se odstraní ihned.

Tyto věci svazek přežijí, pokud se o ně nepostaráte:

- **Cloudové zálohy** vyprší určitou dobu po odstranění, pokud to schválil člověk. Po odstranění bez tohoto schválení, například skriptem nebo AI, zůstávají, dokud je člověk neodstraní pomocí `rdc backup purge`. Chce-li je člověk odstranit dříve, přidá `--now --purge-backups`: odstraňování začne, až uplyne [čekací doba před odstraněním](/cs/docs/backup-restore-retention#delayed-destruction) nastavená u účtu, ve výchozím nastavení po 7 dnech. Při čekací době 0 začne hned.
- **Položky konfigurace.** Položka konfigurace odstraněné aplikace nebo forku zůstává, spolu s klíčem disku, který otevírá jejich zálohy, dokud ji nepročistíte, například pomocí `rdc repo admin archive purge <name>`. Po `--now` příkaz ukáže, jak vymazat i klíč.
- **Staré disky po přesunu.** `rdc repo migrate` ponechá starý disk na starém stroji nejméně 7 dní, s `--keep-source` až do doby, než ho člověk odstraní. `rdc repo deleted list` ukazuje každý uchovávaný disk s nejdřívějším časem jeho odstranění.
- **Kopie odložené stranou.** Kopie, kterou push nebo pull [odložil stranou](/cs/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer), zůstane, dokud ji člověk neodstraní.

Kopie na jiných strojích, zálohy v jiných cílech a exporty musí zákazník odstranit sám.

## Ohlášení porušení

V placených tarifech spouští Reakce na incident při vyhlášení incidentu lhůty 24 hodin a 72 hodin. Měsíc na závěrečnou zprávu běží od oznámení incidentu. Údaje o síťových tocích u vybraných repozitářů jsou plánované a na účtech, které hostuje Rediacc, zatím nejsou dostupné. Ukazují objem a cíl, ne obsah. Zda se porušení ohlašuje a co se podává, rozhoduje správce. Viz [Zprávy o incidentu](/cs/docs/incident-reports).

## Neprodukční kopie

Fork produkce obsahuje produkční data. Hook `up()` v souboru Rediaccfile může po vytvoření forku spustit skripty pro očištění dat, například odstranit osobní údaje z databází a tokeny z relací, takže vývojové kopie obsahují strukturu bez identit. Rediacc takové skripty sám nespouští; jsou to vlastní skripty zákazníka.

## Správce a zpracovatel

U dat repozitářů je zákazník správcem i zpracovatelem. U toho, co z repozitářů čtou [hostovaná příkazová služba](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat, je zpracovatelem Rediacc. Pokud organizace přijala text o Rediacc AI, odpovídá na chat Anthropic Ireland, Limited jako další zpracovatel společnosti Rediacc a Cloudflare, Inc. ho předává dál. Rediacc provozuje službu účtů, která zpracovává údaje o účtech, například e-maily členů, licenční záznamy a auditní události, a uchovává konfigurace a hostované zálohy zašifrované klíči, které drží zákazník. Služba běží u americké společnosti Cloudflare, pokud ji zákazník neprovozuje na vlastním serveru. Volba regionu je trvalá: viz [Datové regiony](/cs/docs/data-regions).

## Související

- [Přehled souladu s předpisy](/cs/docs/legal-overview)
- [Datová suverenita](/cs/docs/legal-data-sovereignty)
- [Úložiště konfigurací](/cs/docs/config-storage)
