---
title: "Automaattikäynnistys ja toipuminen"
description: "Miten automaattikäynnistys käynnistää säilöt koneen käynnistyessä, miten säännöllinen valvontaprosessi palauttaa myöhemmin pysähtyvät säilöt ja miten toipumisen tilaa tarkastellaan."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: fi
sourceHash: "03b14ffb143cdc05"
---

# Automaattikäynnistys ja toipuminen

Säilöt, joissa automaattikäynnistys on käytössä, käynnistyvät itsestään koneen käynnistyessä. Jos jokin niistä pysähtyy myöhemmin, säännöllinen valvontaprosessi (reconciler) palauttaa sen toimintaan kysymättä mitään ja ilman käsin tehtävää uudelleenkäynnistystä. Automaattikäynnistyksen käyttöönotto ja poistaminen käytöstä kuvataan sivulla [Automaattikäynnistys koneen käynnistyessä](/fi/docs/services-autostart).

## Näin automaattikäynnistys toimii

Kun automaattikäynnistys otetaan käyttöön, säilön salatulle taltiolle lisätään satunnainen avaintiedosto toiseksi avaustavaksi, joten kone liittää taltion ilman levyavainta. Levyavain toimii ennallaan. Koneen käynnistyessä yksikkö `rediacc-autostart.service` liittää jokaisen automaattikäynnistettävän säilön, käynnistää sen Docker-daemonin ja suorittaa Rediaccfilen `up()`-funktion. Sammutuksessa se suorittaa `down()`-funktion, pysäyttää Dockerin ja sulkee taltiot.

> **Turvallisuushuomio:** avaintiedosto avaa säilön ilman levyavainta. Jokainen, jolla on koneella root-oikeudet, voi liittää automaattikäynnistettävät säilöt. Arvioi tätä uhkamallisi kannalta, ennen kuin otat automaattikäynnistyksen käyttöön arkaluonteisissa säilöissä.

Jos säilö on luotu ennen nopeaa avaintiedostoavausta, avaimen johtaminen kestää useita sekunteja jokaisella liittämiskerralla. Tällaisen säilön muuntaa ylläpitäjä koneella, kun säilö ei ole liitettynä.

## Säännöllinen valvontaprosessi

Automaattikäynnistys ajetaan kerran koneen käynnistyessä, ja reitittimen vahtikoira käynnistää uudelleen vain kontteja liitetyssä säilössä, jossa Docker-daemon on käynnissä. Valvontaprosessi hoitaa loput. Yksikkö `rediacc-autostart-reconcile.timer` laukeaa noin 3 minuutin välein ja tarkistaa jokaisen automaattikäynnistettävän säilön:

1. Onko taltio liitetty?
2. Onko sen Docker-daemon käynnissä?
3. Ovatko sen palvelut käynnissä?

Kun jokin tarkistus epäonnistuu, valvontaprosessi liittää taltion, käynnistää daemonin ja suorittaa `up()`-funktion avaintiedoston avulla. Kunnossa olevat säilöt, säilöt, joista otetaan parhaillaan [kylmää varmuuskopiota](/fi/docs/backup-restore-cold), ja odotusjaksolla olevat säilöt ohitetaan.

| Kerros | Käsittelee |
|-------|---------|
| Reitittimen vahtikoira | Kontti, joka kaatui kunnossa olevan säilön sisällä |
| Valvontaprosessi | Säilö, jonka taltio tai Docker-daemon katosi |

## Odotusajat ja epäonnistumismerkinnät

Säilöä, jonka toipuminen epäonnistuu, yritetään uudelleen kasvavin viivein.

| Epäonnistumisten määrä | Odotus ennen seuraavaa yritystä |
|---------------|------------------------------|
| 1 | 1 minuutti |
| 2 | 2 minuuttia |
| 3 | 5 minuuttia |
| 4 | 15 minuuttia |
| 5 | 30 minuuttia |
| 6 ja enemmän | 60 minuuttia |

Viiden peräkkäisen epäonnistumisen jälkeen valvontaprosessi kirjoittaa merkintätiedoston ja kirjaa virheen lokiin. Merkintä säilyy, vaikka lokit kierrätetään, ja tarkoittaa, että säilö vaatii ylläpitäjän huomiota. Automaattinen toipuminen jatkuu, yksi yritys 60 minuutin välein. Onnistunut toipuminen poistaa merkinnän.

Yleisiä syitä:

- Säilön lisenssi, johon ei luoteta tai joka on vanhentunut.
- Poistettu avaintiedosto, jolloin säilöä ei voi liittää ilman levyavainta.
- Rikkinäinen Rediaccfile, esimerkiksi syntaksivirhe tai aina epäonnistuva `up()`.

## Toipumisen tarkasteleminen

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Jokainen merkintätiedosto on nimetty säilön GUID:n mukaan. Yhdistä se nimeen komennolla `rdc repo list`. Kun syy on korjattu, seuraava yritys tehdään 60 minuutin kuluessa. Jos haluat uuden yrityksen jo ajastimen seuraavalla kierroksella, poista merkintä ja tallennettu odotusaika:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Aiheeseen liittyvää

- [Automaattikäynnistys koneen käynnistyessä](/fi/docs/services-autostart)
- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
