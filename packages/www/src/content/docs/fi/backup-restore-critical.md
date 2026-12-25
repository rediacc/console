---
title: "Kriittisen tason varmuuskopiot"
description: "Aseta suojaustavoite säilölle, jossa menetys saa olla minuutteja eikä päivää, pysäytä sovellus hetkeksi koukulla ja säädä solukokoa."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: fi
sourceHash: "ee55e3ed023ec27a"
---

# Kriittisen tason varmuuskopiot

Säilö, jossa menetys saa olla minuutteja eikä päivää, saa suojaustavoitteen. Tilannevedokset otetaan silloin lyhyin väliajoin, vain muuttuneet solut lähetetään, ja tili valvoo tavoitetta.

## Aseta tavoite

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Mittaa komennolla `rdc backup churn`, kuinka paljon säilö muuttuu. Tulos antaa ennusteen ja solukoon suosituksen.
2. Aseta tavoite yhdelle säilölle valitsimella `--repo-rpo <repo>=<duration>` tai jokaiselle strategian kattamalle säilölle valitsimella `--rpo <duration>` (vähintään `5m`, `none` poistaa sen).
3. Lue komennon tulostama kuukausikustannuksen arvio. Säilö, jota ei ole mitattu, hylätään, kunnes `churn` on ajettu tai `--no-estimate` annetaan. `--dry-run` näyttää muutoksen kirjoittamatta sitä.

Tavoite on menetysikkuna: aika viimeisimmän palautettavissa olevan muutoksen ja vian välillä, lähetysaika mukaan lukien. Ajo, joka valmistuu tavoitetta myöhemmin, lasketaan tavoitteen ylitykseksi, vaikka tilannevedos onnistuisi. `rdc machine health` näyttää saavutetun luvun tavoitteen vieressä.

Muuttumattomasta säilöstä kirjataan `unchanged`-ajo uuden tilannevedoksen sijaan. Jokaisella ajolla on määräaika, joten jumittunut ajo lopetetaan ja lasketaan tavoitteen ylitykseksi. Saman koneen säilöt jakavat yhden ajovuoron.

## Hälytykset ylitetystä tavoitteesta

Virta, jolla on tavoite, lähettää oman hälytyksensä, kun sen seuraava ajo on myöhässä tai kolme viimeisintä ajoa ylittivät tavoitteen, enintään kerran 6 tunnissa virtaa kohti. Hälytys nimeää tavoitteen, saavutetun luvun ja syyn. Tunnistus ajetaan tunnin välein, joten hälytys voi tulla jopa tunnin myöhässä. Virta, jolla ei ole tavoitetta, pysyy päivittäisessä koosteessa.

## Varmuuskopiointia edeltävä koukku

Säilö voi pysäyttää sovelluksensa jäädytyksen ajaksi kahdella valinnaisella Rediaccfile-funktiolla.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Kuumassa ajossa ajetaan ensin `backup_prepare`, sitten tiedostojärjestelmä jäädytetään, ja lopuksi ajetaan aina `backup_finish`, vaikka valmistelu olisi epäonnistunut. Lähetys alkaa vasta, kun `backup_finish` on palannut, joten sovellusta ei koskaan pidetä pysäytettynä lähetyksen ajan. Kumpikin funktio aikakatkaistaan oletuksena 30 sekunnin jälkeen (enintään 300) ja lopetetaan sen ylittyessä. Koukkua käyttänyt tilannevedos kirjataan arvolla `app-quiesced` ja ilman koukkua otettu arvolla `crash-consistent`. Kylmä ajo ei koskaan käytä koukkua.

Koukku on säilön koodia ja ajetaan ilman varmuuskopioinnin tunnistetietoja. Epäonnistuva tai aikakatkaistu koukku kirjataan ja raportoidaan, ja aikakatkaistu lopetusfunktio hälyttää heti, koska sovellus saattaa yhä olla pysäytettynä.

## Solukoko

Oletussolu on 4 MiB. Säilö, johon tehdään pieniä hajanaisia kirjoituksia, kuten sähköpostivarasto, lähettää 1 MiB:n koolla paljon vähemmän tavuja, kun taas suuret yhtenäiset kirjoitukset eivät hyödy pienemmästä solusta. `rdc backup churn` suosittelee kokoa, ja `--repo-cell-size mail=1M` ottaa sen käyttöön komennossa `strategy set`.

Solukoon muuttaminen aloittaa säilön alusta: jokainen solu lähetetään uudelleen ja veloitetaan käytössä olevana tietona, kunnes säilytyssääntö poistaa vanhan ketjun, ja vanhassa ruudukossa olevat haaraumat lakkaavat hyötymästä deduplikoinnista. Ajastettu ajo ei koskaan muuta ruudukkoa itsestään. Koko, joka jakaisi levykuvan yli 262 144 soluun, hylätään.

## Aiheeseen liittyvää

- [Säilytys ja tallennustila](/fi/docs/backup-restore-retention)
- [Ajastetut varmuuskopiot](/fi/docs/backup-restore-schedules)
- [Varmuuskopioiden todentaminen ja korjaaminen](/fi/docs/backup-restore-verify)
