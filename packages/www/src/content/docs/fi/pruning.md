---
title: "Siivous"
description: "Poista orvot tietovaraston jäänteet, tuntemattomat säilöjen levykuvat ja paikallisen konfiguraation jäämät, niin levytilaa vapautuu ja tilatiedot pysyvät johdonmukaisina."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: fi
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Siivous

Siivous poistaa tilatiedot, jotka eivät enää vastaa mitään olemassa olevaa resurssia. Kaksi komentoa kattaa kaksi aluetta, ja kumpaakin voi ajaa ilman toista. Molemmat tekevät muutokset oletuksena, joten aja ensin `--dry-run`. Koeajo ei kirjoita mitään, ei koneelle eikä konfiguraatioon.

| Komento | Siivoaa |
|---|---|
| `rdc machine prune <machine>` | Koneen tietovaraston jäänteet ja haluttaessa orvot tai tuntemattomat säilöjen levykuvat |
| `rdc config prune` | Paikallisen konfiguraation jäämät: varmennevälimuisti, vanhentuneet arkistot, roikkuvat viittaukset |

Lohkovarastossa olevia tilannevedoksia ei siivota tässä. Palvelin poistaa ne [säilytyskäytännön](/fi/docs/backup-restore-retention) mukaan. Jos haluat vapauttaa tilaa käytössä olevien säilöjen sisällä, käytä komentoa [`rdc repo trim`](/fi/docs/repositories-storage#reclaim-space-with-trim).

## Koneen siivous

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Perusajo siivoaa sen, mitä poistetut säilöt jättävät jälkeensä: tyhjät liitoshakemistot, vanhentuneet lukkotiedostot, keskeytettyjen varmuuskopioajojen tilannevedokset, orvot VS Code -hiekkalaatikot, orvot palomuuriketjut ja SSH:n orvot `authorized_keys`-merkinnät säilöiltä, jotka eivät enää ole käytössä. Jotkin luokat paljastavat toisia, joten toinen ajo siivoaa myös ne. Kun tietovarasto on puhdas, koeajo päättyy riviin `No orphaned resources found. Datastore is clean.`

### Säilöjen levykuvien poistaminen

Kaksi erikseen valittavaa valitsinta poistaa myös säilöjen levykuvia. Molemmat tarkistavat ensin: koneelle liitetty tai käynnissä oleva säilö ilmoitetaan ja ohitetaan, ja `--force-delete-mounted` ohittaa tämän suojan.

- `--orphaned-repos` on karkea. Se poistaa jokaisen levykuvan, jota mikään hakemiston `~/.config/rediacc/` konfiguraatiotiedosto ei nimeä, myös muilla työkaluilla tehdyt haaraumat.
- `--prune-unknown` on tarkka ja oikea valinta tavalliseen siivoukseen. Se poistaa vain ne levykuvat, joita ei ole missään noista konfiguraatiotiedostoista ja joilla ei ole haaraumamerkintää koneen tilapeilissä.

Konfiguraatiossa nimettyä levykuvaa ei koskaan poisteta, eikä myöskään levykuvaa, josta konfiguroitu haarauma on peräisin. Jos haluat poistaa tällaisen emosäilön levykuvan, poista ensin sen haaraumat: ajo nimeää ne. Poistetun säilön levykuva poistetaan vain siltä koneelta, jolla säilö poistettiin. Muulla koneella se jää paikalleen, sanoivatpa `--force` tai `--grace-days` mitä tahansa, ja ajo nimeää komennon, joka poistaa sen siellä: `rdc repo admin orphan delete <guid>@<machine>`. Sama koskee tilannetta, jossa arkistoitu merkintä ei kerro, missä säilö poistettiin. `--force` vain päättää arkistoitujen levykuvien lisäajan. Se ei ohita yhtään kysymystä. Tilipalvelimelle tallennetusta konfiguraatiosta luetaan sekä palvelimen kopio että paikallinen tiedosto, joten myös paikallinen muutos, jota ei ole vielä lähetetty, otetaan huomioon. Jos konfiguraatiota ei voi lukea, ajo hylätään myös `--force`-valitsimella, ja komento päättyy nollasta poikkeavaan koodiin.

Juuri ennen jokaista poistoa kone ja kaikki konfiguraatiot luetaan uudelleen. Levykuva, joka on sillä välin liitetty, palautettu tai rekisteröity, ohitetaan, ja ajo kertoo syyn. Jos jotakin konfiguraatiota ei enää voi lukea kesken ajon, ajo pysähtyy, raportoi mitä se poisti ja mitä jätti, myös JSON-muodossa, ja päättyy koodiin 1.

Verkkokonsolissa ja `rdc serve` -komennon kautta ajo lukee vain yhden konfiguraation. Se luettelee levykuvat, jotka kyseinen konfiguraatio on itse arkistoinut, eikä poista yhtään. Poista ne ajamalla komento `rdc`:llä tietokoneella.

### Poista tuntemattomat levykuvat valitsimella `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Ennen tilapeilin olemassaoloa luodut säilöt, joita ei ole sen jälkeen liitetty uudelleen, näkyvät komennossa `rdc repo list -m` tilassa `unknown`, olivatpa ne mitä tahansa. Tarkista koeajon tulos ennen poistamista.

Haarauman käynnistäminen komennolla `rdc repo up` kirjaa, että kyseessä on haarauma, eikä `--prune-unknown` koskaan poista kirjattua haaraumaa. Vain säilö, jonka jokin konfiguraatio nimeää, voidaan käynnistää näin. Alkuperäistä säilöä suojaa vain konfiguraatio, jonka tämä tietokone pystyy lukemaan. Kun luettelossa oleva levykuva kuuluu toisella tietokoneella olevaan konfiguraatioon, älä aja komentoa täällä ilman valitsinta `--dry-run`: ajo voi poistaa kyseisen levykuvan.

Ajo luettelee jokaisen levykuvan GUID-tunnuksen, koon ja iän sekä lukemansa konfiguraatiot. Muiden tietokoneiden konfiguraatiot eivät ole niiden joukossa, joten luettelossa voi olla levykuva, jota jokin niistä käyttää.

### Poista se, mitä push-siirrot ovat säilyttäneet

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Push toiselle koneelle jättää levykuvasta kopion molemmille koneille, jotta seuraava push lähettää vain erot. `--push-bases` luettelee nämä kopiot eikä poista mitään muuta. Vain varmasti tällainen kopio poistetaan: koneella tai jossakin konfiguraatiossa on merkintä kyseisestä pushista. Kopio, jonka joku on avannut sovelluksena, jää paikalleen, samoin kaikki, mistä ajo ei ole varma. Se luettelee ensin vapautuvan tilan ja kysyy. Näiden sovellusten seuraava push lähettää koko levykuvan kerran. Tekoäly ja verkkokonsolissa tehty ajo saavat vain luettelon. Poistettu säilö vie kopionsa mukanaan molemmilta koneilta ja kertoo, mitkä jokin kone on säilyttänyt. Ne poistaa myöhemmin `--push-bases`.

## Konfiguraation siivous

`rdc config prune` käsittelee vain paikallista konfiguraatiotiedostoa, ilman SSH:ta. Se siivoaa kolme ryhmää:

1. **Varmennevälimuistin merkinnät**, joiden säilöä, konetta tai GUID-tunnusta ei enää ole konfiguraatiossa.
2. **Vanhentuneet arkistoidut säilöt**, jotka on poistettu yli 90 päivää sitten, kun konfiguraation toisella merkinnällä on sama levyavain. Merkintä, jossa on levyavaimen ainoa kopio, säilyy, olipa se kuinka vanha tahansa, ja komento nimeää sen. Nuoremmat merkinnät ilmoitetaan jäljellä olevine päivineen.
3. **Roikkuvat viittaukset**: kone, joka on sidottu strategiaan, jota ei enää ole, ja strategiasuodattimet, jotka nimeävät säilön, jota ei enää ole. Varmuuskopiointistrategian `--include`-luettelossa oleva säilö poistetaan luettelosta vain, jos säilö on poistettu, tai kysymyksen jälkeen, koska uudelleen nimetty sovellus menettäisi varmuuskopionsa. Kun sen uusi nimi on varma, luettelo päivittyy sen mukaan. Luettelon viimeinen nimi jää aina, koska tyhjä luettelo tarkoittaa kaikkia alkuperäisiä.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Valitsin | Vaikutus |
|------|--------|
| `--purge-archived` | Poistaa jokaisen arkistoidun säilön levyavaimineen iästä riippumatta. Näiden säilöjen varmuuskopioita ei sen jälkeen voi enää avata. Komento luettelee jokaisen, merkitsee avaimen ainoat kopiot ja pyytää ihmistä kirjoittamaan merkintöjen lukumäärän. Agenteilta toiminto evätään |
| `--orphan-repos` | Siirtää arkistoon säilömerkinnät, joita ei ole sijoitettu millekään koneelle. Jokainen säilyttää levyavaimensa ja säilön salaisuudet. Tekoäly tekee tämän vain ihmisen hyväksynnällä. Aja ensin `rdc config reconcile` |
| `--gone-machine-repos` | Arkistoi merkinnät, jotka on sijoitettu koneelle, jota ei enää ole konfiguraatiossa. Valitsee vain tämän ryhmän |

Aktiivisiin resursseihin, tunnistetietoihin, tililohkoon ja tunnettuihin isäntiin ei koskaan kosketa.

## Turvallisuus

- **Useita konfiguraatioita.** Molemmat valitsimet lukevat jokaisen tietokoneella olevan konfiguraatiotiedoston, joten tiedostossa `production.json` oleva säilö säilyy, kun siivous ajetaan konfiguraatiolla `staging.json`. Vanhentunut konfiguraatio ei anna tätä suojaa.
- **Arkistoidut merkinnät.** Valitsimella `--archive-config` poistetun säilön voi palauttaa komennolla `rdc repo admin archive restore <guid>`. 90 päivän jälkeen molemmat siivouskomennot poistavat merkinnän, paitsi jos siinä on sen levyavaimen ainoa kopio. Tällainen merkintä poistuu vain, kun ihminen poistaa sen pysyvästi komennolla `rdc repo admin archive purge <guid>`.
- **Levykuvien lisäaika.** Kumpikin valitsin jättää arkistoidun säilön levykuvan sille koneelle, jolla säilö poistettiin, 7 päiväksi, ellei `--force`-valitsinta anneta. `--grace-days` menee asetuksen `defaults.pruneGraceDays` edelle, ja se puolestaan arvon 7 edelle. Aseta oletus komennolla `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Se ei lyhennä 90 päivän aikaa. Jos tietokoneen ja koneen kellot poikkeavat toisistaan, aikaisempi aika ratkaisee.
- **Kokonaiset koneet ja tietovarastot.** `rdc machine deprovision` ja `rdc datastore delete` hylätään, jos nykyinen konfiguraatio ei nimeä jotakin sisällä olevaa levykuvaa, jos poistettu sovellus on yhä säilytettynä siellä tai jos levykuvia ei voi luetella. `--force` ei muuta tätä. Kone, jota ei enää ole tai joka ei enää vastaa, poistetaan konfiguraatiosta komennolla `rdc machine remove`, joka ei tuhoa mitään.

## Aiheeseen liittyvää

- [Säilytys ja tallennustila](/fi/docs/backup-restore-retention)
- [Säilöt](/fi/docs/repositories)
- [Varmuuskopion lataaminen](/fi/docs/backup-download)
