---
title: "Předplatné a licencování"
description: "Jak spolu souvisejí tarify, stroje a licence repozitářů a jak licencování zkontrolovat a obnovit z CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: cs
sourceHash: "bbce4734116655b2"
---

# Předplatné a licencování

Licencování rozhoduje o tom, kolik strojů předplatné pokrývá a zda lze repozitář vytvořit, zvětšit nebo zálohovat. Spolupracují tři části. Server účtů podepisuje licence a sleduje využití. `rdc` na pracovní stanici si licence vyžádá a přes SSH je nainstaluje na stroje. Agent Rediacc na každém stroji ověřuje nainstalovanou licenci místně, aniž by volal server účtů.

## Dva druhy limitů

- **Licence** pokrývají stroje: každá licence pokrývá až 5 strojů současně. Nový stroj je prvních 7 dní zdarma. Viz [Stroje a clustery](/cs/docs/subscription-licensing-slots).
- **Licence repozitářů** jsou podepsané soubory, které opravňují jeden repozitář na jednom stroji. Nesou limity tarifu a dobu platnosti. Viz [Co která operace potřebuje](/cs/docs/subscription-licensing-operations).

Limity tarifů pocházejí z jediné tabulky ve sdíleném balíčku a test zajišťuje, že buňky o licencích a týmech na [stránce s ceníkem](/cs/pricing) odpovídají téže tabulce. Enterprise prodává certifikovaný partner v zemi zákazníka nebo přímo Rediacc.

| Tarif | Licence | Stroje | Velikost repozitáře (GB) | Zřízení serverů za měsíc | Uživatelé | Repozitáře | CPU na stroj |
|---|---|---|---|---|---|---|---|
| Licence Free | 1 | Libovolný počet | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 až {{limit:PROFESSIONAL.floatingMax}} | 5 na licenci | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} na licenci | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 až {{limit:BUSINESS.floatingMax}} | 5 na licenci | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} na licenci | Bez limitu | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} a více | 5 na licenci | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} na licenci | Bez limitu | Bez limitu | Bez limitu |

Velikost repozitáře a počet zřízení serverů za měsíc jsou u Enterprise výchozí hodnoty, které může cenová nabídka Enterprise zvýšit. Ceny najdete na [stránce s ceníkem](/cs/pricing).

## Jak se licencuje příkaz pro repozitář

1. Přihlaste se pomocí `rdc auth login`.
2. Spusťte příkaz pro repozitář, například `rdc repo create` nebo `rdc repo up`.
3. Pokud potřebná licence chybí nebo vypršela, `rdc` si vyžádá novou od serveru účtů.
4. `rdc` zapíše podepsanou licenci na stroj, který ji místně ověří, než operace pokračuje.

Když první operace, která licenci potřebuje, žádnou nenajde, vyžádá si v interaktivním terminálu schválení: CLI vypíše URL, pokusí se otevřít prohlížeč a po schválení operaci jednou zopakuje. Neinteraktivní prostředí na prohlížeč nikdy nečekají. Místo toho potřebují token s omezeným rozsahem:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Funguje také nastavení `REDIACC_TOKEN` a `REDIACC_ACCOUNT_SERVER` v prostředí. Rozsah tokenu omezte na operace, které automatizace potřebuje. Rozdělení mezi pracovní stanici a server popisuje [CLI a serverový agent](/cs/docs/cli-and-server-agent).

<a id="license-check"></a>

## Co odesílá kontrola licence


`rdc` si od serveru účtů vyžádá licenci, když se aplikace vytváří, kopíruje, přesouvá nebo obnovuje. Stroj ji prodlužuje sám, přibližně každých 30 dní, u kopie přibližně každé 4 dny. Licence bez účtu se obnovuje každých 48 hodin. Běžící aplikace tento kontakt nikdy nepotřebují.

