---
title: "nginx2root ja PHP RCE-d: tootmisserveri paikamine ühe õhtuga, fork enne"
description: "Kaks kriitilist turvaväljalaset kahe päeva jooksul. 43 konteinerist olid tõeliselt avatud 6. Riskantset uuendust prooviti esmalt päris andmetega koopial ja tootmine paigati samal õhtul."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - nginx
  - php
  - case-study
featured: true
language: et
audience: "Meeskonnad, kes käitavad oma veebirakendusi ja peavad kriitilise CVE saabudes kiiresti paikama"
readerProblem: "Kriitiline turvateade teeb igast konteinerist hädaolukorra ja kõige riskantsemat uuendust tuleb testida andmetel, mida keegi ei saa endale lubada katki teha."
benefit: "Paika kõigepealt tõeliselt avatud konteinerid ja proovi riskantset uuendust tootmise täielikul koopial, enne kui tootmine muutub."
proofSource:
  - packages/www/src/content/blog/en/patching-nginx2root-and-php-fork-first.md
  - packages/www/src/content/docs/en/repositories-storage.md
  - packages/www/src/content/docs/en/tutorial-forking.mdx
sourceHash: "36e9d58066f15650"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Lühidalt.** Kui nginx ja PHP väljastasid samal nädalal kriitilised parandused, seisis oma veebirakendusi käitav meeskond silmitsi 43 konteineri ja ühe õhtuga. Haavatavate ja avatute eristamine vähendas hädaolukorra 6 konteinerini, kõige riskantsemat uuendust prooviti esmalt tootmise täielikul koopial ja kõik paigati samal õhtul ilma andmekaota.
>
> - **43 konteinerit** kontrolliti minutitega, küsides igaühelt, mida see käitab.
> - **13** käitasid vana versiooni. Ründajale olid ligipääsetavad ainult **6**.
> - Kõige riskantsem uuendus, kaheksa väljalaske jagu andmebaasimigratsioone, käis esmalt **päris andmetega koopial**.
> - Allalaadimise keskel täis saanud ketast suurendati töö käigus **3,9 sekundiga**, samal ajal kui rakendus teenindas edasi.

## Probleem

18. novembril väljastas nginx parandused **nginx2rooti** (CVE-2026-123007 ja neli sarnast koodi kaugkäivitamise viga) jaoks. Peamine viga asub HTTP/2 voojuhtimises, saab CVSS 4.0 järgi 9,2 punkti ja mõjutab nginxi versioone 1.9.5 kuni 1.31.8, kui HTTP/2 on sisse lülitatud. Teised vajavad HTTP/3-e puhverserveri taga, meilipuhverserverit või resolverit koos `mirror`-iga. Avalik kontseptsioonitõend ilmus samal päeval.

19. novembril väljastas PHP versioonid 8.5.13, 8.4.28, 8.3.37 ja 8.2.36. Halvimad vead, seansihalduses ja ajavööndi vahemälus, võivad lõppeda koodi käivitamisega. Teine rühm mõjutab ainult PHP-FPM-i.

Kaks turvateadet kahe päeva jooksul paljude rakendustega serveris on tuttav lõks. Iga nginxi või PHP-ga konteiner näeb välja nagu hädaolukord ja uuendus, mis kannab kõige rohkem riski, on just see, mille testimiseks on kõige vähem aega.

## Mis muutub

- **Sorteerimine avatuse, mitte versiooni järgi.** Haavatav tähendab, et koodis on viga. Avatud tähendab, et ründaja ulatub selleni. Tänaõhtune töö on ainult avatud konteinerid.
- **Proovijooks päris andmetel.** Fork on rakenduse täielik koopia koos andmetega, tehtud sekunditega ja tootmisest isoleeritud. Riskantne uuendus käib kõigepealt seal; tootmine näeb ainult samme, mis juba töötasid.
- **Tagasipöördumispunkt enne iga muudatust.** Vahetult enne uuendust tehtud fork on tee tagasi, kui uuendus läheb valesti.

## Kuidas see välja näeb

### 1. Küsi igalt konteinerilt, mida see käitab

Tõmmise sildid ei ütle, milline PHP sees on, ja distributsiooni pakett võib näidata sama nginxi versiooni enne ja pärast turvaparandust. Seega küsiti otse igalt töötavalt konteinerilt, üks hoidla korraga:

```bash
rdc term connect orders -c 'for c in $(docker ps --format "{{.Names}}"); do
  echo "$c: $(docker exec "$c" sh -c "nginx -v 2>&1; php -v 2>/dev/null | head -1")"
done'
```

![Triage funnel: 43 containers, 13 with nginx or PHP, 13 on an old version, 6 exposed](/img/blog-cve-triage-funnel.svg)

13 konteineris oli nginx või PHP ja kõik 13 olid parandusest vanemad. See nägi välja nagu 13 hädaolukorda.

### 2. Erista haavatav avatust

![Traffic path: visitors use HTTPS and HTTP/2 to the reverse proxy, which forwards plain HTTP/1.1 to each app](/img/blog-cve-traffic-path.svg)

Rakenduste ees olev pöördpuhverserver lõpetab TLS-i ja HTTP/2 ning räägib iga rakendusega tavalise HTTP/1.1 kaudu. Rakenduste sees olevates nginxi seadistustes polnud HTTP/2-te, HTTP/3-e, `mirror`-it ega meilipuhverserverit, nii et nginx2rootil polnud sisseteed. Need konteinerid liikusid kategooriasse „paika sel nädalal".

