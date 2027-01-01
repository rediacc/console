---
title: Úložisko konfigurácií
description: Šifrovaná synchronizácia konfigurácií CLI medzi zariadeniami a členmi tímu s odomykacími kľúčmi, schvaľovaním a konfiguráciami pre jednotlivé tímy
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: sk
sourceHash: "3e4b39aca00657ee"
---

# Úložisko konfigurácií

Úložisko konfigurácií udržiava konfigurácie CLI organizácie synchronizované medzi zariadeniami a členmi tímu. Konfigurácie sa šifrujú v zariadení ešte pred nahraním, takže server ukladá len šifrovaný text a nikdy nemá kľúč, ktorý by ich otvoril. Stránka [Zabezpečenie](/sk/docs/config-storage-security) uvádza, pred čím to chráni a pred čím nie.

## Ako to funguje

- **Kľúč organizácie.** Jeden kľúč šifruje konfigurácie všetkých tímov, pokiaľ nie je zapnutá [izolácia tímov](#team-isolation). Každý člen má jeho zapečatenú kópiu.
- **Spôsoby odomknutia.** Odomykací kľúč, čo je prístupový kľúč, ktorý otvára trezor, alebo kód na obnovenie. Konfiguráciu otvorí ktorýkoľvek z nich.
- **Schvaľovacie kľúče.** Ľubovoľný prístupový kľúč. Podpisuje nebezpečné príkazy a konfiguráciu nikdy neotvára.

Odomyká sa samostatne na každom zariadení. Po jednom odomknutí nevyžaduje bežná práca s CLI potvrdenie prístupovým kľúčom.

## Nastavenie

Predpoklady: dvojfaktorové overenie v účte, poskytovateľ prístupových kľúčov s podporou PRF (alebo telefón cez QR kód) a Chrome 133+, Edge 133+, Firefox 130+ alebo Safari 17+.

1. V nastaveniach portálu otvorte **Trezor** a kliknite na **Nastaviť trezor**.
2. Zaregistrujte odomykací kľúč a kliknite na **Vytvoriť úložisko konfigurácií**.
3. Uložte si **súpravu na obnovenie**. Bez nej sa nastavenie nedokončí.
4. Na inom zariadení pridajte samostatný schvaľovací kľúč, aby schvaľovanie fungovalo aj po strate jedného zariadenia.
5. Pripojte CLI:

```bash
rdc vault enable
```

Príkaz vypíše odkaz a párovací kód. Otvorte odkaz v prehliadači prihlásenom do toho istého účtu, potvrďte kód a odomknite. Podrobnosti sú na stránke [Registrácia a synchronizácia úložiska konfigurácií](/sk/docs/config-storage-sync).

## Odomykacie a schvaľovacie kľúče

Predvolene robí obe úlohy jeden prístupový kľúč, ak dokáže odomykať. Člen alebo celá organizácia môže vyžadovať samostatný schvaľovací kľúč. Kompatibilitu prístupových kľúčov a súpravu na obnovenie opisuje stránka [Kľúče a obnova](/sk/docs/config-storage-keys).

## Schvaľovanie

Nebezpečný príkaz mení alebo odstraňuje údaje na stroji alebo v repozitári.

- **Bezpečný režim (predvolený).** Každý nebezpečný príkaz vyžaduje jedno potvrdenie schvaľovacím kľúčom, ktoré platí pre tento príkaz raz.
- **Rizikové povolenie.** Predvolene vypnuté. Vlastník alebo správca ho povolí pre organizáciu a člen si ho potom zapne na 15 minút až 8 hodín. Kým neskončí, zobrazuje sa banner.
- **Nevzťahuje sa.** Zmeny hlavných (grand) repozitárov a odstránenie celého repozitára vyžadujú schválenie aj vtedy, keď je Rizikové povolenie zapnuté, a Rizikové povolenie sa nevzťahuje na príkazy, ktoré navrhne AI. AI sa pred niektorými krokmi pýta člena a iné kroky môžu prebehnúť bez otázky.

## Konfigurácie pre tímy

Nastavenie organizácie určuje, koľko konfigurácií môže mať tím. Vlastník alebo správca ho mení na stránke Trezor po potvrdení svojej totožnosti.

| Nastavenie | Správanie |
|---|---|
| **Jedna** (predvolené) | Každý tím má jednu konfiguráciu. |
| **Viac** | Tím môže mať viac ako jednu. |

- Organizácie, ktoré už mali pre tím viac konfigurácií, začínajú s nastavením **Viac**. Prepnutie späť na **Jedna** sa odmietne, kým niektorý tím má viac ako jednu.
- Prvá konfigurácia tímu je jeho **predvolená** a konzola ju otvára. Po odstránení predvolenej sa predvolenou stane najstaršia zostávajúca konfigurácia tímu.
- Pri nastavení **Jedna** ponúkne `rdc vault enable` v tíme, ktorý už konfiguráciu má, pripojenie k nej. Bez terminálu skončí s chybou, ktorá uvádza ID konfigurácie. Ak sa chcete pripojiť, spustite ho znova s `--config-id <id>`.

## Pomenovanie konfigurácií

Konfigurácia môže mať názov, napríklad `prod-eu`. Názov sa pred nahraním šifruje v prehliadači alebo v CLI, takže server ukladá len šifrovaný text a nikdy ho nečíta. Názvy sú v rámci tímu jedinečné, porovnávajú sa bez ohľadu na veľkosť písmen a nadbytočné medzery a majú 1 až 64 znakov. Konfigurácia bez názvu zobrazuje svoje krátke ID.

```bash
rdc vault enable --name prod-eu
```

- **Existujúci názov.** CLI sa bez výzvy pripojí ku konfigurácii s týmto názvom v tíme.
- **Nový názov.** CLI vytvorí konfiguráciu s týmto názvom.
- **Obsadený názov.** Príkaz skončí a uvedie ID existujúcej konfigurácie. Vyberte iný názov alebo sa pripojte pomocou `--config-id <id>`.
- **Predvolene.** Bez `--name` sa použije názov lokálnej konfigurácie.

V portáli tlačidlo **Pomenovať** priradí názov nepomenovanej konfigurácii a premenovanie ho zmení. Zmena kľúča znova zašifruje všetky názvy.

## Zmeny od iných členov

Keď iný člen odošle zmenu, portál sa o novej verzii dozvie do piatich minút alebo ihneď po návrate do okna a každý čitateľ vidí, kto ju zapísal.

- **Vyskakovacie oznámenie.** Odomknutý portál sám načíta novšiu verziu a zobrazí oznámenie, napríklad `v43 by <name>, 2 min ago: machines/x changed`, s prvými dvoma zmenenými cestami a počtom ostatných. Vlastná zmena vykonaná na inom počítači alebo cez CLI sa zobrazí ako `v43 by you, outside this tab`. Keď meno nie je známe, zobrazí sa `a member of the organization`.
- **Zamknutý portál.** Zamknutý portál nič nenačíta a pre každú verziu raz zobrazí `Config changed (v43 by <name>). Unlock to load.`, rovnakými slovami aj pri vlastnej zmene.
- **Zlúčenie v editore.** Editor konfigurácie nikdy neprepíše neuložené zmeny. Zobrazí banner, že existuje novšia verzia, a zlúči ju pri uložení: úpravy rôznych polí sa spoja a pole zmenené na oboch stranách sa vypíše, aby ste v každom riadku mohli ponechať svoju úpravu alebo prevziať druhú verziu. Uložiť sa nedá, kým nevyberiete verziu v každom riadku a výsledok neprejde kontrolou schémy.
- **CLI.** `rdc vault status` zobrazí verziu v cache a verziu na serveri spolu s tým, kto a kedy ju zapísal. Bez pripojenia vypíše `serverVersion: unknown`. Ak odoslanie po troch pokusoch stále naráža na konflikt, uvedie verziu na serveri a autora a odkáže na `rdc vault refresh`.

## Izolácia tímov

Predvolene majú konfigurácie všetkých tímov jeden spoločný kľúč organizácie a server rozhoduje, kto číta údaje ktorého tímu. Pri zapnutej izolácii tímov má každý tím vlastné úložisko konfigurácií a vlastný kľúč, takže člen jedného tímu nemá žiadny kľúč ku konfiguráciám iného tímu.

Prechod organizácie na samostatné úložisko pre každý tím nie je v tejto verzii dostupný. Organizácia, ktorá prešla skôr, si ponecháva tímové úložiská a môže sa vrátiť späť.

### Čo vidia členovia

- **Portál.** Pri ďalšom odomknutí sa otvoria úložiská tímov daného člena. Keď člen otvára úložisko prvýkrát, portál si vypýta kód jeho trezoru, ktorý vlastník alebo správca prečíta telefonicky alebo osobne.
- **CLI.** Prvý príkaz po zmene oznámi, že konfigurácia bola presunutá. Ak už zariadenie má prístup k tímovému úložisku, stačí príkaz spustiť znova. Inak správa zobrazí príkaz `rdc vault enable`, ktorý treba spustiť.

### Vypnutie

Urobiť to môže iba vlastník, v portáli na `/account/config-storage/isolation` voľbou **Vypnúť izoláciu tímov**. Prehliadač presunie všetky uložené verzie späť do úložiska organizácie a vymaže tímové úložiská. Vlastník najprv zadá kód každého člena, ktorý mal iba tímové úložisko. Stránka potom zobrazí odkaz, ktorým si títo členovia otvoria úložisko organizácie.

Tímové konfigurácie sú do skončenia presunu iba na čítanie. Ak sa karta zatvorí, otvorte stránku znova: pokračuje sa zostávajúcimi tímami.

### Čo nechráni

- **Skoršie kópie.** Kto mal pred zmenou kľúč organizácie, môže naďalej otvárať kópie vytvorené pred ňou, napríklad offline vyrovnávaciu pamäť alebo zálohu. Izolácia chráni to, čo sa zapíše potom.
- **Konfigurácia na úrovni organizácie.** Nie je izolovaná, preto do nej nepatrí tajomstvo, ktoré niektorý tím nesmie vidieť.
- **Vlastníci a správcovia.** Môžu otvoriť úložisko každého tímu.
- **Nepriateľský server.** Server dodáva kód portálu, takže by mohol prečítať to, čo prehliadač dešifruje.

Po zmene [zmeňte kľúč organizácie](/sk/docs/config-storage-keys#change-the-organization-key), aby starý kľúč bývalých členov už neotváral konfiguráciu na úrovni organizácie.

## Zatiaľ nedostupné

- Výber inej predvolenej konfigurácie z portálu.
- Prechod organizácie na jedno úložisko konfigurácií pre každý tím.

## Súvisiace

- [Kľúče a obnova úložiska konfigurácií](/sk/docs/config-storage-keys), prístupové kľúče, súprava na obnovenie, členovia a zmena kľúča
- [Registrácia a synchronizácia úložiska konfigurácií](/sk/docs/config-storage-sync), registrácia stroja bez obrazovky, čítanie bez pripojenia, verzie
- [Zabezpečenie úložiska konfigurácií](/sk/docs/config-storage-security), ochrana, obmedzenia a riešenie problémov
- [Bezpečnostný model](/sk/docs/security-model), kto čo vidí
- [Webová konzola](/sk/docs/web-console), odomykanie v prehliadači