| Odesílá se | Účel | Uchovává se |
|---|---|---|
| Kód stroje: hash hardwarového ID, ID systému a adres síťových karet | Svázat licenci se strojem a počítat stroje | 13 měsíců po posledním použití |
| Počet CPU | Zkontrolovat velikost stroje povolenou tarifem | 400 dní |
| ID aplikace a jejího originálu, zda jde o originál nebo kopii, a požadovaná velikost | Vydat správnou licenci | V historii licencí 13 měsíců po poslední licenci aplikace, nebo tak dlouho jako historie, pokud u aplikace není zaznamenána žádná organizace. Zbytek 400 dní |
| ID aplikace uložené spolu s organizací, které patří | Kdykoli obnovit vlastní data zákazníka a bránit zneužití | Po dobu existence účtu a poté kontrolní součet ID bez účtu po 24 měsíců. U licence Free ID nemá datum konce: jedna taková licence na aplikaci |
| ID úložiště | Svázat s ním licenci | 400 dní |
| U aplikací, které nejsou jedním zašifrovaným diskem, například Kubernetes: typ, velikost, čas změny a přístupová práva úložiště. Jinak ID zašifrovaného disku | Odhalit licenci použitou jinde | Neuchovává se |
| Přihlášený účet | Vědět, kdo žádal | 400 dní |
| Zda jde o novou práci, nebo o obnovení, a které aplikace | Obnovení nikdy nečeká | Neuchovává se |
| Zda `rdc` běží pro AI agenta | Stroj se zaznamená jako stroj agenta | Po dobu existence stroje |
| Při prodloužení aktuální licence nebo její data | Doložit prodloužení a přeskočit to, co ještě není potřeba | Neuchovává se |
| Verze `rdc` | Odmítnout příliš staré verze | Neuchovává se. U licence Free 3 roky, spolu se souhlasem |
| Jen u licence Free: souhlas s Obchodními podmínkami a prohlášení o uzavřených zemích | Důkaz | Souhlas 3 roky, prohlášení 5 let od konce roku, ve kterém bylo učiněno |

