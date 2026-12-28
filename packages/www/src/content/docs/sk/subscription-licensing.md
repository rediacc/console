---
title: "Predplatné a licencovanie"
description: "Ako spolu súvisia balíky, stroje a licencie repozitárov a ako z CLI skontrolovať a aktualizovať licencie."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: sk
sourceHash: "bbce4734116655b2"
---

# Predplatné a licencovanie

Licencovanie určuje, koľko strojov predplatné pokrýva a či možno repozitár vytvoriť, zväčšiť alebo zálohovať. Spolupracujú tri časti. Server účtov podpisuje licencie a sleduje využitie. `rdc` na pracovnej stanici si licencie vyžiada a cez SSH ich nainštaluje na stroje. Agent Rediacc na každom stroji overuje nainštalovanú licenciu lokálne, bez volania servera účtov.

## Dva druhy limitov

- **Licencie** pokrývajú stroje: každá licencia najviac 5 strojov súčasne. Nový stroj je prvých 7 dní zadarmo. Pozrite si [Stroje a klastre](/sk/docs/subscription-licensing-slots).
- **Licencie repozitárov** sú podpísané súbory, ktoré oprávňujú jeden repozitár na jednom stroji. Obsahujú limity balíka a dátum vypršania. Pozrite si [Čo ktorá operácia vyžaduje](/sk/docs/subscription-licensing-operations).

Limity balíkov pochádzajú z jednej tabuľky v spoločnom balíčku a test zabezpečuje, že bunky o licenciách a tímoch na stránke [s cenníkom](/sk/pricing) sa s tou istou tabuľkou zhodujú. Enterprise predáva certifikovaný partner v krajine zákazníka alebo priamo Rediacc.

| Balík | Licencie | Stroje | Veľkosť repozitára (GB) | Nové servery za mesiac | Používatelia | Repozitáre | CPU na stroj |
|---|---|---|---|---|---|---|---|
| Licencia Free | 1 | Ľubovoľný počet | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 až {{limit:PROFESSIONAL.floatingMax}} | 5 na licenciu | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} na licenciu | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 až {{limit:BUSINESS.floatingMax}} | 5 na licenciu | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} na licenciu | Bez limitu | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | od {{limit:ENTERPRISE.floatingMin}} | 5 na licenciu | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} na licenciu | Bez limitu | Bez limitu | Bez limitu |

Veľkosť repozitára a počet nových serverov za mesiac sú pri Enterprise predvolené hodnoty, ktoré cenová ponuka Enterprise môže zvýšiť. Ceny sú na stránke [s cenníkom](/sk/pricing).

## Ako sa licencuje príkaz pre repozitár

1. Prihláste sa cez `rdc auth login`.
2. Spustite príkaz pre repozitár, napríklad `rdc repo create` alebo `rdc repo up`.
3. Ak potrebná licencia chýba alebo vypršala, `rdc` si vyžiada novú od servera účtov.
4. `rdc` zapíše podpísanú licenciu na stroj, ktorý ju lokálne overí, a operácia potom pokračuje.

Prvá licencovaná operácia, ktorá nenájde žiadnu licenciu, začne v interaktívnom termináli autorizáciu: CLI vypíše URL, pokúsi sa otvoriť prehliadač a po schválení to raz skúsi znova. Neinteraktívne prostredia na prehliadač nikdy nečakajú. Namiesto toho potrebujú token s vymedzeným rozsahom:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Funguje aj nastavenie `REDIACC_TOKEN` a `REDIACC_ACCOUNT_SERVER` v prostredí. Rozsah tokenu obmedzte na operácie, ktoré automatizácia potrebuje. Rozdelenie úloh medzi pracovnou stanicou a serverom opisuje stránka [CLI a serverový agent](/sk/docs/cli-and-server-agent).

<a id="license-check"></a>

## Čo odosiela kontrola licencie


`rdc` si vyžiada licenciu od servera účtov, keď sa aplikácia vytvára, kopíruje, presúva alebo obnovuje. Stroj ju predlžuje sám, približne každých 30 dní, pri kópii približne každé 4 dni. Licencia bez účtu sa obnovuje každých 48 hodín. Aplikácie, ktoré bežia, tento kontakt nikdy nepotrebujú.

