---
title: "Forenzika: dôkazy zvnútra napadnutého repozitára"
description: "Zaznamenávajte sieťové toky a otvorenia citlivých súborov pre každý repozitár na zvolenej úrovni, uchované ako podpísané a zreťazené dôkazy, ktoré prežijú napadnutie."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: sk
sourceHash: "a4fb641949a85020"
---

# Forenzika

Forenzika odpovedá na dve otázky po tom, čo je napadnutý softvér v repozitári: kedy boli údaje odcudzené a ktoré údaje. Rediacc nedokáže zaplátať dieru v softvéri tretích strán, preto zaznamenáva dôkazy, ktoré napadnutie prežijú. Zberač na stroji zapisuje záznamy mimo repozitára a tie sa odosielajú do úložiska, ktoré správcovia zákazníka nemôžu meniť. V účtoch hosťovaných v Rediacc je toto úložisko plánované a zatiaľ nie je dostupné, takže sa tam neuchovávajú žiadne záznamy.

Záznamy preukazujú objem, cieľ a čas, nie obsah. Číta ich [postup pri incidente](/sk/docs/incident-response) a [správy o incidentoch](/sk/docs/incident-reports) z nich robia podpísané dokumenty pre regulačný orgán.

## Čo sa zaznamenáva

Zachytávanie sa nastavuje pre každý repozitár.

| Záznam | Obsah |
|---|---|
| Sieťový tok | Čas, proces, cieľová adresa a port, protokol, odoslané a prijaté bajty, názov DNS, ASN a krajina, ak sú známe |
| Otvorenie súboru | Čas, proces a cesta, pre cestu zo zoznamu citlivých |
| Heartbeat | Podpísaná značka v každej dávke, aby sa zastavený zberač prejavil ako medzera, nie ako ticho |

Predvolený zoznam citlivých ciest zahŕňa súbory `.env`, kľúče, certifikáty, databázy hesiel a výpisy databáz. Repozitár môže zoznam rozšíriť alebo nahradiť. Prenášaný obsah ani obsah súborov sa nikdy nezaznamenávajú.

## Nastavenie úrovne zachytávania

Každý repozitár má jednu úroveň. Vyššia úroveň zaznamenáva všetko, čo nižšia.

| Úroveň | Zaznamenáva sa |
|---|---|
| `basic` | Súhrn každých 5 minút pre každý cieľ, port a protokol |
| `standard` | Záznam toku každú minútu s procesom a názvom DNS |
| `full` | Standard a navyše otvorenia súborov na citlivých cestách |

```bash
rdc forensics level mail standard
```

Úroveň je obmedzená tým, čo zahŕňa balík, a balík bez kvóty na forenziku nezaznamenáva nič. Forenzika je iba pre platené balíky a prechod na vyšší balík začína bez histórie. Kvóta balíka na forenziku je štvrtina jeho kvóty na úložisko záloh ([Cenník](/sk/pricing)).

Repozitár, ktorého odchádzajúca prevádzka prudko vyskočí ďaleko nad jeho bežnú hodnotu, sa automaticky prepne na `full` na 24 hodín ([Forenzika: detekcia](/sk/docs/forensics-detection)).

## Kvóta a uchovávanie

Keď je kvóta plná, najstaršie záznamy sa odstraňujú ako prvé. Najnovších 7 dní je uzamknutých a nikdy sa neodstraňujú. Ak samotné uzamknuté záznamy prekročia kvótu, nové dávky sa odmietajú a úroveň klesne na `basic`, keď by sa očakávaný prísun nezmestil. Vlastníci a správcovia dostanú oznámenie pri 80 percentách kvóty, pri poklese na `basic` a pri odmietnutí.

Záznamy v rámci vyhláseného incidentu sa uchovávajú do 30 dní po uzavretí incidentu ([Reakcia na incidenty](/sk/docs/incident-response)).

## Integrita

Záznamy sa odosielajú v dávkach každých 30 sekúnd. Každú dávku podpíše stroj a zreťazí ju s predchádzajúcou, takže odstránená alebo upravená dávka reťaz preruší. Stroj môže záznamy pridávať, ale nemôže ich prepísať ani odstrániť. Pri výpadku spojenia dávky čakajú lokálne. Denné auditné súbory sa reťazia rovnako.

`rdc forensics verify` a tlačidlo **Overiť dôkazy** na stránke vyšetrovania prepočítajú reťaze a vypíšu každú medzeru alebo úpravu.

## Čo môže Rediacc čítať

Server účtov číta ciele, porty, názvy procesov, názvy DNS, počty bajtov a cesty citlivých súborov, pretože ich potrebuje časová os a detekcia. Adresy prichádzajúcich klientov sa ukladajú skrátené a po 30 dňoch sa úplne odstránia, pričom reťaz sa stále dá overiť. Odchádzajúce ciele zostávajú celé, pretože sú dôkazom.

Zákazníci čítajú záznamy cez vyšetrovanie, ktoré vyžaduje platený balík, rolu vlastníka alebo správcu a nedávne opätovné overenie totožnosti. Každé zobrazenie sa zapisuje do auditu. Podpora Rediacc vidí forenzné údaje iba na základe časovo obmedzeného povolenia, ktoré vydá zákazník. Podmienky spracúvania sú v [zmluve o spracúvaní osobných údajov](/sk/data-processing-agreement).

## Súvisiace

- [Forenzika: detekcia](/sk/docs/forensics-detection)
- [Reakcia na incidenty](/sk/docs/incident-response)
- [Správy o incidentoch](/sk/docs/incident-reports)
