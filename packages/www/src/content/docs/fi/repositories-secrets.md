---
title: "Säilön salaisuudet"
description: "Vie käyttöönoton aikaiset tunnistetiedot kontteihin kirjoittamatta niitä säilön levykuvaan ja pidä ne poissa haaraumista."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: fi
sourceHash: "47d455188c6a13f1"
---

# Säilön salaisuudet

Säilökohtaiset salaisuudet ovat käyttöönoton aikaisia tunnistetietoja, jotka toimitetaan konteille kirjoittamatta niitä salattuun säilön levykuvaan. Ne säilytetään erillään säilön datasta, joten haarauma ei koskaan peri niitä. Haaraumalla on aluksi tyhjä salaisuusluettelo, eikä se voi toimia ulkoisissa palveluissa tuotannon identiteetillä.

Salaisuuksia voi vain kirjoittaa. `get` palauttaa SHA-256-tiivisteen, ei koskaan arvoa, yhtä lailla ihmisille ja agenteille. Unohtunut arvo haetaan salasanojen hallintaohjelmasta ja vaihdetaan.

Vaihe vaiheelta etenevä esimerkki asettamisesta, käyttöönotosta, todentamisesta ja vaihtamisesta on [salaisuuksien hallinnan opetusohjelmassa](/fi/docs/tutorial-managing-secrets).

## Hallitse salaisuuksia

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key DB_HOST --current postgres.internal
```

1. **Aseta** uusi avain valitsimella `--current ""`.
2. **Korvaa tai poista** olemassa oleva avain antamalla sen aiempi arvo valitsimessa `--current`.
3. **Vaihda** arvo tietämättä aiempaa antamalla sen sijaan `--rotate-secret`. Se kirjataan auditointilokiin vaihtona. `--current` ja `--rotate-secret` sulkevat toisensa pois.

`--value -` lukee arvon vakiosyötteestä, joten se ei päädy komentotulkin historiaan.

## Toimitustavat

| Tapa | Toimitus | Käyttökohde |
|---|---|---|
| `env` | Viedään ympäristömuuttujaksi `REDIACC_SECRET_<KEY>`, johon viitataan compose-tiedostossa muodossa `${REDIACC_SECRET_<KEY>}` | Yhteysmerkkijonot, jotka sovellus lukee jo ympäristöstä |
| `file` | Kirjoitetaan isäntäkoneella muistissa olevaan tiedostoon, liitetään compose-tiedoston `secrets:`-osion kautta ja luetaan polusta `/run/secrets/<name>` | Kaikki arkaluonteinen. Arvo ei näy `docker inspect` -tulosteessa eikä prosessin ympäristössä |

Compose-tiedosto, joka käyttää molempia:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Pienillä kirjaimilla kirjoitettu nimi (`stripe_live_key`) on tiedostonimi kontin sisällä. Isäntäpolun loppuosa isoilla kirjaimilla vastaa komennolle `secret set` annettua `--key`-arvoa. `renet compose` täyttää muuttujan `${REDIACC_NETWORK_ID}`.

## Eristyssäännöt

- Compose-tiedoston `secrets:`-, `configs:`- tai `env_file:`-polku, joka osoittaa toisen säilön salaisuushakemistoon, hylätään, eikä `--unsafe` ohita tätä.
- Rediaccfilen hiekkalaatikko voi lukea vain oman säilönsä salaisuudet.
- `rdc repo fork` ei kopioi salaisuuksia. Anna haaraumalle omat salaisuudet ajamalla sille `rdc repo secret set`.

## Agentit

`repo secret list` ja `repo secret get` ovat tekoälyagenttien käytettävissä MCP-työkaluina, ja ne palauttavat vain nimet ja tiivisteet. `set` ja `unset` ovat vain CLI:ssä, jossa agentit kohtaavat saman `--current`-tarkistuksen kuin ihmiset. Kun tarkistus hylkää muutoksen, JSON-virhe sisältää komennot kentässä `errors[].next.options[].run`, ja agentti välittää ne käyttäjälle sanasta sanaan. Katso [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety).

## Aiheeseen liittyvää

- [Säilöt](/fi/docs/repositories)
- [Palvelut](/fi/docs/services)
- [RDC CLI -pikaohje](/fi/docs/rdc-cheat-sheet#per-repo-secrets)
