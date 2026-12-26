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
sourceHash: "43077971f9f377e3"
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

Oletuksena lähdekoneen levykuvat poistetaan, kun siirto on onnistunut. Jos haluat säilyttää ne, käytä valitsinta `--keep-source`.

![Säilön live-migraatio](/img/repo-migrate-flow.svg)

## Valitsimet

| Valitsin | Kuvaus |
|---|---|
| `--to <place>` | Kohdekone tai -klusteri |
| `--provision <provider>` | Luo kohde ensin pilvipalveluntarjoajalta, esimerkiksi `hetzner` tai `linode` |
| `--checkpoint` | Ei toistaiseksi hyväksytä. Sovellus käynnistyy kohteessa alusta omalta levyltään |
| `--bwlimit <limit>` | Siirtonopeuden yläraja, esimerkiksi `12.5M`, `12Mi` tai `100Mbps` |
| `--skip-dns` | Jätä DNS-tietueet ennalleen |
| `--keep-source` | Säilytä lähteen levykuvat onnistuneen siirron jälkeen |
| `--delta-base <guid>`, `--strategy <strategy>` | Vaihdon erotuksen lisäasetukset. Katso [erotussiirto](/fi/docs/repo-branching-delta) |

## Push vai migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Toiminto | Kopiointi | Siirto |
| Lähde jälkeenpäin | Ennallaan | Poistetaan, ellei `--keep-source` |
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
