---
title: "Gitin kaltainen haarautuminen"
description: "Käsittele haaraumia kuin git-committeja: jäädytä haarauma muuttumattomaksi commitiksi, nimeä haarat, ota commitit kirjoitettaviin haaraumiin ja selaa historiaa."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: fi
sourceHash: "bc3cbc366cf18cbc"
---

# Gitin kaltainen haarautuminen

Rediacc muuttaa välittömät haaraumat gitin kaltaiseksi historiaksi. **Commit** on jäädytetty, tavulleen muuttumaton haarauma, jonka liittäminen evätään. **Haara** on nimi, joka osoittaa commitiin. `rdc repo checkout` muuttaa commitin takaisin kirjoitettavaksi haaraumaksi, ja `rdc repo merge` yhdistää kaksi historialinjaa.

Kone säilyttää commitit. Paikallinen CLI-konfiguraatio säilyttää haarojen nimet, `HEAD`-osoittimen ja reflogin, mikä vastaa gitin jakoa objekteihin ja viittauksiin.

## Milloin sitä käytetään

- Jäädytä säilyttämisen arvoinen haarauma, esimerkiksi tekoälyagentin tuotannon haaraumassa tekemän ajon tulos, ja nimeä se.
- Tee commit ennen riskialtista migraatiota, niin saat palautuspisteen, joka ei voi muuttua.
- Vertaa mitä tahansa kahta committia komennolla [`rdc repo diff`](/fi/docs/repo-diff).
- Yhdistä tarkastettu työlinja takaisin komennolla [`rdc repo merge`](/fi/docs/repo-branching-merge).

Kertakäyttöiseen kopioon riittää tavallinen `rdc repo fork`. Commiteista on hyötyä, kun tila kannattaa nimetä tai toimittaa eteenpäin.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Haarauman on oltava liitettynä. Commit tallentaa viestin, tekijän, ajan ja edeltäjän, ja työhaarauma jatkaa ennallaan. Muuttumattoman säilön committaaminen evätään: ota se ensin kirjoitettavaan haaraumaan.

## Haara

```bash
rdc repo branch my-app:work --branch staging
```

Tämä vain tallentaa nimen paikalliseen konfiguraatioon. Haaraumassa on oltava vähintään yksi commit.

## Commitin ottaminen käyttöön

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Ensimmäinen muoto ottaa käyttöön commitin sen koko GUID:n perusteella, jonka `rdc repo commit` tulostaa. Lyhennettyä GUID:ia ei löydetä. Valitsimen `--from` kanssa ensimmäinen argumentti on kyseisen työhaarauman haaran nimi. Checkout on lähes välitön säilön koosta riippumatta.

## Historian selaaminen

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` lukee commit-hetkellä tallennetun edeltäjäketjun liittämättä mitään, uusin ensin. JSON-tuloksessa on `success`, `start` ja `entries`-taulukko. Jokaisessa merkinnässä on `guid`, `parent`, `immutable` sekä, kun ne on asetettu, `message`, `author` ja `committed_at`.

## Muuttumattomat haaraumat

`rdc repo fork --immutable` luo jäädytetyn haarauman yhdessä vaiheessa ilman erillistä committia. Siitä on hyötyä pohjana, jonka on oltava identtinen kahdella koneella [erotussiirtoa](/fi/docs/repo-branching-delta) varten.

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Rajoitukset

- Haarojen nimet, `HEAD` ja reflog ovat paikallisessa konfiguraatiossa, eivät koneella. Commitin lähettäminen toimittaa commitin, ei haaran nimeä.
- Committia ei voi liittää. Ota se käyttöön haaraumaan, jos haluat ajaa tai muokata sitä.
- Historia on yksi edeltäjäketju. `log` pysähtyy committiin, jonka metatiedot puuttuvat kyselyn kohteena olevalta koneelta.

## Aiheeseen liittyvää

- [Yhdistäminen ja siivous](/fi/docs/repo-branching-merge)
- [Erotussiirto push- ja pull-komennoilla](/fi/docs/repo-branching-delta)
- [rdc repo diff](/fi/docs/repo-diff)
- [Säilöt](/fi/docs/repositories)
- [Haarojen opetusohjelma](/fi/docs/tutorial-branching)
