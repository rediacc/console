---
title: "Tarkistuspisteet ja historia"
description: "Mitä tarkistuspiste tallentaa, miten historiaa ja muutoksia luetaan, miten palataan taaksepäin uudella kopiolla ja paljonko kukin tarkistuspiste kuluttaa paketistasi."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: fi
sourceHash: "895d77c23b59d58b"
---

# Tarkistuspisteet ja historia

**Tarkistuspiste** (checkpoint) on koko säilön tallennettu tila: sovellus, sen tietokanta ja sen tiedostot yhdessä. `rdc repo commit` ottaa sellaisen hetkessä säilön koosta riippumatta, koska tarkistuspiste jakaa kaiken muuttumattoman tiedon työkopion kanssa. Tarkistuspisteet antavat ylläpitäjälle tai tämän puolesta työskentelevälle tekoälyagentille luettavan historian, tavan nähdä, mikä muuttui, ja turvallisen tavan palata taaksepäin.

## Mikä tarkistuspiste on

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Työkopion täytyy olla liitettynä, ja se voi olla käynnissä. Tarkistuspisteeseen kirjataan viesti, tekijä, aika ja edellinen tarkistuspiste, joten tarkistuspisteistä muodostuu historia. Työkopio jatkaa toimintaansa muuttumattomana. Komento tulostaa tarkistuspisteen GUID:n ja kirjaa paikalliseen konfiguraatioon, missä tarkistuspiste sijaitsee.

