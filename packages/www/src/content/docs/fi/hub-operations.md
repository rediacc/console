---
title: "Hubin ylläpito"
description: "Valvo Hub-ympäristöjä koontinäytön ja auditointilokin avulla ja siivoa hylätyt käyttäjäkohtaiset tiedot."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: fi
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hubin ylläpito

Tällä sivulla käsitellään käynnissä olevan Hubin ylläpitotehtäviä käyttöönoton jälkeen: koontinäyttö, auditointiloki ja hylättyjen käyttäjätietojen siivous. Asennus kuvataan sivulla [Hub](/fi/docs/hub).

## Koontinäyttö

Jokaisella käyttäjällä on koontinäyttö osoitteessa `/_hub/dashboard` Hubin verkkotunnuksessa. Se näyttää käynnissä olevat ympäristöt tiloineen ja mallipohjineen, yhden napsautuksen linkit jokaiseen reittiin, toimettomuusajastimet sekä käyttäjäkohtaisen levynkäytön ja konttien ja levykuvien määrät. Tilastot päivittyvät noin 30 sekunnin välein.

## Auditointiloki

Jokainen käyttäjän käynnistämä kontti- tai levykuvatapahtuma käyttäjäkohtaisessa daemonissa (create, start, stop, destroy, kill, pull, push) lisätään yhtenä JSON-rivinä tiedostoon `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Loki jatkuu, kun kontti poistetaan ja uusi luodaan. Rajoita sen kokoa `logrotate`-työkalulla:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Hylättyjen tietojen siivous

Käyttäjäkohtaisia datahakemistoja kertyy pitkään käynnissä oleville isäntäkoneille. Esikatsele ja poista sitten ne, joiden daemon on poissa ja jotka ovat kynnysarvoa vanhempia (oletuksena 30 päivää). Myös niissä olevat levykuvat poistuvat:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Jos haluat ajaa sen päivittäin, ajasta toinen komento isäntäkoneen ajastimella, esimerkiksi cronilla. `--max-age` hyväksyy tunnit, päivät tai viikot, kuten `12h`, `30d` tai `2w`, mutta ei arvoa `0`.

## Käyttäjän ympäristön pysäyttäminen

[Koontinäytössä](#dashboard) on jokaisen ympäristön kohdalla **Stop**-painike. Käyttäjät pysäyttävät omansa. Ylläpitäjä näkee kaikki ympäristöt ja voi pysäyttää niistä minkä tahansa. Pysäyttäminen lopettaa käynnissä olevat prosessit. Työtila ja kotikansio säilyvät, paitsi [kertakäyttötilassa](/fi/docs/hub-configuration#ephemeral-mode).

Nimeä ylläpitäjät asettamalla tiedostossa `hub/.env` muuttujaan `HUB_ADMIN_USERS` heidän käyttäjänimensä pilkuilla erotettuina ja käynnistä Hub uudelleen koneella:

```bash
sudo systemctl restart rediacc-hub
```

Uudelleenkäynnistys ei pysäytä ympäristöjä, ja käyttäjät pysyvät kirjautuneina.

Root voi työskennellä myös Hubin koneella ilman kirjautumista. Kun Hub kuuntelee muuta porttia kuin 7112, lisää `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Käyttäjän poistaminen palveluntarjoajalta tulee voimaan seuraavan kirjautumisen yhteydessä. `signout` päättää pääsyn heti ja sulkee avoimet päätteet, mutta ympäristö toimii edelleen `stop`-komentoon tai toimettomuuden aikakatkaisuun asti. Kirjaa käyttäjä ulos ennen pysäytystä, koska sisään kirjautuneen käyttäjän seuraava pyyntö käynnistää ympäristön uudelleen.

`HUB_ADMIN_USERS`, nämä kolme komentoa ja `--max-age` päivinä tai viikkoina vaativat Rediacc-agentin, joka on uudempi kuin 4.0.1. `rdc machine setup <machine>` päivittää sen.

## Aiheeseen liittyvää

- [Hub](/fi/docs/hub)
- [Hubin konfigurointi](/fi/docs/hub-configuration)
- [Hubin OAuth](/fi/docs/hub-oauth)
- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
