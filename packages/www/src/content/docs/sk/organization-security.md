---
title: Zabezpečenie organizácie
description: Zistite, ktorí členovia majú dvojfaktorové overenie, vyžadujte ho pre celú organizáciu a obnovte prístup pozastavenému členovi.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: sk
sourceHash: "72a446ccf3fef951"
---

# Zabezpečenie organizácie

Stránka Zabezpečenie organizácie v portáli nastavuje ochrany, ktoré platia pre každého člena organizácie. Táto stránka opisuje stav dvojfaktorového overenia členov, požiadavku dvojfaktorového overenia pre celú organizáciu, limity relácií v portáli, tokenov, povolení agentov a okien bez dozoru, domény pre pozvánky, povinné bezpečnostné e-maily, tri úrovne zabezpečenia, kontrolný zoznam, pozdržané zmeny a export pre súlad s predpismi.

## Stav dvojfaktorového overenia členov
Vlastníci a správcovia vidia na stránke Členovia stĺpec 2FA. Pri každom členovi je TOTP, Prístupový kľúč alebo Žiadne a filter Bez 2FA zobrazí iba členov, ktorí nemajú ani jedno. Člen, ktorý nie je vlastník ani správca, stĺpec nevidí a požiadavka na zoznam členov toto pole neobsahuje.

Prístupový kľúč viazaný na ktorúkoľvek identitu konfigurácie člena sa počíta ako dvojfaktorové overenie, rovnako ako overovacia aplikácia.

## Záložné kódy
Keď nastavenie dvojfaktorového overenia zobrazí záložné kódy, tlačidlom **Kódy mám uložené** člen potvrdí, že si ich uložil. Po vygenerovaní nových kódov sa toto potvrdenie zruší. Kontrolný zoznam zabezpečenia má riadok Záložné kódy sú uložené, ktorý sa riadi týmto potvrdením. Pozrite si [Zabezpečenie účtu a API](/sk/docs/account-security).

