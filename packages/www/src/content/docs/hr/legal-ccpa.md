---
title: "Usklađenost s CCPA-om"
description: "Kako model sustava Rediacc s vlastitim hostingom odgovara na zahtjeve zakona California Consumer Privacy Act za zaštitu podataka potrošača."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: hr
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California Consumer Privacy Act (CCPA) je zakon savezne države Kalifornije koji kalifornijskim potrošačima daje prava nad njihovim osobnim podacima, među ostalim pravo da saznaju koji se podaci prikupljaju, pravo na njihovo brisanje i pravo da se usprotive njihovoj prodaji.

Izvor: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Pregled prava potrošača

CCPA je usmjeren na prava potrošača u vezi s osobnim podacima. Rediacc je alat s vlastitim hostingom postavljen na vašu infrastrukturu, a ne usluga treće strane koja prikuplja ili prodaje podatke potrošača. Tablica u nastavku pokazuje kako Rediacc podržava usklađenost vaše organizacije s pravima iz CCPA-a.

| Pravo prema CCPA-u | Zahtjev | Mogućnost sustava Rediacc |
|-----------|-------------|-------------------|
| Pravo na informacije (1798.100) | Objaviti kategorije i svrhe prikupljenih podataka | Revizijski dnevnici prate sve radnje s podacima. Vlastiti hosting: vaša organizacija zadržava potpun uvid u to koji podaci postoje u svakom repozitoriju. |
| Pravo na brisanje (1798.105) | Izbrisati osobne podatke potrošača na zahtjev | `rdc repo delete` zaustavlja aplikaciju i uklanja njezin šifrirani volumen nakon najmanje 7 dana. Da bi ga izbrisala bez tog čekanja, osoba za terminalom dodaje `--now`. Izbrisani fork uklanja se odmah. [Brisanje](/hr/docs/legal-gdpr#erasure) navodi kopije koje ostaju dok ih netko ne riješi. |
| Pravo na odbijanje prodaje (1798.120) | Ne prodavati i ne dijeliti osobne podatke | Podaci repozitorija ostaju na poslužiteljima kupca. Rediacc ih prima samo kao šifrirane sigurnosne kopije, ako kupac koristi njegovu hostiranu pohranu sigurnosnih kopija, i kao ono što hostirana usluga naredbi i AI razgovor čitaju, ako ih kupac koristi. Rediacc ne prodaje osobne podatke. Spremište konfiguracija šifrira se na strani klijenta, pa ga njegov poslužitelj ne može čitati. |
| Sigurnost podataka (1798.150) | Primijeniti razumne sigurnosne mjere | Šifriranje AES-256 u mirovanju po repozitoriju, mrežna izolacija, pristup samo putem SSH-a, izolirani Docker daemoni, revizijsko bilježenje. Spremište konfiguracija šifrira se na strani klijenta. |

## Status pružatelja usluga

Rediacc nema pristup podacima potrošača u repozitorijima kupca, osim onome što [hostirana usluga naredbi](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i AI razgovor čitaju kada ih kupac koristi. Sustavom Rediacc upravlja IT tim kupca na vlastitoj infrastrukturi kupca. Tvrtka Rediacc ipak prima podatke o korisničkom računu, podatke o licencama i telemetriju, kako navodi [Politika privatnosti](/hr/privacy-policy), te šifrirane konfiguracije i sigurnosne kopije ako kupac koristi njezinu hostiranu pohranu. Posljedice:

- Bez hostirane usluge naredbi i AI razgovora Rediacc ne obrađuje podatke repozitorija na strojevima kupca
- Na hostirane usluge, poput pohrane konfiguracija i sigurnosnih kopija, hostirane usluge naredbi i AI razgovora, primjenjuje se [Ugovor o obradi podataka](/hr/data-processing-agreement)
- Vaše obveze prema CCPA-u odnose se na vašu organizaciju i vaše potrošače

## Popis podataka

Svaki repozitorij Rediacc zasebna je, šifrirana cjelina podataka s jedinstvenim GUID-om. Možete točno popisati gdje se koji podaci nalaze:

- `rdc machine status <machine> --repositories` ispisuje sve repozitorije na stroju s veličinom i stanjem montiranja
- Svaki je repozitorij izoliran na razini datotečnog sustava, mreže i spremnika
- Veze među forkovima se prate, pa možete prepoznati sve kopije skupa podataka

CCPA zahtijeva mapiranje podataka. Model repozitorija sustava Rediacc to omogućuje: svaki skup podataka ima jedan GUID, može se popisati po stroju, a podrijetlo forkova se prati.