Tarkistuspiste on vain luku -muotoinen. Sitä ei voi liittää eikä käynnistää, eikä mikään voi muuttaa sitä jälkikäteen. Siksi siihen voi palata luotettavasti. Jos haluat käynnistää tai muokata tarkistuspistettä, ota se uuteen kopioon (katso [Paluu taaksepäin](#go-back)).

## Kaatumisen suhteen eheä tila

Käynnissä olevan sovelluksen tarkistuspiste on kaatumisen suhteen eheä: se sisältää sen, mitä äkillinen sähkökatko jättäisi levylle. Tietokannat, joissa on päiväkirja tai write-ahead-loki (PostgreSQL, MySQL, SQLite ja useimmat muut), toipuvat tästä tilasta seuraavan käynnistyksen yhteydessä, kuten sähkökatkon jälkeen. Kirjoitukset, jotka ovat vielä sovelluksen muistissa, eivät ole tarkistuspisteessä. Jos haluat tilan, jossa mikään ei ole kesken, pysäytä sovellus komennolla `rdc repo down` ennen tallentamista.

## Historian lukeminen

```bash
rdc repo log my-app:work
```

`log` luetteloi työkopion taustalla olevat tarkistuspisteet uusimmasta alkaen viesteineen, tekijöineen ja aikoineen. Se lukee vain historiatietueet, joten se ei avaa mitään ja pysyy nopeana, olipa tarkistuspisteitä kuinka monta tahansa.

## Muutosten tarkasteleminen

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` luetteloi tiedostot, jotka on lisätty, muokattu, poistettu tai nimetty uudelleen kahden toisiinsa liittyvän tilan välillä, esimerkiksi tarkistuspisteen ja työkopion tai kahden tarkistuspisteen välillä. Se toimii lukematta säilön tietosisältöä, joten sen vaatima työ riippuu muutoksen koosta eikä säilön koosta. `--content <path>` näyttää yhden tekstitiedoston erot riveittäin. Kaikki valitsimet ovat sivulla [rdc repo diff](/fi/docs/repo-diff).

## Paluu taaksepäin

Taaksepäin palaaminen ei koskaan korvaa mitään. `checkout` kopioi tarkistuspisteen **uuteen** kirjoitettavaan kopioon, ja työkopio ja kaikki tarkistuspisteet pysyvät ennallaan:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Ensimmäinen argumentti on työkopion haaran nimi (katso [Haarojen nimet](#branch-names)) tai ilman valitsinta `--from` tarkistuspisteen koko GUID sellaisena kuin `rdc repo commit` ja `rdc repo log` tulostavat sen. Muodossa `<guid>@<machine>` kirjoitettuna se nimeää myös koneen, jolla tarkistuspiste on. Käynnistä uusi kopio, tarkista se ja säilytä tai poista se. Kun sen pitää korvata tuotanto, `rdc repo promote my-app:rollback-test` tekee siitä tuotantosäilön. Ylentäminen (promote) on tuhoava toiminto, koska se korvaa tuotannon sisällön. Se muuttaa siis alkuperäistä säilöä ja pyytää aina hyväksynnän, eli pääsyavaimen kosketuksen, kun konfiguraatio on [konfiguraatiovarastossa](/fi/docs/config-storage).

## Yhdistäminen

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Yhdistäminen on tarkoituksella karkeaa. Ilman valitsinta `--resolve` kohde saa lähteen koko tilan. Valitsimilla `--resolve ours` ja `--resolve theirs` vain toisella puolella muuttuneet tiedostot tulevat kyseiseltä puolelta, ja molemmilla puolilla muuttuneet tiedostot otetaan kokonaisina valitsimen nimeämältä puolelta. Rivitason yhdistämistä tai ristiriitamerkintöjä ei ole. Katso [Yhdistäminen ja siivous](/fi/docs/repo-branching-merge).

## Siivous

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Mitään ei poisteta automaattisesti: säilytyskäytäntöä ei ole. Tarkistuspiste vie levytilaa vain sen jälkeen muuttuneen tiedon verran, mutta se kertyy, joten tallennustilan käyttö kasvaa jokaisen tarkistuspisteen myötä, kunnes `gc` suoritetaan. `gc` poistaa ne tarkistuspisteet, joihin yksikään haaran nimi tai `HEAD` ei johda, ja vain valitsimella `--apply`. Se ei koske siihen, minkä ylentäminen (promote) on korvannut, eli merkintöihin, joiden tunniste on `pre-promote-`.

## Haarojen nimet

```bash
rdc repo branch my-app:work --branch before-migration
```

Haaran nimi osoittaa työkopion uusimpaan tarkistuspisteeseen, joten `checkout` voi käyttää sitä GUID:n sijaan. Haarojen nimet, `HEAD` ja aiempien sijaintien kirjanpito ovat paikallisessa CLI:n konfiguraatiossa eivätkä koneella. Sama jako on gitissä objektien ja viittausten välillä. Kun tarkistuspiste lähetetään toiselle koneelle, mukana lähtee tarkistuspiste, ei sen haarojen nimiä.

## Tekoälyagenteille

[MCP-palvelin](/fi/docs/ai-agents-mcp) tarjoaa samat toiminnot työkaluina: `repo_commit`, `repo_log`, `repo_diff` ja `repo_checkout`. Agentti voi ottaa tarkistuspisteen ennen riskialtista vaihetta, lukea, mitä sen työ muutti, ja aloittaa alusta tarkistuspisteestä uudella kopiolla koskematta tuotantoon. Tuotantosäilön muuttaminen pysyy estettynä, ellei ihminen erikseen salli sitä; katso [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety).

## Mitä tarkistuspiste maksaa

Jokainen tarkistuspiste on uusi säilö, jolla on oma lisenssi, ja samoin jokainen checkout.

- **Tilin kanssa** (Free-tili tai maksullinen paketti) jokainen tarkistuspiste ja jokainen checkout käyttää yhden palvelinpystytyksen paketin kuukausikiintiöstä. Kuukausittaiset pystytykset on lueteltu [pakettien rajoissa](/fi/docs/subscription-licensing). Yksi tarkistuspiste käyttää tasan yhden pystytyksen, eikä sen lisenssin uusiminen myöhemmin käytä yhtään.
- **Tarkistuspisteitä ei lasketa säilöjen rajaan.** Raja laskee vain alkuperäiset säilöt, joten pitkä historia ei koskaan vie pakettia rajan yli.
- **Ilman tiliä** (maksuton lisenssi) jokainen tarkistuspiste ja jokainen checkout käyttää yhden niistä 3 maksuttomasta lisenssistä, jotka koneella voi olla kerrallaan. Kukin on voimassa 48 tuntia.

Tarve ottaa tarkistuspisteitä usein on yksi syy siirtyä maksulliseen pakettiin: suurempi pystytyskiintiö riittää usein otettaviin tarkistuspisteisiin, esimerkiksi yhteen ennen jokaista agentin ajoa.

**Aiheeseen liittyvää:** [Gitin kaltainen haarautuminen](/fi/docs/repo-branching), [rdc repo diff](/fi/docs/repo-diff), [Haarojen opetusohjelma](/fi/docs/tutorial-branching), [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety).
