---
title: "Bezpečnostný model: schvaľovanie, zmena kľúča a obnova"
description: "Úlohy prístupových kľúčov, schvaľovanie nebezpečných príkazov, čo sa stane pri zmene kľúča organizácie a čo sa dá obnoviť."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: sk
sourceHash: "603ffb0913a8a92e"
---

# Bezpečnostný model: schvaľovanie, zmena kľúča a obnova

Táto stránka opisuje prístupové kľúče, ktoré odomykajú a schvaľujú, režimy schvaľovania nebezpečných príkazov, zmenu kľúča a obnovu. Širší model je na stránke [Bezpečnostný model](/sk/docs/security-model).

## Úlohy prístupových kľúčov

| Úloha | Prístupový kľúč | Účel |
|---|---|---|
| Odomykací kľúč | Prístupový kľúč s PRF: bezpečnostný kľúč, telefón, iCloud Keychain, Google Password Manager, 1Password | Otvára konfiguráciu |
| Schvaľovací kľúč | Ľubovoľný prístupový kľúč vrátane Bitwarden | Podpisuje schválenia, konfiguráciu nikdy neotvára |

Predvolene robí obe úlohy jeden prístupový kľúč, ak dokáže odomykať. Člen alebo organizácia môže vyžadovať samostatný schvaľovací kľúč. Každý člen má kód na obnovenie a druhý odomykací kľúč.

## Schvaľovanie

- **Bezpečný režim (predvolený).** Jedno potvrdenie na každý nebezpečný príkaz. Každé schválenie podpisuje presne tento príkaz a platí raz.
- **Rizikové povolenie.** Povoľuje ho organizácia (predvolene vypnuté). Člen ho zapne na 15 minút až 8 hodín, počas platnosti sa zobrazuje banner a skončí sa, keď sa konfigurácia zamkne.
- **Nevzťahuje sa.** Zmeny hlavných (grand) repozitárov a odstránenie celého repozitára vyžadujú schválenie aj vtedy, keď je Rizikové povolenie zapnuté, a Rizikové povolenie sa nevzťahuje na príkazy, ktoré navrhne AI. AI sa pred niektorými krokmi pýta člena a iné kroky môžu prebehnúť bez otázky.
- **Plánované rutiny.** Bezpečnostné kontroly, zálohy a kontroly stavu uplatňujú len typy opráv, ktoré správca vopred schválil, a len na schválených strojoch a repozitároch. Všetko ostatné čaká na človeka.

## Zmena kľúča

Zmena kľúča organizácie má štyri účinky:

1. Nový kľúč dostane každý súčasný člen, ktorého kód správca porovnal.
2. Každá konfigurácia a jej história sa prešifrujú novým kľúčom.
3. Vlastné tajomstvo servera sa vymení.
4. Odobratí členovia nedostanú nič.

Dva kódy sa porovnávajú telefonicky alebo osobne: správca zadá kód každého člena a každý člen zadá kód trezoru skôr, než sa nový kľúč použije. Server nezobrazuje ani jeden z týchto kódov. Organizácia môže namiesto toho po zmene kľúča znova pozvať všetkých členov.

## Čo sa dá obnoviť

![Cesty odomknutia a obnovy](/img/security-unlock-recovery.svg)

| Situácia | Obnova |
|---|---|
| Stratené zariadenie | Odomknite druhým odomykacím kľúčom a potom pridajte náhradu |
| Stratené odomykacie kľúče | Odomknite súpravou na obnovenie a potom zaregistrujte nový prístupový kľúč |
| Stratená súprava | Vygenerujte ju znova pomocou funkčného odomykacieho kľúča. Starý výtlačok prestane platiť |
| Stratené všetko | Vlastník alebo správca člena znova pridá |
| Posledný držiteľ kľúča stratí všetko | Nedá sa obnoviť, preto Rediacc žiada o druhý odomykací kľúč a druhého držiteľa kľúča |
| Člen bol odobratý | Jeho kľúče a tokeny sa okamžite zrušia |

Server odmietne odstránenie odomykacieho kľúča, odobratie člena alebo odchod člena, ak by zostali menej ako dvaja držitelia kľúča a žiadny kód na obnovenie.

## Súvisiace

- [Bezpečnostný model](/sk/docs/security-model)
- [Bezpečnostné upozornenia](/sk/docs/security-advisories#approvals)
- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