IP adresa se s licencí neukládá. U licence Free se její hash s klíčem uchovává 72 hodin. Země adresy rozhoduje o tom, zda je tam možné vydat novou licenci. Tuto zemi uchováváme stejně dlouho jako prohlášení. Viz [Uzavřené země](/cs/docs/installation#closed-countries).

Žádost o licenci neobsahuje názvy strojů a aplikací ani obsah souborů. Odděleně od toho zapisuje `rdc` [protokol aktivit](/cs/docs/account-security-activity) organizace: názvy stroje a aplikace, příkaz, jeho výsledek a text chyby, uchovávané tři měsíce. S [vlastním serverem účtů](/cs/docs/on-premise) komunikují stroje jen s tímto serverem.

## Jak placené tarify začínají, prodlužují se a končí

Placené tarify začínají ihned a fakturují se. Splatnost je 14 dní a účet, jehož faktura je ještě asi 7 dní po splatnosti neuhrazená, se vrátí na tarif, který už byl zaplacen, jinak na bezplatný tarif. První licence firmy, která si v portálu účtu objedná tarif na rok a ještě nám nikdy neuhradila žádnou fakturu, začíná s dřívějším datem konce, které uvádí stránka objednávky. Platbou získá plnou dobu od prvního dne. Zkušební období placeného tarifu neexistuje. Certifikovaný partner Rediacc může zákazníkovi, který vážně zvažuje Enterprise, vydat testovací licenci: až na 30 dní a nejvýše na 10 strojů, jednou pro každého zákazníka.

Měsíční tarif se prodlužuje fakturou. Faktura za další měsíc přichází 14 dní před koncem zaplaceného měsíce a je splatná v jeho poslední den. Vlastníci a správci dostávají připomínky e-mailem. Ode dne splatnosti jim portál také ukazuje, co ještě není uhrazeno, bankovní údaje a den, kdy by se tarif změnil.

Roční tarif firmy se rovněž prodlužuje fakturou. E-mail 60 dní předem uvede cenu dalšího roku. Faktura přichází 30 dní před koncem zaplaceného roku a je splatná v jeho poslední den. Roční tarif soukromé osoby po uplynutí roku končí: asi měsíc předem přijde e-mail a od té chvíle lze stejný tarif objednat znovu, aniž by zaplacené dny propadly.

Když se změní Obchodní podmínky, placený tarif běží dál podle verze, která byla přijata, až do konce zaplaceného období. Další období se vyfakturuje, jakmile vlastník nebo správce přijme novou verzi.

Tarif Free (registrovaný účet bez poplatku) je ten, na kterém začíná každý nový účet, a je to trvalé minimum. Účet se na něj vrátí, když placené předplatné skončí výpovědí nebo kvůli neuhrazené faktuře. Běžící repozitáře po skončení předplatného fungují dál. Co se zastaví a kdy, popisuje stránka [Co která operace potřebuje](/cs/docs/subscription-licensing-operations).

Kanály Edge a Stable mají stejný účet, tarify i limity. Viz [Kanály vydání](/cs/docs/release-channels).

## Objednávky, ceny a DPH

Objednávková stránka se ptá, kdo objednává: firma, veřejný subjekt či jiná organizace, nebo soukromá osoba. Nad objednávacím tlačítkem ukazuje tarif, počet licencí, fakturační období, cenu, DPH a to, kdy se tarif prodlouží nebo skončí. O měně rozhoduje fakturační země: eura v Evropské unii, na Islandu, v Lichtenštejnsku, Norsku, Švýcarsku, Spojeném království, Andoře, Monaku, San Marinu a Vatikánu, americké dolary všude jinde. Má-li země více měn, objednávková stránka a menu **Umístění a jazyk** umožňují volbu. Cena pak pochází z ceníku dané měny a DPH se řídí fakturační zemí. Zaplacené období si svou měnu ponechává. Faktury se platí bankovním převodem.

| Kdo objednává | Zobrazená cena | DPH na faktuře |
|---|---|---|
| Firma v jiné zemi EU s potvrzeným DIČ | Bez DPH | Žádná, firma ji přiznává sama (přenesení daňové povinnosti) |
| Firma mimo EU | Bez DPH | Žádná, pokud tam zákon dané země nebo státu nevyžaduje daň; ta se zobrazí před objednávkou |
| Kterákoli jiná firma | Bez DPH | Připočítá se a zobrazí před objednávkou |
| Soukromá osoba v EU | Celková cena s DPH | Zahrnuta a uvedena na faktuře |
| Soukromá osoba mimo EU | Celková cena | Daň dané země, pokud se tam platí, uvedená na faktuře |

Soukromí zákazníci si mohou objednat Professional a Business, po měsících nebo po letech. Stránka [Kde je Rediacc k dispozici](/cs/availability) ukazuje pro každou zemi, co si mohou objednat firmy a soukromí zákazníci a proč něco zatím není možné. Enterprise, cenové nabídky, AI kredity, pravidla údržby a placené služby jsou jen pro firmy a jiné organizace. [Stránka s ceníkem](/cs/pricing) zobrazuje pod volbou **Soukromá osoba (s DPH)** celkovou cenu pro každou zemi EU. Ceny pro firmy na téže stránce jsou bez DPH.

Více licencí nebo přechod z Professional na Business začíná platit ihned. Fakturuje se jen rozdíl za zbývající dny zaplaceného období a konec období se nemění. Zůstane-li tato faktura neuhrazená, zruší se jen změna a placený tarif pokračuje. Přechod z měsíční na roční fakturaci zahájí nové období a nevyužité dny zaplaceného měsíce se od nové faktury odečtou. Počet licencí lze snížit od dalšího období, prostřednictvím podpory.

## Výpověď a odstoupení od smlouvy

Placený tarif lze kdykoli vypovědět. Běží do konce již zaplaceného období a žádná další faktura se nevystaví. Jsou tři způsoby:

1. Vlastník podá výpověď na stránce předplatného v portálu (**/account/subscription**). Až do posledního dne lze výpověď na stejném místě vzít zpět.
2. Stránka [Zde vypovědět smlouvu](/cs/cancel-contract) funguje bez přihlášení. Odkazuje na ni dolní část každé stránky webu.
3. E-mail na adresu [contact@rediacc.com](mailto:contact@rediacc.com).

Portál i stránka okamžitě potvrdí přijetí e-mailem s datem a časem. Po prohlášení na stránce dostane vlastník účtu také e-mail s tlačítkem, které ho provede. Bez použití tlačítka ho provede člověk a prohlášení platí od okamžiku, kdy došlo.

Soukromá osoba může také do 14 dnů odstoupit od objednávky bez udání důvodu, v portálu nebo na stránce [Odstoupit od smlouvy](/cs/withdraw-contract). Zaplacené peníze se vrátí bankovním převodem do 14 dnů. Za dny používání se platí jen tehdy, když zákazník při objednávce požádal o zahájení před koncem těchto 14 dnů. Účet pak má tarif, který měl před objednávkou. Po odstoupení začne další tarif téže osoby až po přijetí její platby.

## Kontrola a obnovení licencí

Zobrazení stavu předplatného nebo stavu jednoho stroje:

```bash
rdc plan status
rdc plan status -m <machine>
```

Obnovení licence jednoho repozitáře na stroji:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Repozitář uvedený v `--repo` musí být v místní konfiguraci `rdc`. Repozitář nalezený na stroji, ale chybějící v konfiguraci, se ohlásí jako selhání. Podrobnosti o nainstalovaných licencích včetně stavu prodloužení zobrazíte příkazem `rdc machine status <machine> --licenses`.

## Testovací licence

Karta Testovací licence v nastavení účtu (**/account/eval-licenses**) uvádí testovací licence vydané organizaci, obvykle partnerem Rediacc, který provádí ověření konceptu. Každý řádek ukazuje edici, datum vydání, konec platnosti se zbývajícími dny a stav. **Stáhnout** uloží soubor licence aktivní testovací licence a po skončení platnosti je tlačítko vypnuté. Konec platnosti je definitivní. E-mailová upozornění se řídí předvolbou pro vypršení testovací licence na stránce [Oznámení v portálu a e-mailová upozornění](/cs/docs/portal-notifications).

## Doporučte a získejte

Když je program otevřený, firemní zákazníci najdou v portálu stránku **/account/refer**. Obsahuje osobní odkaz a krátký text ke sdílení. Stránka uvádí odměnu, kterou jsou peníze odečtené z faktury nebo více repozitářů, a odměnu může dostat i přítel. Pravidla programu říkají, kdy odměna přijde a zda existuje limit. Za vlastní účty nebo firmu zákazníka ani za přítele, kterého přivedl partner Rediacc, odměna není. Nového přítele může nejprve prověřit člověk.

Odečtení peněz z faktury funguje dvěma způsoby. Pro přítele je to sleva a snižuje cenu před DPH. Pro zákazníka, který odkaz sdílel, je to odměna: DPH se počítá z plné ceny a odměna se odečte od celkové částky. Faktura ji uvádí pod celkovou částkou. Odměna je stanovena v amerických dolarech. Faktura v eurech ukazuje stejnou hodnotu v eurech, podle kurzu eurového ceníku. Je-li faktura nižší, zbytek propadá.

Zákazník, kterému o Rediacc řekl partner, může na stránce předplatného zadat kód partnera. Období, které se tam zobrazuje, se počítá od první registrace firmy, ne jednotlivých účtů. Nejde o slevový kód.

## Související

- [Stroje a clustery](/cs/docs/subscription-licensing-slots)
- [Co která operace potřebuje](/cs/docs/subscription-licensing-operations)
- [Prodlužování licencí na strojích](/cs/docs/subscription-licensing-renewal)
- [Řetězec licencí a delegace](/cs/docs/license-chain)
- [Instalace on-premise](/cs/docs/on-premise)
