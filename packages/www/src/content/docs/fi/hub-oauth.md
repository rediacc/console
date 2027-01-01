---
title: "Hubin OAuth"
description: "Yhdistä Hub OAuth2-palveluntarjoajaan, kuten Nextcloudiin, Keycloakiin tai GitHubiin."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: fi
sourceHash: "442892003ed3dd89"
---

# Hubin OAuth

Hub toimii minkä tahansa tavallisen OAuth2-palveluntarjoajan kanssa. Asetukset ovat ympäristömuuttujia tiedostossa `hub/.env` Hub-palvelun vieressä. Käyttöönotto on kuvattu sivulla [Hub](/fi/docs/hub).

## Muuttujat

| Muuttuja | Merkitys | Pakollinen |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2-asiakastunnus | Kyllä |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2-asiakassalaisuus | Kyllä |
| `HUB_OAUTH_AUTHORIZE_URL` | Palveluntarjoajan valtuutuspäätepiste | Kyllä |
| `HUB_OAUTH_TOKEN_URL` | Palveluntarjoajan tunnuspäätepiste | Kyllä |
| `HUB_OAUTH_USERINFO_URL` | Palveluntarjoajan userinfo-päätepiste | Kyllä |
| `HUB_OAUTH_USERINFO_PATH` | Käyttäjänimen pistepolku userinfo-JSONissa | Kyllä |
| `HUB_OAUTH_REDIRECT_URI` | Korvaava paluuosoite, lasketaan automaattisesti, jos tyhjä | Ei |
| `HUB_OAUTH_SCOPES` | Lisäkäyttöoikeudet (scopes), välilyönneillä erotettuina | Ei |
| `HUB_SESSION_SECRET` | Heksamerkkijono istuntoevästeiden allekirjoittamiseen, vähintään 32 tavua | Suositeltava |
| `HUB_ALLOWED_GROUPS` | Ryhmät, joiden jäsenet saavat kirjautua, pilkuilla erotettuina; pelkkä `*` kaikille | Kyllä |
| `HUB_OAUTH_GROUPS_PATH` | Ryhmien pistepolku userinfo-JSONissa, oletuksena `groups` käyttäjänimen vieressä | Ei |
| `HUB_ADMIN_USERS` | Ylläpitäjien käyttäjänimet pilkuilla erotettuina | Ei |

Userinfo-polku on pisteillä erotettu polku JSON-vastauksessa. Vastauksessa `{"ocs":{"data":{"id":"alice"}}}` polku on `ocs.data.id`.

## Palveluntarjoajien asetukset

Nextcloud:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

Kirjautuminen palveluntarjoajalle ei riitä. Hub päästää käyttäjän sisään vain, kun jokin käyttäjän ryhmistä on muuttujassa `HUB_ALLOWED_GROUPS`. Se lukee ryhmät userinfo-vastauksesta, oletuksena käyttäjänimen vieressä olevasta kentästä `groups`. Ilman muuttujaa `HUB_ALLOWED_GROUPS` jokainen kirjautuminen hylätään. Pelkkä arvo `*` päästää sisään kaikki, jotka voivat kirjautua palveluntarjoajalle.

GitHub ei lähetä tässä vastauksessa ryhmiä, joten ryhmänimet eivät toimi sen kanssa, ja `*` päästää sisään jokaisen GitHub-tilin. Käytä ryhmiä lähettävää palveluntarjoajaa, kun pääsyä täytyy rajoittaa.

Kirjautuminen on voimassa enintään 24 tuntia. Se päättyy aiemmin uloskirjautumisessa, komennolla `sudo renet hub signout <username>` tai valitsimella `--all`, tai kun Hub käynnistyy uudelleen muutetuilla kirjautumisasetuksilla. Mikään muu uudelleenkäynnistys ei kirjaa ketään ulos.

Käyttäjän poistaminen palveluntarjoajalta tulee voimaan seuraavan kirjautumisen yhteydessä. Sivulla [Hubin ylläpito](/fi/docs/hub-operations) kerrotaan, miten pääsyn voi päättää heti.

Aseta ensin `HUB_ALLOWED_GROUPS` tiedostoon `hub/.env` ja päivitä sitten agentti komennolla `rdc machine setup <machine>`.

## Aiheeseen liittyvää

- [Hub](/fi/docs/hub)
- [Hubin konfigurointi](/fi/docs/hub-configuration)
- [Hubin ylläpito](/fi/docs/hub-operations)
