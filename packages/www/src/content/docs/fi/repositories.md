---
title: "Säilöt"
description: "Luo, liitä, luettele, haarauta ja poista salattuja säilöjä etäkoneilla."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: fi
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Säilöt

Säilö on etäkoneella oleva salattu, eristetty yksikkö, jolla on oma avaimensa, jota säilytetään asiakkaan konfiguraatiossa. Liitettynä se tarjoaa eristetyn tiedostojärjestelmän sovellusdatalle, oman Docker-daemonin, joka on erillään isäntäkoneen Dockerista, ja yksityisen verkkoalueen, jossa jokaisella palvelulla on oma osoitteensa.

## Luo säilö

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` ja `--size` (esimerkiksi `5G` tai `50G`) ovat pakollisia. Komento luo säilön arvot, muun muassa:

- **Säilön GUID**: yksilöi säilön koneella.
- **Levyavain**: salalause, joka avaa säilön levyn ja sen varmuuskopiot. Se säilytetään asiakkaan konfiguraatiossa kentässä `credential` eikä sitä tallenneta koneelle.

> **Säilytä levyavain turvallisesti.** Jos levyavain katoaa, dataa ei voi palauttaa.

## Liitä ja irrota

Liittäminen kuuluu käyttöönottoon: `rdc repo up` purkaa säilön salauksen, liittää sen ja ajaa sitten sen Rediaccfilen. Erillistä liittämiskomentoa ei ole.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

Valitsinta `--checkpoint` ei hyväksytä tässä versiossa. Sovellus käynnistyy levyltään. Käynnistämisestä ja pysäyttämisestä kerrotaan sivulla [Palvelut](/fi/docs/services).

## Tarkista tila ja luettele

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Luettelossa on `Type`-sarake:

| Tyyppi | Merkitys |
|---|---|
| `grand` | Ylimmän tason säilö |
| `fork` | Toisen säilön haarauma |
| `unknown` | CLI ei pysty luokittelemaan säilöä. Yleensä jäänne keskeytyneestä toiminnosta |

Siivoa tuntemattomat merkinnät komennolla [`rdc machine prune --prune-unknown`](/fi/docs/pruning#delete-unknown-images-with---prune-unknown).

## Haarauta

Haarauma on uusi, itsenäinen säilö, jolla on oma GUID ja oma verkkoalue. Se jakaa muuttumattoman datan emonsa kanssa, joten se on valmis sekunneissa koosta riippumatta ja vie lisää levytilaa vain sitä mukaa kuin se muuttuu.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Haarauma saa aluksi emon levyavaimen ja datan, myös tiedostoihin tallennetut tunnistetiedot. Katso [Mitä Rediacc ei eristä](/fi/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Salaisuuksia, GPU-valtuutuksia ja käyttöoikeusvaltuutuksia ei kopioida. Haarauma aloittaa ilman niitä. Katso [Salaisuudet](/fi/docs/repositories-secrets).
- `--no-wait` palaa heti, kun kontit ovat käynnistyneet. Seuraa etenemistä komennolla `rdc machine status <machine> --containers`.

Haaraumien jäädyttämisestä, nimeämisestä ja yhdistämisestä git-commitien tapaan kerrotaan sivulla [Gitin kaltainen haarautuminen](/fi/docs/repo-branching).

## Korjaa omistajuus

Työasemalta lähetetyt tiedostot säilyttävät paikallisen käyttäjän omistajuuden. Siirrä ne yleiselle `rediacc`-käyttäjälle:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` asettaa toisen omistajan. `--root-owned` siirtää root-käyttäjän omistamat tiedostot kyseiselle omistajalle. Valitsimella `--dry-run` voit esikatsella ja valitsimella `--undo` kumota. [Siirto-opas](/fi/docs/migration) kertoo, milloin sitä käytetään.

## Tarkista ja käytä mallipohjaa

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` tarkistaa tiedostojärjestelmän eheyden. `template list` näyttää saatavilla olevat mallipohjat.

## Poista

```bash
rdc repo delete my-app
```

Sovellus pysäytetään, ja sen kone säilyttää levyn vähintään 7 päivää. Siihen asti sovelluksen saa takaisin datoineen, salaisuuksineen ja pilvivarmuuskopioineen:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Haarauma poistetaan heti, eikä sen dataa saa takaisin. Ihminen voi poistaa myös sovelluksen heti, valitsimella `--now` päätteellä. Tekoälyagentti ei voi.

Lisää `--dry-run`, jos haluat esikatsella. Valitsimen `--now` kanssa lisää `--purge-backups`, jos haluat, että sovelluksen pilvivarmuuskopiot poistetaan [poistojen viiveen](/fi/docs/backup-restore-retention#delayed-destruction) jälkeen, oletuksena 7 päivän kuluttua, sen sijaan että niiden annetaan vanhentua.

## Aiheeseen liittyvää

- [Tallennustila ja koon mitoitus](/fi/docs/repositories-storage): koon muuttaminen, trimmaus ja automaattinen kasvu
- [Resurssirajat](/fi/docs/repositories-limits): muisti, CPU, I/O ja RAM-taltio
- [Salaisuudet](/fi/docs/repositories-secrets): käyttöönoton aikaiset tunnistetiedot
- [Säilön siirtäminen](/fi/docs/repositories-migrate): siirron kulku ja siivous
- [Palvelut](/fi/docs/services)