## Vyžadovanie dvojfaktorového overenia
Vlastník alebo správca zapne na stránke Zabezpečenie organizácie voľbu Vyžadovať dvojfaktorové overenie, alebo to potvrdí prístupovým kľúčom na karte v [chate s asistentom](/sk/docs/ai-console#portal-settings-in-the-chat). Zmena vyžaduje tri veci:

- Ten, kto ju robí, má zapnuté dvojfaktorové overenie. Bez neho sa požiadavka odmietne.
- Zvýšenú reláciu.
- Dodatočnú lehotu od 1 do 30 dní, predvolene 14. Neskoršia zmena lehoty neposunie už bežiaci termín.

Zapnutím sa termín nastaví na okamih zapnutia plus dodatočná lehota a stránka tento dátum zobrazí pred potvrdením zmeny. Organizácia, ktorá nastavenie nikdy nezmenila, má požiadavku vypnutú.

Každá zmena zapíše udalosť `org.security.setting_changed` so starou a novou hodnotou. Zapnutie požiadavky alebo skrátenie lehoty platí hneď; vypnutie alebo predĺženie lehoty ochranu organizácie uvoľňuje, preto sa zmena pozdrží na schválenie (pozrite si časť [Pozdržané zmeny](#held-changes)).

## Dodatočná lehota a pozastavenie
Kým je požiadavka zapnutá, každý člen je v jednom z troch stavov:

| Stav | Význam |
|---|---|
| Vyhovuje | Má TOTP alebo prístupový kľúč, alebo je vlastník. |
| Lehota | Nemá ani jedno a termín ešte neuplynul. |
| Pozastavený | Nemá ani jedno a termín uplynul. |

Člen, ktorý sa pripojí po zapnutí požiadavky, má plnú dodatočnú lehotu odo dňa pripojenia. Vlastníci sa nikdy nepozastavujú.

Pozastavenie platí pre túto jednu organizáciu. Členstvo, tímy a údaje zostávajú zachované a tá istá osoba má plný prístup v organizáciách, ktoré dvojfaktorové overenie nevyžadujú. Pozastavený člen dostane pri každej požiadavke na túto organizáciu odmietnutie `ORG_TWO_FACTOR_REQUIRED`: stránky portálu, konfigurácie, tokeny API aj povolenia agentov. Prihlásenie, nastavenia účtu, nastavenie dvojfaktorového overenia, zoznam organizácií, prepnutie organizácie a jej opustenie zostávajú dostupné.

V portáli pozastavený člen vidí obrazovku nastavenia s odkazom na nastavenia účtu. V CLI sa príkaz zastaví s riadkom, ktorý uvádza organizáciu a URL na nastavenie.

## Pripomienky e-mailom
Členovia bez dvojfaktorového overenia dostanú e-mail pri zapnutí požiadavky a potom znova 7, 3 a 1 deň pred termínom. Pri lehote 7 dní alebo kratšej sa vynechá e-mail pri zapnutí a pripomienky, ktoré by pripadli pred neho: prvý e-mail je ten pre obdobie, do ktorého spadá zapnutie, teda sedemdňová pripomienka pri lehote 4 až 7 dní, trojdňová pripomienka pri 2 až 3 dňoch a jednodňová pripomienka pri 1 dni. Po termíne nasleduje jedno oznámenie o pozastavení. Vlastníci a správcovia dostanú v termíne jeden súhrn s menami pozastavených členov. Každý e-mail sa pošle iba raz.

## Obnovenie prístupu
Pozastavený člen si v nastaveniach účtu zapne TOTP alebo pridá prístupový kľúč. Prístup sa vráti pri ďalšej požiadavke, bez nového prihlásenia. V tom istom okamihu začnú znova fungovať aj jeho tokeny a povolenia agentov.

Vlastník organizácie, ktorá vyžaduje dvojfaktorové overenie, si vlastné vypnúť nemôže. Najprv vypnite požiadavku.

Vypnutím požiadavky sa termín zruší.

## Limity relácie
Karta Limity relácie v portáli určuje, ako dlho trvá relácia v portáli:

- **Časový limit nečinnosti.** 15 až 10 080 minút bez stlačenia klávesu či pohybu ukazovateľa. Dopytovanie otvorenej karty na pozadí sa nepovažuje za aktivitu.
- **Trvanie relácie.** 1 až 8 760 hodín po prihlásení, bez ohľadu na aktivitu.

Oba limity sú predvolene vypnuté a prázdne pole limit vypne. Člena viacerých organizácií viaže najprísnejší limit zo všetkých.

Portál obnovuje reláciu najneskôr každých 15 minút a každé obnovenie kontroluje oba limity. Relácia, ktorá limit prekročí, sa skončí, prihlasovacia stránka uvedie dôvod (nečinnosť alebo trvanie) a zapíše sa udalosť `auth.session.expired`. Prihlásenia v CLI sú tokeny API, preto sa na ne vzťahuje limit tokenov nižšie.

## Limity tokenov, oprávnení a behu bez dozoru
Karta Limity tokenov, oprávnení a behu bez dozoru nastavuje, ako dlho môže v organizácii najviac platiť každý prihlasovací údaj:

| Limit | Rozsah | Predvolené |
|---|---|---|
| Maximum pre token API | 1 až 365 dní | 365 dní |
| Každý token API musí mať obmedzenú platnosť | zapnuté alebo vypnuté | vypnuté |
| Maximum pre povolenie agenta | 1 až 30 dní | 30 dní |
| Maximum okna bez dozoru | 0 až 24 hodín, 0 znamená vypnuté | 24 hodín |

Požiadavka nad limit sa odmietne s `ORG_TTL_FLOOR`, ktorý uvádza maximum: token API s príliš dlhou platnosťou, token bez expirácie, keď je expirácia povinná, povolenie agenta s príliš dlhou platnosťou alebo okno bez dozoru dlhšie ako maximum. Nové povolenie agenta platí 7 dní, alebo maximum, ak je kratšie. Maximum 0 hodín odmietne každé okno bez dozoru. Platnosť prihlasovacieho tokenu CLI sa skončí najneskôr po uplynutí maxima pre token API.

Zníženie limitu skráti aj to, čo už bolo vydané. Každý dlhší token API a povolenie agenta sa skončí po novom maxime počítanom od tejto chvíle a otvorené okno bez dozoru sa skončí po uplynutí nového maxima od jeho začiatku. Povinná expirácia ukončí každý token bez nej po uplynutí maxima počítaného od tejto chvíle. Nič sa nikdy nepredlžuje.

## Domény pre pozvánky
Karta Domény pre pozvánky obmedzuje, kto sa môže pripojiť. Keď je nastavený zoznam, pozvánka na adresu mimo neho sa odmietne a odmietne sa aj prijatie pozvánky s takou adresou, v oboch prípadoch s `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` púšťa iba adresy na example.com.
- `*.example.com` púšťa subdomény ako `eu.example.com`, ale nie samotné example.com ani podobne vyzerajúce `example.com.evil.io`.
- Porovnanie nerozlišuje veľké a malé písmená.

Prázdny zoznam púšťa ľubovoľnú doménu a je predvolený. Súčasní členovia mimo zoznamu zostávajú členmi a partnerské pozvánky sa nekontrolujú.

## Povinné bezpečnostné e-maily
Päť bezpečnostných e-mailov je pre každého používateľa voliteľných: prihlásenie z nového zariadenia, schválený kód zariadenia, vytvorený token API, zablokovanie po neúspešných prihláseniach a zrušená relácia. Organizácia môže ktorýkoľvek z nich urobiť povinným. Člen, ktorý sa odhlásil, povinný e-mail aj tak dostane a stránka Upozornenia zobrazí jeho prepínač uzamknutý s názvom organizácie, ktorá ho vyžaduje. Používateľ, ktorý nie je v takej organizácii, si zachováva vlastnú voľbu.

## Úrovne zabezpečenia
Karta Úroveň zabezpečenia ponúka tri predvoľby. Štandardná je stav organizácie, ktorá ešte nič nezmenila, okrem dodatočnej lehoty pre dvojfaktorové overenie, ktorá začína na 14 dňoch. Posilnená a Prísna nastavujú pre nasledujúce nastavenia prísnejšiu minimálnu hranicu. Hodnoty sú uvedené tak, ako ich zapisuje export pre súlad s predpismi: `off` znamená bez limitu, `none` je prázdny zoznam a `≤ 60` je strop v minútach.

| Nastavenie | Kľúč v exporte | Štandardná | Posilnená | Prísna |
|---|---|---|---|---|
| Vyžadovať dvojfaktorové overenie | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Dodatočná lehota pre dvojfaktorové overenie (dni) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Časový limit nečinnosti relácie (minúty) | `session.idleMinutes` | `off` | `720` | `60` |
| Trvanie relácie (hodiny) | `session.absoluteHours` | `off` | `168` | `24` |
| Maximum pre token API (dni) | `token.apiMaxDays` | `365` | `90` | `30` |
| Tokeny API musia mať obmedzenú platnosť | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Maximum pre povolenie agenta (dni) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Maximum okna bez dozoru (hodiny) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Povinné bezpečnostné e-maily | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Maximum zámku úložiska pri nečinnosti (minúty) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Maximum okna na schválenie (minúty) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Rizikové povolenie | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Po zmene kľúča pozvať znova | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minimum dodatočného overenia | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Zakázané režimy AI | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Platnosť priepustky SSH (dni) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Prevzatie repozitára inou organizáciou | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Nastavenie prevzatia repozitára určuje, ako môže iná platená organizácia prevziať repozitár, ktorý je viazaný na túto organizáciu: preukázaním kľúča repozitára a potom s lehotou 7 alebo 30 dní na námietku, alebo iba so schválením vlastníka alebo podpory. Prevzatie s preukázaním kľúča zatiaľ nie je dostupné, takže dnes prevod na každej úrovni vyžaduje toto schválenie.

Úrovne Posilnená a Prísna robia niektoré bezpečnostné e-maily povinnými. Nastavenia úložiska konfigurácií platia iba pre organizáciu, ktorá ho má. Predvoľba sa nikdy nedotkne ochrán z kontrolného zoznamu, napríklad požiadavky prístupového kľúča alebo bezpečnostného kontaktu.

## Vlastné a spĺňa
Karta zobrazuje aktuálne označenie a to, čo organizácia spĺňa. Spĺňa je najvyššia úroveň, ktorej všetky minimálne hranice aktuálne hodnoty dodržiavajú. Označenie je použitá úroveň, kým platí každá jej hranica. Ak sa nastavenie zmení na voľnejšiu hodnotu, než je hranica použitej úrovne, označenie sa zmení na Vlastné. Sprísnenie nastavenia nad úroveň označenie zachová. Pri označení Vlastné sa dá každé nastavenie meniť samostatne.

Organizácii, ktorá nikdy nepoužila žiadnu úroveň, sa raz priradí úroveň, ktorú spĺňa; nič z toho, čo nastavila, sa nemení.

## Náhľad a použitie
Po výbere úrovne sa ešte pred zmenou zobrazí náhľad: každé nastavenie, ktoré sa posunie, so starou a novou hodnotou a dosah:

- členovia bez dvojfaktorového overenia a lehota, ktorú dostanú;
- relácie, ktoré sa skončia pri ďalšom obnovení, a ich členovia;
- tokeny API a povolenia agentov, ktoré sa skrátia, a okná bez dozoru, ktoré sa skončia;
- členovia, ktorých odhlásené e-maily sa stanú povinnými;
- voľby zámku pri nečinnosti, ktoré si nastavili členovia a ktoré sa upravia na limit.

Potvrdením sa použije presne plán z náhľadu a treba na to zvýšenú reláciu. Ak sa od náhľadu nejaká hodnota zmenila, použitie sa odmietne s `LEVEL_PREVIEW_STALE` a treba nový náhľad. Každé nastavenie, ktoré plán sprísňuje, platí hneď; nastavenia, ktoré uvoľňuje, čakajú spolu ako jedna pozdržaná zmena. Minimum dodatočného overenia a zoznam režimov AI patria do zapečatenej politiky konfigurácie, do ktorej server nemôže zapisovať, preto ich použitie nechá čakať, kým sa neuložia z odomknutého úložiska konfigurácií. Úroveň sa zaznamená až vtedy, keď sa použije celá: kým niektorý krok čaká alebo je zmena pozdržaná, označenie sa ďalej riadi predtým zaznamenanou úrovňou (pozrite si časť [Vlastné a spĺňa](#custom-and-meets)) a po dokončení tejto časti ju zaznamená opätovné použitie úrovne.

## Kontrolný zoznam zabezpečenia
Karta Kontrolný zoznam zabezpečenia uvádza ochrany, ktoré predvoľba nikdy nenastavuje, každú so stavom a kým nie je splnená, aj s odkazom na nápravu:

- na odomknutie úložiska konfigurácií sa vyžaduje prístupový kľúč;
- samostatný schvaľovací kľúč;
- izolácia tímov a jej vynucovanie na stroji;
- bezpečnostný kontakt;
- obnovenie prístupu vlastníka: druhý vlastník alebo správca, alebo miesto v súprave na obnovenie, ktoré má vlastník;
- záložné kódy uložené vlastníkom a každým správcom, ktorý používa overovaciu aplikáciu;
- dvojfaktorové overenie pre každého vlastníka a správcu;
- nastavené domény pre pozvánky.

Riadok je hotovo, treba urobiť, zatiaľ nedostupné (ochrana, ktorú Rediacc ešte neponúka, napríklad zoznam povolených IP adries alebo export auditu) alebo nevzťahuje sa (riadok úložiska konfigurácií v organizácii bez neho, alebo izolácia tímov v organizácii, ktorá na ňu nikdy neprešla, keďže prechod v tejto verzii nie je dostupný). [Jednotné prihlásenie](/sk/docs/single-sign-on), SCIM a overené domény sú voliteľné: každá z týchto položiek je hotová, keď sa už používa, dovtedy sa nevzťahuje a skóre nemení. Skóre je splnená váha delená použiteľnou váhou, zo 100, cez riadky a všetky nastavenia úrovní; nastavenie úrovne sa počíta ako splnené pri hranici úrovne Posilnená alebo prísnejšej.

## Pozdržané zmeny
Zmena, ktorá uvoľňuje nastavenie úrovne, neplatí hneď bez ohľadu na to, kde ju urobíte: nastavenia organizácie, nastavenia relácie, schvaľovania a priepustky SSH v úložisku konfigurácií, Rizikové povolenie, prepínač opätovného pozvania, záznam politiky alebo použitie úrovne. Rovnako sa pozdržia dva druhy nastavení bez úrovne: prepínač proti odstraňovaniu pripojenými AI a obmedzenia toho, kto sa dostane k aplikáciám. Odpoveď je HTTP 202 s nezmenenými hodnotami a karta Čakajúce zmeny zabezpečenia zmenu uvádza.

- Druhý vlastník alebo správca, nie ten, kto ju navrhol, ju schváli s dvojfaktorovým overením a zvýšenou reláciou a zmena platí hneď.
- Organizácia bez druhého vlastníka alebo správcu ju použije po 24 hodinách, ak ju vlastník alebo správca predtým nezruší.
- Pozdržaná zmena po 7 dňoch vyprší a nič nepoužije.

Sprísnenie platí hneď. Požiadavka prístupového kľúča, samostatný schvaľovací kľúč a domény pre pozvánky platia hneď v oboch smeroch. Na navrhnutie akejkoľvek zmeny potrebuje navrhovateľ vlastné dvojfaktorové overenie.

## Výstrahy pri odchýlke
Keď sa použije uvoľnenie alebo sa označenie zmení na Vlastné, udalosť `org.security.posture_drift` zaznamená staré a nové označenie, nastavenia, kto zmenu urobil a kto ju schválil. Každý vlastník dostane oznámenie a každý vlastník aj bezpečnostný kontakt dostanú e-mail. Výstraha je povinná: žiadne nastavenie oznámení ju nevypne.

## Export pre súlad s predpismi
Karta Export pre súlad s predpismi stiahne vlastníkom a správcom súbor JSON alebo CSV: jeden riadok pre každé nastavenie s aktuálnou hodnotou, hodnotou na každej úrovni, označením a tým, čo sa spĺňa, opatreniami SOC 2 a ISO 27001 a poslednou zmenou s autorom a schvaľovateľom, potom riadky kontrolného zoznamu a skóre. Každé stiahnutie zapíše udalosť `org.security.exported`. Stránky [SOC 2](/sk/docs/legal-soc2) a [ISO 27001](/sk/docs/legal-iso27001) priraďujú ku každému kľúču v exporte jeho opatrenia.
