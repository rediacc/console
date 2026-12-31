---
title: "Säilön siirtäminen"
description: "Siirrä säilö toiselle koneelle lyhyellä käyttökatkolla ja siivoa epäonnistuneiden toimintojen jäänteet."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: fi
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Säilön siirtäminen

`rdc repo migrate` siirtää säilön koneelta toiselle. Ensimmäinen kopio tehdään sovelluksen ollessa käynnissä. Sitten sovellus pysähtyy, ensimmäisen kopion jälkeen tehdyt muutokset siirretään perässä, ja sovellus käynnistyy uudella koneella. Käyttökatko koostuu sovelluksen sammutuksesta, tästä viimeisestä kopiosta ja käynnistyksestä uudella koneella ja kestää yleensä muutamasta sekunnista muutamaan minuuttiin.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Miten siirto etenee

1. **Esikopiointi.** Tiedot siirretään säilön ollessa edelleen käynnissä lähdekoneella.
2. **Vaihto.** Säilö pysäytetään lähdekoneella, viimeinen kierros synkronoi jäljellä olevat muutokset, ja säilö käynnistetään kohteessa.
3. **Ohjaus.** Reititys osoitetaan uuteen koneeseen ja DNS päivitetään, ellei anneta valitsinta `--skip-dns`.

Sovellus siirtyy yhdessä haaraumiensa kanssa. Ne kaikki kopioidaan ensin, niiden ollessa käynnissä. Sitten kukin pysähtyy, siirtyy ja käynnistyy erikseen, sovellus ensimmäisenä. Jos levy on salattu eikä konfiguraatiossa ole sen salasanaa, salasana kysytään ennen kuin mitään kopioidaan.

Molemmilla koneilla on oltava Rediaccin versio, joka tuntee tämän siirron. Jos jommallakummalla on vanhempi versio, mitään ei kopioida, ja komento nimeää päivitettävän koneen: `rdc machine setup <machine>`.

## Vanha levy

Vanha kone säilyttää jokaisen sovelluksen levyn vähintään 7 päivää sen jälkeen, kun sovellus on käynnistynyt uudella koneella. Levy säilyy pidempään, jos vanha kone on välillä sammutettuna, koska vain ne tunnit lasketaan, joina se on käynnissä. Mikään ei käynnisty siltä. `rdc repo deleted list` näyttää sen sekä ajankohdan, jolloin se aikaisintaan poistetaan. Valitsimella `--keep-source` se säilyy, kunnes ihminen poistaa sen päätteessä: `rdc repo delete my-app@server-1 --now`.

Jos haluat siirtää sovelluksen takaisin kaiken siirron jälkeen kirjoitetun datan kanssa, käytä samaa komentoa toiseen suuntaan. Se onnistuu heti. Niin kauan kuin vanha levy on olemassa, vain erot siirretään:

```bash
rdc repo migrate my-app --to server-1
```

Vanhaa levyä vain luetaan sitä varten. Se säilyttää oman poistoajankohtansa, joten vanhalla koneella on sen jälkeen sovelluksesta kaksi levyä: käytössä oleva ja vanhempi. `rdc repo deleted list` nimeää molemmat. Ihminen poistaa vanhemman päätteessä komennolla `rdc repo delete my-app@server-1 --old-disk`. Siihen asti sovellusta ei voi poistaa eikä siirtää uudelleen pois.

Jos haluat ottaa vanhan levyn käyttöön sellaisenaan, ilman siirron jälkeen kirjoitettua dataa, poista ensin sovellus uudelta koneelta, jotta uutta dataa ei koskaan kirjoiteta kahteen sen kappaleeseen, ja palauta sitten vanha levy:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Sovellus, jolla on haaraumia, nimetään poistokomennossa tunnisteensa (tag) kanssa, tässä `my-app:latest@server-2`.

## Kun siirto keskeytyy

