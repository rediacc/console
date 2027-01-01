---
title: "Commitien yhdistäminen ja siivous"
description: "Yhdistä haarauma tai commit toiseen muuttamatta käytössä olevaa säilöä, kerää sitten saavuttamattomat commitit ja tarkista viittaukset."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: fi
sourceHash: "825a40ffd0b50bf9"
---

# Commitien yhdistäminen ja siivous

`rdc repo merge` tuo lähdecommitin tai lähdehaarauman kohteena olevaan työhaaraumaan. Tulos rakennetaan kopioon ja vaihdetaan paikalleen, joten keskeytynyt yhdistäminen jättää alkuperäisen kohteen ehjäksi. `rdc repo gc` ja `rdc repo admin fsck` pitävät commit-varaston siistinä. Commitien ja haarojen taustalla oleva malli kuvataan sivulla [Gitin kaltainen haarautuminen](/fi/docs/repo-branching).

## Yhdistäminen

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Valitsin | Kuvaus |
|---|---|
| `--from <source>` | Lähdecommit tai lähdehaarauma. Pakollinen |
| `--force` | Sammuttaa ensin liitetyn tai käynnissä olevan kohteen ja yhdistää sitten. Ilman sitä tällainen kohde hylätään |
| `--resolve <ours\|theirs>` | Tiedostokohtainen kolmisuuntainen yhdistäminen. Molemmilla puolilla muuttuneista tiedostoista säilytetään kohteen versio (`ours`) tai otetaan lähteen versio (`theirs`) |
| `--base <guid>` | Kolmisuuntaisen yhdistämisen yhteinen esi-isä. Oletuksena lähdecommitin emo tai kohteen nykyinen commit |

Ilman valitsinta `--resolve` yhdistäminen ottaa koko lähdelevykuvan, joten kohteesta tulee lähde. Valitsimella `--resolve` vain toisella puolella muuttuneet tiedostot otetaan siltä puolelta, ja molemmilla puolilla muuttuneet noudattavat valitsinta. Ristiriitaiset polut ilmoitetaan:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Ristiriidat ratkaistaan kokonaisina tiedostoina. Tulos ei sisällä rivitason lohkoja eikä ristiriitamerkintöjä.

## Saavuttamattomien commitien kerääminen

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Commit on saavutettavissa, kun jonkin haaran kärki tai `HEAD` johtaa siihen emoketjun kautta. `gc` luettelee koneella olevat commitit, joihin mikään viittaus ei yllä, ja poistaa ne vain valitsimella `--apply`. Liitettyä commitia tai työhaaraumaa ei koskaan kerätä. Ei myöskään tietoja, jotka ylentäminen (promote) on korvannut: `gc` luettelee nämä `pre-promote-`-merkinnät erikseen, ja `rdc repo delete <name>:pre-promote-<date>` poistaa sellaisen, jota ei enää tarvita. Kirjoita aina kaksoispisteen jälkeinen osa: ilman sitä nimi tarkoittaa itse sovellusta. Tällöin komento hylätään niin kauan kuin konfiguraatiossa on sovelluksen haarauma, ja muussa tapauksessa se poistaa sovelluksen.

## Viittausten tarkistaminen

```bash
rdc repo admin fsck -m server-1
```

`fsck` vain lukee. Se ilmoittaa roikkuvat viittaukset (haara tai `HEAD` osoittaa commitiin, jota ei ole koneella) ja orvot commitit (commitit, joihin mikään viittaus ei yllä). Kun haluat poistaa orvot commitit, katso ensin komennon `rdc repo gc -m server-1` esikatselu ja lisää vasta sitten `--apply`.

## Aiheeseen liittyvää

- [Gitin kaltainen haarautuminen](/fi/docs/repo-branching)
- [rdc repo diff](/fi/docs/repo-diff)
