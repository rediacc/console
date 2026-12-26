---
title: "Politika razkrivanja ranljivosti"
description: "Kako prijaviti varnostno ranljivost v Rediacc: obseg, varni pristan, način prijave in pričakovani odzivni časi."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: sl
sourceHash: "4ffe6edec047bdfd"
---

Rediacc pozdravlja prijave varnostnih ranljivosti v svojih izdelkih in storitvah. Ta politika navaja, kaj je v obsegu, kako prijaviti in kaj lahko prijavitelj pričakuje. Strojno berljiva datoteka s kontaktom je na `/.well-known/security.txt` (RFC 9116).

## Obseg

V obsegu:

- CLI `rdc` in agent Rediacc na strežniku.
- Strežnik uporabniških računov, njegov spletni portal in njegov API.
- Spletišča Rediacc na domenah `rediacc.com` in `rediacc.cloud`.
- Izdajni artefakti: binarne datoteke, slike vsebnikov in namestitveni programi.

Zunaj obsega:

- Ugotovitve, ki zahtevajo fizični dostop do stroja ali končno točko, ki jo prijavitelj že nadzoruje.
- Zavrnitev storitve s količino prometa, neželena pošta in socialni inženiring nad osebjem.
- Poročila samodejnih pregledovalnikov brez dokazanega učinka.
- Ranljivosti v programski opremi tretjih oseb, ki jo Rediacc razširja nespremenjeno. Te sodijo k izvornemu projektu, kopija pa je dobrodošla tudi tukaj.

## Kako prijaviti

Prijavo pošljite na [security@rediacc.com](mailto:security@rediacc.com), po možnosti v angleščini, in navedite:

1. Prizadeti izdelek in različico ali URL.
2. Korake za ponovitev ali dokaz koncepta.
3. Pričakovani učinek.
4. Ali je težava že javna ali se izkorišča.
5. Kontaktni naslov in to, ali želite, da vas navedemo.

Pravih podatkov strank v prijavo ne vključujte: zadošča najmanjši dokaz dostopa.

## Varni pristan

Rediacc ne bo sprožil ali podprl pravnih ukrepov zoper prijavitelja, ki ravna v dobri veri, kar pomeni, da prijavitelj:

- Preizkuša samo lastne uporabniške račune, stroje in podatke ali sredstva, ki so v lasti Rediacc.
- Se ustavi pri dokazu težave, ne da bi bral, spreminjal, kopiral ali brisal podatke drugih.
- Ne poslabša storitve za druge uporabnike.
- Prijavi takoj in podrobnosti ohrani zasebne do datuma razkritja.

Delo znotraj teh meja velja za dovoljeno in Rediacc bo to povedal tudi tretji osebi, ki vpraša.

## Odzivni časi

| Korak | Cilj |
|---|---|
| Potrditev prejema | 2 delovna dneva |
| Prva ocena z resnostjo | 5 delovnih dni |
| Posodobitve stanja, dokler je odprto | Vsaj vsakih 14 dni |
| Popravek ali omilitev, kritična težava | 14 dni od ocene |
| Popravek ali omilitev, druge potrjene težave | 90 dni od ocene |

Prijava, ki potrebuje več časa, dobi pojasnilo in nov datum.

## Usklajeno razkritje

Podrobnosti se objavijo skupaj s popravkom, običajno v 90 dneh od prve ocene. Prijavitelj, ki želi zgodnejšo ali poznejšo objavo, predlaga datum in obe strani se o njem dogovorita. Ranljivost, ki se že izkorišča v praksi, se obravnava kot incident ([Odziv na varnostne incidente](/sl/docs/security-incident-response)).

## Priznanje

Potrjena prijava je navedena v opombah ob izdaji ali varnostnem obvestilu pod imenom ali vzdevkom, ki ga izbere prijavitelj. Rediacc nima programa denarnih nagrad za ranljivosti.

## Povezane strani

- [Odziv na varnostne incidente](/sl/docs/security-incident-response)
- [Varnost uporabniškega računa in API](/sl/docs/account-security)