| Odosiela sa | Účel | Uchováva sa |
|---|---|---|
| Kód stroja: hash ID hardvéru, ID systému a adries sieťových kariet | Naviazať licenciu na stroj a počítať stroje | 13 mesiacov od posledného použitia |
| Počet CPU | Skontrolovať veľkosť stroja povolenú balíkom | 400 dní |
| ID aplikácie a jej originálu, či ide o originál alebo kópiu, a požadovaná veľkosť | Vydať správnu licenciu | V histórii licencií 13 mesiacov od poslednej licencie aplikácie, alebo tak dlho ako história, ak pri aplikácii nie je zaznamenaná žiadna organizácia. Ostatné 400 dní |
| ID aplikácie, uložené spolu s organizáciou, ktorej patrí | Kedykoľvek obnoviť vlastné údaje zákazníka a chrániť pred zneužitím | Kým existuje účet, potom kontrolný súčet ID bez účtu 24 mesiacov. Pri licencii Free ID nemá dátum skončenia: jedna takáto licencia na aplikáciu |
| ID úložiska | Naviazať naň licenciu | 400 dní |
| Pri aplikáciách, ktoré nie sú jedným šifrovaným diskom, napríklad Kubernetes: typ, veľkosť, čas zmeny a prístupové práva úložiska. Inak ID šifrovaného disku | Zistiť, že sa licencia použila inde | Neuchováva sa |
| Prihlásený účet | Vedieť, kto žiadal | 400 dní |
| Či ide o novú prácu alebo o obnovenie a ktorej aplikácie | Obnovenie nikdy nečaká | Neuchováva sa |
| Či `rdc` beží pre AI agenta | Stroj sa zaznamená ako stroj agenta | Tak dlho ako stroj |
| Pri predĺžení licencie aktuálna licencia alebo jej dátumy | Doložiť predĺženie a preskočiť, čo ešte netreba | Neuchováva sa |
| Verzia `rdc` | Odmietnuť príliš staré verzie | Neuchováva sa. Pri licencii Free 3 roky spolu so súhlasom s podmienkami |
| Iba pri licencii Free súhlas s Obchodnými podmienkami a vyhlásenie o uzavretých krajinách | Dôkaz | Súhlas 3 roky, vyhlásenie 5 rokov od konca roka, v ktorom bolo urobené |