PHP vead sõidavad tavaliste veebipäringute sees. Kolm avalikku veebirakendust käitasid PHP-d Apache moodulina, olid internetile avatud ja jäid ühe paikväljalaske võrra maha. Nende 6 konteinerit läksid esimesena. Kuna ükski neist ei kasutanud PHP-FPM-i, ei kehtinud ainult FPM-i puudutavad vead.

### 3. Leia ametlik parandus

Veebiartiklid ei olnud ühel meelel, millised tõmmised on parandatud. Register lahendab selle: ametlikud PHP-põhised tõmmised salvestavad `PHP_VERSION` oma tõmmise konfiguratsiooni, mida saab lugeda tõmmist alla laadimata. Paranduse puhul, mis tarnitakse distributsiooni paketina, on ainus usaldusväärne vastus paketi järk tõmmise sees (`dpkg-query -W nginx`), sest versioonistring ei muutu.

### 4. Proovi riskantset uuendust forgil

Väikesed paikväljalasked olid madala riskiga. Üks rakendus, raamatupidamissüsteem `accounting`, vajas kaheksa väljalaske pikkust hüpet andmebaasimigratsioonidega päris finantsandmetel. See sai proovijooksu:

![Fork-first rollout: rollback point, test fork, upgrade and check, then production](/img/blog-cve-fork-first-rollout.svg)

```bash
rdc repo fork accounting --tag cve-test
rdc repo up accounting:cve-test --no-start   # mount only, start nothing yet
```

Enne forgi käivitamist lülitati compose-failis välja selle ajastaja ja tööjärjekorrad, et päris andmete koopia ei saaks päris klientidele päris e-kirju saata. Seejärel tegi fork läbi kogu uuenduse: migratsioonid lõppesid puhtalt, tervisekontrolli otspunkt vastas ja sisselogimisleht laadis forgi enda URL-il. Selgus ka, et uus tõmmis kandis parandatud nginxi paketti, mis oli ainus küsimus, millele väljalaskemärkmed vastata ei osanud.

Kui tõmmis oleks endiselt kandnud vana paketti, oli plaan kustutada fork ja oodata järgmist järku, ilma et tootmist oleks kunagi taaskäivitatud uuenduse pärast, mis ei parandanud midagi.

### 5. Tootmine, üks rakendus korraga

Iga rakendus järgis sama rutiini: forgi tagasipöördumispunkt, kinnita täpne parandatud silt, tõmba, juuruta käsuga `rdc repo up <app> -y`, käivita rakenduse enda uuendussamm ning kontrolli seejärel seest (versioonid, migratsioonid) ja väljast (avalik URL).

Kui ühe tõmmise allalaadimine ebaõnnestus veaga `no space left on device`, suurendati hoidlat, samal ajal kui rakendus teenindas edasi:

```bash
rdc repo expand website --size 12G
# Repository expanded (3.9s)
```

## Tõendid

Mõõdetud meie enda tootmisserveris 20. novembril:

| Mõõdik | Tulemus |
|---|---|
| Kontrollitud konteinerid | 43 |
| Vana nginxi või PHP-ga | 13 |
| Tegelikult avatud | 6 |
| Samal õhtul paigatud rakendused | 4 |
| Aeg, kuni iga rakenduse konteinerid olid taas üleval | 6 kuni 66 s |
| Hoidla suurendamine töö käigus, 8 GB-lt 12 GB-le | 3,9 s |
| Konteinerid, mis töötasid pärast ilma ebaõnnestunud tervisekontrollita | 43 / 43 |

Kogu tööd, turvateadete lugemisest viimase kontrollini, juhtis AI agent (Claude Code), mis töötas `rdc` kaudu ja mille tootmisligipääsu andis operaator enne seansi algust. Agent katsetas koopiatel; tootmine nägi ainult samme, mis olid juba töötanud.

## Piirid

- **Tagasipöördumispunkte ei testitud kunagi.** Iga uuendus töötas, nii et enne iga muudatust tehtud forke ei taastatud kunagi. Tagasipöördumine, mida pole kunagi proovitud, on plaan, mitte garantii.
- **Töötavate rakenduste koopiad on krahhikindlad.** Rakenduse töötamise ajal tehtud fork hoiab sama olekut nagu pärast voolukatkestust. Andmebaasid taastuvad sellest, aga eelnev puhas seiskamine annab puhtama koopia.
- **Fork proovib tarkvara, mitte tuuma.** Forgid jagavad hosti tuuma, nii et tuuma või operatsioonisüsteemi uuendust sel viisil testida ei saa.
- **Sorteerimine sõltub võrguteest.** Otsus „ei ole avatud" pidas, sest HTTP/2 peatus puhverserveris. Teistsugune seadistus vajab oma kontrolli.
- **Ujuvad sildid peidavad vananenud tõmmiseid.** `docker compose up -d` ei tõmba tõmmist, mis tal juba olemas on, nii et ujuv silt võib osutada parandusele, samal ajal kui server hoiab vana. Täpsete siltide kinnitamine teeb töötava versiooni nähtavaks.

## Järgmine samm

Fork-enne-rutiin algab [forkimise õpetusest](/et/docs/tutorial-forking): üks fork, üks uuendus, üks võrdlus.
