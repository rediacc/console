---
title: Arkkitehtuuri
description: Mitä Rediacc antaa jokaiselle säilölle - CLI ja palvelinagentti, eristetty Docker-daemon ja salaus säilökohtaisesti sekä konfiguraation sijainti
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: fi
sourceHash: "0044f3aacab2aaa9"
---

# Arkkitehtuuri

Rediaccissa on kaksi osaa, jotka keskustelevat SSH:n yli: `rdc`-CLI ylläpitäjän työasemalla ja Rediacc-agentti jokaisella palvelimella. Tällä sivulla kerrotaan, miten ne jakavat työn, millaisen eristyksen kukin säilö saa ja missä konfiguraatio sijaitsee.

## Kokonaisrakenne

Liikenne kulkee internetistä käänteisen välityspalvelimen kautta palvelimen säilöihin. Jokainen säilö on oma eristetty yksikkönsä:

- **Oma Docker-daemon.** Kontit, levykuvat, verkot ja taltiot kuuluvat yhdelle säilölle.
- **Oma yksityinen verkkoalue.** Jokainen palvelu saa oman osoitteen, eivätkä eri säilöjen kontit tavoita toisiaan.
- **Oma salausavain.** Säilö on salattu levossa, ja avainta säilytetään asiakkaan konfiguraatiossa.

Käänteinen välityspalvelin (Traefik) löytää käynnissä olevat kontit kaikista säilöistä ja ohjaa julkisen liikenteen niihin ilman välityspalvelimen käsin tehtäviä määrityksiä. Katso [Verkko](/fi/docs/networking).

## Kaksi työkalua

- **rdc** toimii macOS-, Linux- ja Windows-käyttöjärjestelmissä. Se lukee paikallisen konfiguraation, muodostaa SSH-yhteyden palvelimiin ja ohjaa Rediacc-agenttia.
- **Rediacc-agentti** toimii palvelimella root-oikeuksin. Se hallinnoi salattuja säilöjä, niiden Docker-daemoneja, palvelujen orkestrointia ja käänteistä välityspalvelinta. `rdc` asentaa sen ja pitää sen ajan tasalla.

Jokainen `rdc`-komento tekee työnsä SSH:n yli, joten palvelimelle ei tarvitse kirjautua SSH:lla käsin. Nyrkkisääntö näiden kahden osan väliseen työnjakoon on sivulla [CLI ja palvelinagentti](/fi/docs/cli-and-server-agent). Paikallisen testiklusterin ohjeet ovat sivulla [Kokeelliset virtuaalikoneet](/fi/docs/experimental-vms).

## Käyttäjä rediacc

`rdc machine setup` luo järjestelmäkäyttäjän `rediacc`, joka omistaa säilöjen tiedostot ja suorittaa Rediaccfile-funktiot. Kukaan ei kirjaudu tällä käyttäjällä. `rdc` muodostaa yhteyden konfiguroidulla SSH-käyttäjällä (esimerkiksi `deploy`), ja säilöihin liittyvä työ suoritetaan käyttäjänä `rediacc`.

1. SSH-käyttäjä tarvitsee `sudo`-oikeudet.
2. Kaikki säilöjen tiedot omistaa `rediacc`, hallinnoipa niitä mikä SSH-käyttäjä tahansa.
3. Rediaccfilen `up()` ja `down()` suoritetaan käyttäjänä `rediacc`.

## Docker-eristys

Kun säilö käynnistyy, se saa oman Docker-daemonin:

- Eri säilöjen kontit eivät näe toisiaan.
- Jokaisella säilöllä on oma levykuvavälimuisti, omat verkot ja omat taltiot.
- Isäntäkoneen oma Docker-daemon, jos sellainen on, pysyy erillään.

Rediaccfile-funktiot ja säilön komentotulkit löytävät oikean daemonin automaattisesti, sillä `DOCKER_HOST` on jo asetettu. Daemonin tiedot ovat salatun säilön sisällä, joten ne on eristetty isäntäkoneesta ja muista säilöistä.

Tekoälyagentti, joka siirtyy säilöön komennolla `rdc term connect <repo>`, saa saman eristyksen: erioikeudettoman `rediacc`-istunnon, joka on rajattu tuohon säilöön ja sen yhteen daemoniin. Haarauma ensin -työnkulussa jokainen tehtävä saa oman haaraumansa, joten agentti ei koskaan koske alkuperäiseen (tuotannon) säilöön. Katso [Tekoälyagenttien turvallisuus ja suojakaiteet](/fi/docs/ai-agents-safety).

## Konfiguraation rakenne

Koko CLI:n tila on yhdessä JSON-tiedostossa hakemistossa `~/.config/rediacc/`, esimerkiksi `rediacc.json`. Oletuskonfiguraatio luodaan ensimmäisellä käyttökerralla, ja `rdc config init <name>` luo nimetyn konfiguraation. Suora SSH-yhteys ei tarvitse ulkoista palvelua. Valinnainen [salattu konfiguraation synkronointi](/fi/docs/config-storage) tallentaa saman tiedoston tiimikohtaisesti. Sen osiot ja turvallinen muokkaaminen kuvataan sivulla [Konfiguraation rakenne](/fi/docs/architecture-config).

## Lisätietoja

- [Tallennus ja salaus](/fi/docs/architecture-storage): salatut säilöt, tallennuksen taustajärjestelmät ja Kubernetes-säilöt
- [Konfiguraation rakenne](/fi/docs/architecture-config): konfiguraatiotiedosto ja sen muokkaaminen

## Aiheeseen liittyvää

- [CLI ja palvelinagentti](/fi/docs/cli-and-server-agent)
- [Palvelinviite](/fi/docs/server-reference)
- [Turvallisuusmalli](/fi/docs/security-model)