IP adresa sa s licenciou neukladá. Pri licencii Free sa 72 hodín uchováva jej hash vytvorený s kľúčom. O tom, či je tam možná nová licencia, rozhoduje krajina adresy. Túto krajinu uchovávame tak dlho ako vyhlásenie. Pozrite si [Uzavreté krajiny](/sk/docs/installation#closed-countries).

Žiadosť o licenciu neobsahuje názvy strojov ani aplikácií ani obsah súborov. Okrem toho `rdc` zapisuje [záznam aktivity](/sk/docs/account-security-activity) organizácie: názvy stroja a aplikácie, príkaz, jeho výsledok a text chyby, uchovávané tri mesiace. S [vlastným serverom účtov](/sk/docs/on-premise) komunikujú stroje iba s týmto serverom.

## Ako platené balíky začínajú, predlžujú sa a končia

Platené balíky začínajú okamžite a fakturujú sa. Platba je splatná do 14 dní a účet, ktorého faktúra je ešte približne 7 dní po tomto termíne neuhradená, sa vráti na balík, ktorý už bol zaplatený, inak na bezplatný balík. Prvá licencia firmy, ktorá si v portáli účtu objedná rok a ešte nám nikdy nezaplatila faktúru, sa začína so skorším dátumom skončenia, ktorý uvádza stránka objednávky. Platbou získa celú dobu platnosti od prvého dňa. Skúšobné obdobie plateného balíka neexistuje. Certifikovaný partner Rediacc môže zákazníkovi, ktorý vážne zvažuje Enterprise, vydať skúšobnú licenciu: najviac na 30 dní na najviac 10 strojov, raz na zákazníka.

Mesačný balík sa predlžuje faktúrou. Faktúra na ďalší mesiac príde 14 dní pred koncom zaplateného mesiaca a je splatná v jeho posledný deň. Vlastníci a správcovia dostávajú pripomienky e-mailom. Od dátumu splatnosti im portál zároveň zobrazuje, čo je ešte neuhradené, bankové údaje a deň, keď by sa balík zmenil.

Aj ročný balík firmy sa predlžuje faktúrou. E-mail 60 dní vopred uvedie cenu na ďalší rok. Faktúra príde 30 dní pred koncom zaplateného roka a je splatná v jeho posledný deň. Ročný balík súkromnej osoby sa po roku skončí: približne mesiac vopred príde e-mail a od tej chvíle možno ten istý balík znova objednať bez straty zaplatených dní.

Keď sa zmenia Obchodné podmienky, platený balík funguje do konca zaplateného obdobia podľa verzie, ktorá bola prijatá. Ďalšie obdobie sa vyfakturuje, keď vlastník alebo správca prijme novú verziu.

Na balíku Free (registrovaný účet bez poplatku) začína každý nový účet a je to trvalý základ. Účet sa naň vráti, keď sa platené predplatné skončí výpoveďou alebo pre neuhradenú faktúru. Bežiace repozitáre po skončení predplatného fungujú ďalej. Čo sa zastaví a kedy, uvádza stránka [Čo ktorá operácia vyžaduje](/sk/docs/subscription-licensing-operations).

Kanály Edge a Stable majú rovnaký účet, balíky a limity. Pozrite si [Kanály vydaní](/sk/docs/release-channels).

## Objednávky, ceny a DPH

Objednávková stránka sa pýta, kto objednáva: firma, verejný subjekt alebo iná organizácia, alebo súkromná osoba. Nad objednávacím tlačidlom zobrazuje balík, počet licencií, fakturačné obdobie, cenu, DPH a kedy sa balík predĺži alebo skončí. O mene rozhoduje fakturačná krajina: eurá v Európskej únii, na Islande, v Lichtenštajnsku, Nórsku, Švajčiarsku, Spojenom kráľovstve, Andorre, Monaku, San Maríne a vo Vatikáne, inde americké doláre. Ak má krajina viac než jednu menu, objednávková stránka aj menu **Poloha a jazyk** umožňujú výber. Cena sa potom berie z cenníka danej meny a DPH sa určí podľa fakturačnej krajiny. Zaplatené obdobie si ponecháva svoju menu. Faktúry sa uhrádzajú bankovým prevodom.

| Kto objednáva | Zobrazená cena | DPH na faktúre |
|---|---|---|
| Firma v inej krajine EÚ, IČ DPH potvrdené | Bez DPH | Žiadna, firma ju priznáva sama (prenesenie daňovej povinnosti) |
| Firma mimo EÚ | Bez DPH | Žiadna, ak právo danej krajiny alebo štátu nevyžaduje daň; zobrazí sa pred objednávkou |
| Akákoľvek iná firma | Bez DPH | Pripočíta sa a zobrazí pred objednávkou |
| Súkromná osoba v EÚ | Celková cena s DPH | Zahrnutá a uvedená na faktúre |
| Súkromná osoba mimo EÚ | Celková cena | Daň danej krajiny, ak sa platí, uvedená na faktúre |

Súkromní zákazníci si môžu objednať Professional a Business, mesačne alebo ročne. Stránka [Kde je Rediacc dostupný](/sk/availability) uvádza pre každú krajinu, čo si môžu objednať firmy a súkromní zákazníci a prečo niečo zatiaľ nie je možné. Enterprise, cenové ponuky, AI kredity, Maintenance Policies a platené služby sú len pre firmy a iné organizácie. Stránka [s cenníkom](/sk/pricing) zobrazuje celkovú cenu pre každú krajinu EÚ pod voľbou **Súkromná osoba (s DPH)**. Ceny pre firmy na tej istej stránke sú bez DPH.

Viac licencií alebo prechod z Professional na Business sa uplatní okamžite. Fakturuje sa iba rozdiel za zostávajúce dni zaplateného obdobia a koniec obdobia sa nemení. Ak táto faktúra zostane neuhradená, zruší sa iba zmena a platený balík pokračuje. Prechod z mesačnej na ročnú platbu začne nové obdobie a nevyužité dni zaplateného mesiaca sa od novej faktúry odpočítajú. Menej licencií je možné až od ďalšieho obdobia, cez podporu.

## Výpoveď a odstúpenie od zmluvy

Platený balík možno vypovedať kedykoľvek. Beží do konca už zaplateného obdobia a ďalšia faktúra sa nevystaví. Existujú tri spôsoby:

1. Vlastník vypovie balík na stránke predplatného v portáli (**/account/subscription**). Do posledného dňa tam možno výpoveď vziať späť.
2. Stránka [Vypovedať zmluvy tu](/sk/cancel-contract) funguje bez prihlásenia. Odkaz na ňu je v pätičke každej stránky webu.
3. E-mail na [contact@rediacc.com](mailto:contact@rediacc.com).

Portál aj stránka ihneď potvrdia prijatie e-mailom s dátumom a časom. Po vyhlásení urobenom na stránke dostane vlastník účtu aj e-mail s tlačidlom, ktoré ho vykoná. Bez použitia tlačidla ho vykoná človek a vyhlásenie platí od času, keď bolo doručené.

Súkromná osoba môže od objednávky tiež odstúpiť do 14 dní bez uvedenia dôvodu, v portáli alebo na stránke [Odstúpiť od zmluvy](/sk/withdraw-contract). Zaplatené peniaze sa vrátia bankovým prevodom do 14 dní. Dni používania sa účtujú iba vtedy, ak zákazník pri objednávke žiadal začať pred uplynutím týchto 14 dní. Účet má potom balík, ktorý mal pred objednávkou. Po odstúpení sa ďalší balík tej istej osoby začne, až keď dorazí platba.

## Kontrola a aktualizácia licencií

Zobrazenie stavu predplatného alebo stavu jedného stroja:

```bash
rdc plan status
rdc plan status -m <machine>
```

Aktualizácia licencie jedného repozitára na stroji:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Odkaz v `--repo` sa musí dať nájsť v lokálnej konfigurácii `rdc`. Repozitár, ktorý je na stroji, ale chýba v konfigurácii, sa nahlási ako zlyhanie. Podrobnosti o nainštalovaných licenciách vrátane stavu predlžovania zobrazíte príkazom `rdc machine status <machine> --licenses`.

## Skúšobné licencie

Karta Skúšobné licencie v nastaveniach účtu (**/account/eval-licenses**) vypisuje skúšobné licencie vydané organizácii, zvyčajne partnerom Rediacc, ktorý realizuje overenie konceptu (proof of concept). Každý riadok zobrazuje edíciu, dátum vydania, dátum vypršania so zostávajúcimi dňami a stav. **Stiahnuť** uloží licenčný súbor aktívnej skúšobnej licencie a po vypršaní je vypnuté. Vypršanie je definitívny koniec. E-mailové upozornenia sa riadia nastavením pre vypršanie skúšobnej licencie v časti [Oznámenia v portáli a e-mailové upozornenia](/sk/docs/portal-notifications).

## Odporúčajte a zarábajte

Keď je program otvorený, firemní zákazníci nájdu v portáli stránku **/account/refer**. Je na nej osobný odkaz a krátky text na zdieľanie. Stránka uvádza odmenu, ktorou je zľava z faktúry alebo viac repozitárov, a odmenu môže získať aj priateľ. Pravidlá programu hovoria, kedy odmena príde a či má limit. Odmena sa neposkytuje za vlastné účty či firmu zákazníka ani za priateľa, ktorého odporučil partner Rediacc. Nového priateľa môže najprv preveriť človek.

Zľava z faktúry funguje dvoma spôsobmi. Pre priateľa je to zľava, ktorá znižuje cenu pred DPH. Pre zákazníka, ktorý odkaz zdieľal, je to odmena: DPH sa počíta z plnej ceny a odmena sa odpočíta od celkovej sumy. Faktúra ju uvádza pod celkovou sumou. Odmena je suma v amerických dolároch. Faktúra v eurách zobrazuje rovnakú hodnotu v eurách podľa kurzu eurového cenníka. Ak je faktúra menšia, zvyšok prepadá.

Zákazník, ktorému o Rediacc povedal partner, môže na stránke predplatného zadať kód partnera. Obdobie, ktoré sa tam zobrazuje, sa počíta od prvej registrácie firmy, nie jednotlivých účtov. Nie je to zľavový kód.

## Súvisiace

- [Stroje a klastre](/sk/docs/subscription-licensing-slots)
- [Čo ktorá operácia vyžaduje](/sk/docs/subscription-licensing-operations)
- [Predlžovanie licencií na strojoch](/sk/docs/subscription-licensing-renewal)
- [Reťaz licencií a delegovanie](/sk/docs/license-chain)
- [Inštalácia on-premise](/sk/docs/on-premise)
