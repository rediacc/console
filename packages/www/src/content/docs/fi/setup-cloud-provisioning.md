---
title: "Pilvipalvelinten luonti"
description: "Luo ja tuhoa palvelimia pilvipalveluntarjoajalla rdc CLI:stä, käyttöönotto ja välityspalvelimen määritys mukana."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: fi
sourceHash: "c11ae943b94e8040"
---

# Pilvipalvelinten luonti

Sen sijaan että loisit palvelimen käsin, rekisteröi pilvipalveluntarjoaja kerran ja anna komennon `rdc machine provision` luoda virtuaalikone, rekisteröidä se ja ottaa se käyttöön. Luonti tapahtuu [OpenTofun](https://opentofu.org/) avulla, joka on asennettava työasemalle.

## Valmistelu

1. Asenna OpenTofu osoitteesta [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Rekisteröi SSH-avain konfiguraatioon, jotta uudet palvelimet luottavat siihen:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Vie palveluntarjoajan API-tunnus ympäristömuuttujaan. Tunnusta ei koskaan anneta komentorivillä.

## Lisää palveluntarjoaja

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Valitsin | Kuvaus |
|--------|-------------|
| `--provider <source>` | Tunnettu palveluntarjoaja, kuten `linode/linode` tai `hetznercloud/hcloud`. Vain muutama on testattu. AWS:n, Azuren ja Google Cloudin asetuksia ei ole vielä testattu |
| `--source <source>` | Oman palveluntarjoajan OpenTofu-lähde. Määritä vastaavuudet valitsimilla `--resource`, `--ipv4-output` ja `--ssh-key-attr` |
| `--token-env <var>` | Ympäristömuuttuja, jossa API-tunnus on |
| `--region <region>`, `--type <type>`, `--image <image>` | Uusien koneiden oletusarvot |
| `--ssh-user <user>` | SSH-käyttäjä, oletuksena `root` |

Toinen valitsimista `--provider` tai `--source` on pakollinen. `rdc provider list` näyttää rekisteröidyt palveluntarjoajat, ja `rdc provider remove <name>` poistaa yhden.

## Luo kone

```bash
rdc machine provision prod-2 --provider my-linode
```

Komento:

1. Luo virtuaalikoneen.
2. Odottaa SSH-yhteyttä.
3. Rekisteröi koneen konfiguraatioon.
4. Asentaa Rediacc-agentin ja sen riippuvuudet.
5. Määrittää välityspalvelimen ja DNS:n. Perusverkkotunnus otetaan rinnakkaisilta koneilta, ellei `--base-domain`-valitsinta anneta.

`--region`, `--type` ja `--image` korvaavat palveluntarjoajan oletukset yhden koneen kohdalla. `--no-infra` ohittaa välityspalvelin- ja DNS-vaiheen, ja `--debug` tulostaa yksityiskohtaisen tulosteen.

## Poista kone

```bash
rdc machine deprovision prod-2
```

Komento tuhoaa virtuaalikoneen ja poistaa sen konfiguraatiosta. Se pyytää vahvistuksen, ellei `--force`-valitsinta anneta, ja toimii vain komennolla `machine provision` luoduille koneille. `--archive-repos` arkistoi koneelle sijoitettujen säilöjen konfiguraatiomerkinnät. Tunnistetiedot säilyvät, ja merkinnät voi palauttaa.

Komento luettelee ensin koneen säilöt. Se hylätään myös `--force`-valitsimella, kun nykyinen konfiguraatio ei nimeä jotakin niistä tai kun luetteloa ei voi lukea, koska toisen konfiguraation säilö menetettäisiin. Kone, jota ei enää ole tai joka ei enää vastaa, poistetaan konfiguraatiosta komennolla `rdc machine remove prod-2`, joka ei tuhoa mitään. Jos palvelin on yhä olemassa, poista se sen jälkeen palveluntarjoajalta.

## Aiheeseen liittyvää

- [Koneen käyttöönotto](/fi/docs/setup) käsin luoduille palvelimille
- [Julkisen liikenteen määritys](/fi/docs/setup-infrastructure) välityspalvelin- ja DNS-vaihetta varten
- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore) säilöjen suojaamiseen ennen koneen poistamista
