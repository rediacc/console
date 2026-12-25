---
title: "Kylmät tilannevedokset"
description: "Pysäytä säilö jäädytyksen ajaksi, jotta tallennettu levykuva on sovelluksen kannalta eheä, ja katso, mistä kylmä ajo kieltäytyy."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: fi
sourceHash: "2836918c2216fdac"
---

# Kylmät tilannevedokset

Kuuma tilannevedos on kaatumisen suhteen eheä: se vastaa tilaa sähkökatkon jälkeen, eikä käyttökatkoa synny. Useimmat tietokannat ja jonot toipuvat siitä. Kylmä tilannevedos pysäyttää säilön kontit ennen jäädytystä, joten sovellus avaa levykuvan ilman, että sen täytyy ensin toipua. Tämän takuun hinta on lyhyt katko.

```bash
rdc backup snapshot my-app --cold
```

## Mitä kylmä ajo tekee

Jokaiselle valitulle säilölle:

1. Pysäyttää sen kontit Rediaccfilen `down()`-koukulla.
2. Kirjoittaa säilön puskurit levylle.
3. Varmistaa, että kontit ovat pysähtyneet.
4. Ottaa säilöstä välittömästi kopion, joka vastaa juuri sitä hetkeä.
5. Käynnistää kontit uudelleen.

Lähetys alkaa vasta, kun jokainen säilö on taas käynnissä. Käyttökatko koostuu pysäytyksestä ja käynnistyksestä, eikä se kasva säilön koon mukana, koska kopio valmistuu yhtä nopeasti koosta riippumatta. Säilöstä, jossa ei ole käynnissä olevia kontteja, otetaan tilannevedos ilman katkoa.

Tyypillinen pysäytys ja käynnistys säilöä kohden: 5–15 s pienelle, 20–45 s välimuistia käyttävälle verkkosovellukselle, 60–120 s tietokannalle, jossa on jonoja ja sähköposti. Säilöt käynnistyvät uudelleen rinnakkain, joten ajon kokonaiskesto riippuu isäntäkoneesta.

## Mistä kylmä ajo kieltäytyy

Kylmää ajoa ei koskaan muuteta huomaamatta kuumaksi.

- **Kontit eivät pysähtyneet.** Säilö hylätään. Jos pysähtymistä ei voida varmistaa, se tulkitaan niin, etteivät kontit pysähtyneet.
- **Lisenssiä ei voida lukea.** Tällainen säilö ohitetaan pysäyttämättä sitä. Jos yhdenkään lisenssiä ei voida lukea, ajo hylätään ennen kuin mitään pysäytetään.
- **Toinen kylmä ajo samassa tietovarastossa.** Varattu lukko hylkää sen kokonaan.

Jos ajo keskeytyy konttien ollessa pysäytettyinä, ne käynnistetään uudelleen ennen ajon päättymistä. Jos ajo on kokonaan poissa, koneen toipumistoiminto käynnistää ne.

## Tarkista tulos

Jos `up()` epäonnistuu tilannevedoksen jälkeen, kontit käynnistetään uudelleen suoraan, ja valvontaprosessi yrittää uudelleen, kunnes ne ovat käynnissä, niiden uudelleenkäynnistyskäytännöstä riippumatta.

1. Aja `rdc machine status <machine> --containers` ja vertaa tulosta odotettuun joukkoon.
2. Lue ajon viimeinen lokirivi `Cold backup: post-snapshot restart summary`. Jos `failed_repos` ei ole tyhjä, se nimeää tarkistettavat säilöt.

## Päällekkäiset aikataulut

Ajo, joka kestää aikataulun väliä pidempään, ei laita uutta ajoa jonoon. Ajon aikana laukeavat ajastimet jätetään huomiotta ilman hälytystä ja ilman jälkikäteisajoa, eikä `Persistent=true` toista niitä. Tarkista komennolla `systemctl show <unit> -p ActiveEnterTimestamp`, onko palvelu ollut aktivoitumassa odotettua pidempään. Jos haluat jokaisen kierroksen ajettavan, käytä asetuksen `OnCalendar` sijaan asetusta `OnUnitInactiveSec`, joka aloittaa jokaisen ajon edellisen päätyttyä ja antaa kellonajan siirtyä.

## Kuuma vai kylmä

| | Kuuma | Kylmä |
|---|-----|------|
| Eheys | Kaatumisen suhteen eheä | Sovelluksen kannalta eheä |
| Käyttökatko | Ei ole | Pysäytys ja käynnistys säilökohtaisesti |
| Tiheys | Tunneittain tai useammin | Päivittäin tai viikoittain |

Molemmat kirjoittavat samaan lohkovarastoon, ja molempiin sisältyvä data tallennetaan kerran. Säilöllä voi olla tunneittainen kuuma ja viikoittainen kylmä strategia. Strategiat kuvataan sivulla [Ajastetut varmuuskopiot](/fi/docs/backup-restore-schedules).

## Aiheeseen liittyvää

- [Varmuuskopioiden tilannevedokset](/fi/docs/backup-restore-snapshots)
- [Automaattikäynnistys ja toipuminen](/fi/docs/autostart-recovery)
