---
title: Bezpečnostný model
description: Kto čo vidí v úložisku konfigurácií, aký rozsah majú kľúče, ako sa schvaľujú nebezpečné príkazy a čo sa dá obnoviť.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: sk
sourceHash: "3b5fc7f8d9da3501"
---

# Bezpečnostný model

Táto stránka uvádza, čo úložisko konfigurácií chráni, ktorý kľúč čo otvára, ako sa schvaľujú nebezpečné príkazy a čo sa dá obnoviť. Nastavenie opisuje stránka [Úložisko konfigurácií](/sk/docs/config-storage), relácie a tokeny stránka [Zabezpečenie účtu a API](/sk/docs/account-security).

## Pravidlo

Jeden kľúč organizácie šifruje konfigurácie všetkých tímov, alebo jeden kľúč na tím, keď je zapnutá [izolácia tímov](/sk/docs/config-storage#team-isolation). Server ukladá len šifrovaný text. Nikdy nemá žiadny z týchto kľúčov, odomykacie tajomstvo člena ani súkromný kľúč člena, takže konfiguráciu nedokáže dešifrovať. Hosťovaná služba príkazov počas práce otvára vo svojej operačnej pamäti časti konfigurácie. Pre AI chat je to celá konfigurácia, ale z kľúčov poskytovateľov AI iba ten, ktorý sa práve používa. [Čo otvára a na ako dlho](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Kto čo vidí

![Hierarchia kľúčov](/img/security-key-hierarchy.svg)

![Kto vidí obsah konfigurácie](/img/security-who-can-see.svg)

| Útočník má | Vidí obsah konfigurácie | Prečo |
|---|---|---|
| Len kópiu databázy | Nie | Údaje konfigurácie nie sú uložené v databáze |
| Databázu a objektové úložisko | Nie | Vlastné vrstvy servera bez odomykacieho kľúča člena nestačia |
| Úplne ovládnutý server | Z uložených údajov nie | Na serveri nie je kľúč organizácie, odomykacie tajomstvo ani súkromný kľúč. Server, ktorý podáva zmenenú webovú aplikáciu, môže kľúč použiť, kým je konfigurácia odomknutá ([Čomu nezabráni žiadny návrh](/sk/docs/security-model-console#what-no-design-can-stop)) |
| Zariadenie odobratého člena | To, čo už stiahol | Ďalšia zmena kľúča mu už nič nedá |
| Uniknutý prístupový údaj agenta | Najviac jednu konfiguráciu ako daný používateľ | Pozrite si [Bezpečnostný model: agenti a politika](/sk/docs/security-model-agents) |

Server stále vidí metadáta (ID konfigurácií, tímy, verzie, časové pečiatky, veľkosti) a môže požiadavky odmietnuť alebo zdržať a konfigurácie odstrániť. Každý uložený blob je viazaný na svoje úložisko, konfiguráciu, tím a verziu, takže server ho nemôže nepozorovane vymeniť ani upraviť a CLI odmietne verziu staršiu, než akú už videlo.

## Rozsah kľúčov

![Rozsah kľúčov](/img/security-key-scope.svg)

- Predvolene má organizácia jedno úložisko konfigurácií a jeden kľúč organizácie. Tímy sú potom iba riadenie prístupu na strane servera, nie samostatné kľúče. Pri [izolácii tímov](/sk/docs/config-storage#team-isolation) má každý tím vlastné úložisko a vlastný kľúč.
- Každý člen má osobný kľúč, ktorý dáva prístup ku kľúču organizácie, a otvára ho každý zo spôsobov odomknutia daného člena, teda odomykací kľúč alebo kód na obnovenie.
- Každá konfigurácia má vlastný obsahový kľúč, takže povolenie pre jednu konfiguráciu neotvorí inú.
- Tajomstvo stroja zaregistruje jeden stroj bez obrazovky a koná ako člen, ktorý ho vytvoril.

## Schvaľovanie a prístupové kľúče

Každý nebezpečný príkaz vyžaduje jedno potvrdenie schvaľovacím kľúčom a organizácia môže povoliť časovo obmedzené výnimky. Úlohy a režimy opisuje stránka [Bezpečnostný model: schvaľovanie, zmena kľúča a obnova](/sk/docs/security-model-approvals). Každý člen má kód na obnovenie. Odporúča sa samostatný schvaľovací kľúč na inom zariadení.

## Politika

Politika organizácie, zúžená politikou tímu, určuje najviac, čo smie agent robiť. Ukladá sa zašifrovaná, takže server ju nedokáže prečítať. Zapisovať ju môžu len vlastníci a správcovia (a správcovia tímov pre svoj tím), s 2FA, v relácii so zvýšeným oprávnením a so schválením. Podrobnosti sú na stránke [Bezpečnostný model: agenti a politika](/sk/docs/security-model-agents#policy).

## Agenti a vzdialené MCP

Adresa URL vzdialeného MCP pomenúva povolenie a nenesie žiadny kľúč. Prístupový údaj sa prenáša v hlavičke a prístupový údaj v URL sa odmietne. Povolenie predvolene vyprší po 7 dňoch. Uniknutý prístupový údaj koná ako daný používateľ nad touto jednou konfiguráciou, kým povolenie nevyprší alebo sa neodvolá. Podrobnosti sú na stránke [Bezpečnostný model: agenti a politika](/sk/docs/security-model-agents#agents-and-remote-mcp).

## Zmena kľúča

Zmena kľúča organizácie prešifruje všetky konfigurácie a odobratí členovia nedostanú nič ([podrobnosti](/sk/docs/security-model-approvals#key-change)).

## Čo sa dá obnoviť

Stratené zariadenie alebo stratený odomykací kľúč možno nahradiť pomocou súpravy na obnovenie. Člena, ktorý stratí všetko, znova pridá vlastník alebo správca. Ak posledný držiteľ kľúča stratí všetko, nedá sa obnoviť nič. Pozrite si [obnovu](/sk/docs/security-model-approvals#what-is-recoverable).

## Súvisiace

- [Bezpečnostný model: agenti a politika](/sk/docs/security-model-agents)
- [Bezpečnostný model: schvaľovanie, zmena kľúča a obnova](/sk/docs/security-model-approvals)
- [Bezpečnostný model: konzola, stroje a prehliadač](/sk/docs/security-model-console)
- [Úložisko konfigurácií](/sk/docs/config-storage)
- [Zabezpečenie účtu a API](/sk/docs/account-security)