Komento kertoo, missä sovellus ja kukin haarauma on: vanhalla koneella, uudella koneella vai pysäytettynä siinä välissä, data täydellisenä. Kunkin vieressä on komento, jolla jatketaan. Useimmiten se on sama `rdc repo migrate` uudelleen: se kysyy molemmilta koneilta ja jatkaa siitä, mihin siirto pysähtyi. `rdc repo status my-app` nimeää myös siirron, joka on yhä kesken, ja molemmat tavat edetä: komennon, joka vie sen loppuun, ja komennon, joka luopuu siitä.

Jos haluat luopua siirrosta, kun sovellus on vielä vanhalla koneella, anna sama kohde ja valitsin `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Sovellus pysyy paikallaan, ja kohteessa odottava kopio poistetaan. Komento kertoo myös, mitkä sovelluksesta ja sen haaraumista ovat käynnissä. Keskeytyvä siirto jättää pysäytetyksi sen, joka oli pysäytettynä ennen siirtoa. Heti keskeytyksen jälkeen kone voi vielä olla käynnistämässä sovellusta uudelleen: silloin komento pyytää ajamaan sen uudelleen muutaman minuutin kuluttua. Jos siirto on edennyt pidemmälle, luopuminen hylätään, ja ilmoitus nimeää komennon, joka vie siirron loppuun. `--abandon` toimii myös sovellukselle, joka on sillä välin poistettu vanhalta koneeltaan. Vain ihminen voi luopua tällaisesta siirrosta, ja vain niin kauan kuin vanha kone osoittaa, että sillä on yhä koko levy.

![Säilön live-migraatio](/img/repo-migrate-flow.svg)

## Valitsimet

| Valitsin | Kuvaus |
|---|---|
| `--to <place>` | Kohdekone tai -klusteri |
| `--provision <provider>` | Luo kohde ensin pilvipalveluntarjoajalta, esimerkiksi `hetzner` tai `linode` |
| `--checkpoint` | Ei hyväksytä tässä versiossa. Sovellus käynnistyy levyltään |
| `--bwlimit <limit>` | Siirtonopeuden yläraja, esimerkiksi `12.5M`, `12Mi` tai `100Mbps` |
| `--skip-dns` | Jätä DNS-tietueet ennalleen |
| `--keep-source` | Säilytä vanha levy, kunnes ihminen poistaa sen. Ilman tätä valitsinta se poistetaan aikaisintaan 7 päivän kuluttua |
| `--abandon` | Luovu keskeytyneestä siirrosta, kun sovellus on vielä vanhalla koneella |
| `--delta-base <guid>`, `--strategy <strategy>` | Vaihdon erotuksen lisäasetukset. Katso [erotussiirto](/fi/docs/repo-branching-delta) |

## Push vai migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Toiminto | Kopiointi | Siirto |
| Lähde jälkeenpäin | Ennallaan | Pysäytetty, ja sen levy säilytetään vähintään 7 päivää, tai valitsimella `--keep-source` kunnes ihminen poistaa sen |
| Käyttökatko | Ei ole | Lyhyt vaihto |
| DNS-päivitys | Ei | Kyllä, ellei `--skip-dns` |
| Tyypillinen käyttö | Varmuuskopio, testiklooni | Koneen vaihtaminen |

## Siivoa jäänteet

Säilöjen poistamisen tai epäonnistuneista toiminnoista toipumisen jälkeen voi jäädä orpoja liitoshakemistoja ja lukkotiedostoja. Esikatsele ensin ja poista ne sitten:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Vain resurssit, joille ei ole vastaavaa säilön levykuvaa, poistetaan, eikä liitoshakemistoja, jotka eivät ole tyhjiä, poisteta koskaan. Kaikki valitsimet kuvataan sivulla [Siivous](/fi/docs/pruning).

## Aiheeseen liittyvää

- [Säilöt](/fi/docs/repositories)
- [Live-migraation opetusohjelma](/fi/docs/tutorial-live-migration)
- [Siirto-opas](/fi/docs/migration)
