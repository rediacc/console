---
title: "Haavatavuste avalikustamise poliitika"
description: "Kuidas teatada Rediacci turvahaavatavusest: ulatus, turvasadam, kuidas teatada ja milliseid reageerimisaegu oodata."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: et
sourceHash: "4ffe6edec047bdfd"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Rediacc ootab teateid turvahaavatavustest oma toodetes ja teenustes. See poliitika ütleb, mis kuulub ulatusse, kuidas teatada ja mida teataja võib oodata. Masinloetav kontaktifail asub aadressil `/.well-known/security.txt` (RFC 9116).

## Ulatus

Ulatuses:

- CLI `rdc` ja serveris töötav Rediacci agent.
- Kontoserver, selle veebiportaal ja selle API.
- Rediacci veebisaidid domeenide `rediacc.com` ja `rediacc.cloud` all.
- Väljalaske artefaktid: binaarfailid, konteinerite tõmmised ja paigaldajad.

Väljaspool ulatust:

- Leiud, mis vajavad füüsilist ligipääsu masinale või lõpp-punkti, mida teataja juba kontrollib.
- Teenusetõkestus mahuga, rämpspost ja töötajate sotsiaalne manipuleerimine.
- Automatiseeritud skannerite aruanded ilma näidatud mõjuta.
- Kolmanda osapoole tarkvara haavatavused, mida Rediacc taasjaotab muutmata kujul. Need lähevad ülesvoolu projektile, koopia on siin teretulnud.

## Kuidas teatada

Saada aruanne aadressile [security@rediacc.com](mailto:security@rediacc.com), võimaluse korral inglise keeles, koos:

1. Mõjutatud toote ja versiooni või URL-iga.
2. Reprodutseerimise sammudega või kontseptsioonitõendiga.
3. Eeldatava mõjuga.
4. Teabega, kas probleem on juba avalik või ärakasutatud.
5. Kontaktaadressiga ja teabega, kas soovitakse tunnustust.

Päris kliendiandmed jäävad aruandest välja: piisab minimaalsest ligipääsutõendist.

## Turvasadam

Rediacc ei jälita ega toeta õiguslikku tegevust teataja vastu, kes tegutseb heas usus, mis tähendab, et teataja:

- Testib ainult omaenda kontosid, masinaid ja andmeid või varasid, mida Rediacc omab.
- Peatub probleemi tõestamisel, teiste andmeid lugemata, muutmata, kopeerimata või kustutamata.
- Ei halvenda teenust teistele kasutajatele.
- Teatab kiiresti ja hoiab üksikasjad privaatsena kuni avalikustamise kuupäevani.

Töö nende piirides loetakse volitatuks ja Rediacc ütleb seda kolmandale osapoolele, kes küsib.

## Reageerimisajad

| Samm | Eesmärk |
|---|---|
| Kinnitus | 2 tööpäeva |
| Esimene hinnang, koos raskusastmega | 5 tööpäeva |
| Olekuuendused lahtise ajal | Vähemalt iga 14 päeva järel |
| Parandus või leevendus, kriitiline probleem | 14 päeva hinnangust |
| Parandus või leevendus, muud kinnitatud probleemid | 90 päeva hinnangust |

Aruanne, mis vajab rohkem aega, saab selgituse ja uue kuupäeva.

## Koordineeritud avalikustamine

Üksikasjad avaldatakse koos parandusega, tavaliselt 90 päeva jooksul esimesest hinnangust. Teataja, kes soovib varasemat või hilisemat avaldamist, nimetab kuupäeva ja mõlemad pooled lepivad ühes kokku. Haavatavust, mida juba looduses ära kasutatakse, käsitletakse intsidendina ([Turvaintsidentidele reageerimine](/et/docs/security-incident-response)).

## Tunnustus

Kinnitatud aruanne tunnustatakse väljalasketeatistes või nõuandes teataja valitud nime või kasutajanime all. Rediacc ei käita tasulist vigade avastamise programmi.

## Seotud

- [Turvaintsidentidele reageerimine](/et/docs/security-incident-response)
- [Konto turvalisus ja API ülevaade](/et/docs/account-security)
