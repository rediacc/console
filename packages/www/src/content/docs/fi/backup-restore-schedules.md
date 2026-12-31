---
title: "Ajastetut varmuuskopiot"
description: "Määritä nimettyjä varmuuskopiointistrategioita, sido ne koneisiin, ota ne koneella käyttöön ajastuksina sekä aja, tarkastele ja peruuta varmuuskopiointeja."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: fi
sourceHash: "936f111711ac67ed"
---

# Ajastetut varmuuskopiot

Strategia on nimetty ajastus, johon kuuluu varmuuskopiointitila, valinnainen kaistanrajoitus, säilösuodattimet ja säilytyskäytäntö. Strategiat sidotaan koneisiin, ja käyttöönotto tekee sidotuista strategioista koneen ajastimia.

Tavallinen kokoonpano on tunneittain ajettava kuuma strategia kaikille alkuperäisille säilöille ja lisäksi viikoittainen kylmä strategia säilöille, jotka tarvitsevat [sovelluksen kannalta eheät tilannevedokset](/fi/docs/backup-restore-cold). Yhteiset solut tallennetaan vain kerran.

## Määritä strategia

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Valitsin | Vaikutus |
|--------|--------|
| `--destination <name>` | Kohteen nimi. Valitse varasto lisäämällä `--target <storeId>`, katso [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations) |
| `--cron <expression>` | Ajastus, esimerkiksi `"0 2 * * *"` |
| `--mode <hot\|cold>` | Varmuuskopiointitila |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Lähetyksen, levyltä luvun ja CPU:n enimmäisrajat. `none` poistaa kaksi viimeistä |
| `--include <repos>`, `--exclude <repos>` | Pilkuilla erotetut suodattimet. Toisen asettaminen tyhjentää toisen, ja `none` tyhjentää suodattimen |
| `--include-forks`, `--no-include-forks` | Varmuuskopioi myös jokaisen strategian kattaman säilön haaraumat. Oletuksena pois päältä |
| `--retention <spec>` | Esimerkiksi `last=7,daily=7,weekly=4,monthly=6`. `none` poistaa sen. Kohdassa [Käytännön määrittäminen](/fi/docs/backup-restore-retention#declare-a-policy) kerrotaan, mitä sovelluksia se koskee |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Katso [Kriittisen tason varmuuskopiot](/fi/docs/backup-restore-critical) |
| `--enable`, `--disable` | Ota strategia käyttöön tai pois käytöstä |

Tuntemattomat nimet hylätään, kun strategiaa tallennetaan.

Luettele ja tarkastele strategioita komennoilla `rdc backup strategy list` ja `rdc backup strategy show <name>`. Poista strategia komennolla `rdc backup strategy remove <name>`. Lisää `--unbind`, jos haluat irrottaa sen kaikista koneista, tai `--destination <name>`, jos haluat poistaa vain yhden kohteen.

## Alkuperäiset ja haaraumat

Strategia varmuuskopioi alkuperäiset. Haarauma on työkopio, joten sen varmuuskopiointi on valinnaista. Ilman `--include`-valitsinta strategia kattaa kaiken tietovarastossa paitsi konfiguraatioon kirjatut haaraumat. Säilö, jota konfiguraatio ei tunne, pysyy katettuna.

| Varmuuskopioitava | Käytä |
|------------|-----|
| Yksi alkuperäinen | `--include orders` |
| Yksi haarauma | `--include orders:test` |
| Alkuperäinen ja sen haaraumat | `--include 'orders:*'` |
| Kaikki haaraumat | `--include-forks` |

`--include` rajaa strategian luettelemiinsa nimiin. Jos haluat lisätä yhden haarauman strategiaan, joka kattaa kaiken, anna haaraumalle tavoite valitsimella `--repo-rpo orders:test=24h` tai käytä toista strategiaa. `--exclude orders` jättää alkuperäisen pois ja `--exclude 'orders:*'` myös sen haaraumat.

Haarauman luominen, poistaminen tai ylentäminen rdc:llä tietokoneella päivittää käyttöön otetun ajastuksen. Ajastus pysyy ennallaan, kun komento on ajettu Rediaccin ylläpitämän palvelun kautta, kun varmuuskopiointi on käynnissä ja kun ajastimet eivät nimeä tilipalvelinta. Silloin rdc kertoo siitä, ja `rdc backup schedule -m server-1` päivittää ajastuksen. Ylentämisen jälkeen alkuperäisen varmuuskopiot säilyvät, nyt ylennetyillä tiedoilla.

Kun alkuperäinen poistetaan tai haarauma nimetään uudelleen konfiguraatiossa, haaraumasta voi tulla alkuperäinen, jonka ajastimet jättävät yhä pois. `rdc backup status` nimeää tällaisen sovelluksen ja päättyy koodiin 1.

rdc 4.0.1:llä käyttöön otettu ajastus varmuuskopioi myös haaraumat. Aja päivityksen jälkeen kerran `rdc backup schedule -m server-1` sillä konfiguraatiolla, jolla ajastus otettiin käyttöön. Ajo tulostaa ensin mukaan jäävät alkuperäiset ja pois jätettävät haaraumat, ja `--dry-run` tulostaa saman tekemättä muutoksia. Siihen asti varmuuskopioidut haaraumat nimetään varoituksessa tunnisteineen, koska jokin toinen konfiguraatio voi pitää jotakin niistä alkuperäisenä. Jo tallennettuja tilannevedoksia ei poisteta.

Päivitä rdc kaikilla konfiguraatiota jakavilla tietokoneilla ennen kuin käytät `--include-forks`-valitsinta: rdc 4.0.1 pudottaa asetuksen pois, kun se tallentaa konfiguraation.

## Sido ja ota käyttöön

Strategiaa, jota ei ole sidottu mihinkään koneeseen, ei koskaan oteta käyttöön. Sitominen muuttaa vain paikallista konfiguraatiota, joten koneeseen ei kosketa ennen käyttöönottoa.

1. Sido: `rdc backup strategy bind hourly-hot --machine server-1`. Kumoa komennolla `unbind`.
2. Esikatsele: `rdc backup schedule -m server-1 --dry-run`. Se näyttää jokaisen strategian merkinnällä `created`, `updated`, `unchanged` tai `removed`.
3. Ota käyttöön: `rdc backup schedule -m server-1`. Aja uudelleen aina, kun strategia tai sidonta muuttuu. Kun viimeinen strategia on poistettu käytöstä tai sen sidonta on purettu, komento poistaa ajastimet koneelta. Siihen asti ne toimivat edelleen. Komento kysyy ensin, koska tämä pysäyttää koneelta kaikki ajastetut varmuuskopioinnit, ja toisen konfiguraation ajastimet voivat näyttää samanlaisilta. Skripti vahvistaa toimen valitsimella `--adopt-origin`.

Käyttöönotto koskee vain ajastuksia, joiden sisältö muuttui, joten toisto ei tee mitään. Jos muuttumassa olevan strategian varmuuskopiointi on käynnissä, käyttöönotto pysähtyy ja kehottaa peruuttamaan sen tai antamaan valitsimen `--force`, joka ottaa muutoksen käyttöön seuraavalla kerralla keskeyttämättä käynnissä olevaa ajoa. `--reset-failed` tyhjentää onnistuneen käyttöönoton jälkeen koneen tiedot aiemmista epäonnistuneista ajoista. Se on oletuksena pois käytöstä, jotta aiemmat virheet näkyvät edelleen hälytyksissä.

Käyttöönotto vertaa uusia ajastimia koneella oleviin. Se nimeää jokaisen alkuperäisen, joka varmuuskopioitaisiin harvemmin, ja näyttää pisimmän välin tai varmuuskopioiden määrän viikossa, ennen ja jälkeen. Usea varmuuskopio tunnin sisällä lasketaan yhdeksi. Ihmiselle ilmoitetaan ja käyttöönotto jatkuu, mutta tekoälyagentin käyttöönotto hylätään. Itse koneella komennolla `systemctl edit` asetettu aika pysyy voimassa, eikä sitä verrata.


## Aja, tarkastele ja peruuta

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` käynnistää varmuuskopioinnin heti, vaikka yhtään ajastinta ei olisi otettu käyttöön. `status` näyttää ajastimet, viimeisimmät tulokset ja yhden rivin kohdetta kohden sekä nimeää jokaisen säilön, jonka oma varmuuskopiointi on pysähtynyt. Haarauma, jota mikään ajastus ei kata, luetellaan valinnaisena, eikä se ole havainto. Jätä strategian nimi pois, jos haluat kohdistaa toimen kaikkiin.

## Pidä suuret säilöt poissa tiheistä strategioista

Suuri säilö, jonka sisällön voi luoda kokonaan uudelleen, tai säilö, jonka varmuuskopiointi kestäisi väliä pidempään, kuuluu viikoittaiseen strategiaan valitsimella `--include`, koska yliajo jättää väliin kaikki sen aikana laukeavat ajastimet ([Kylmät tilannevedokset](/fi/docs/backup-restore-cold)). Usein riittää, että varmuuskopioit vain raakalähteet.

## Varannon tila ja keskeytykset

Jokainen ajo käyttää hetkellistä tietovaraston tilannevedosta, joten data on eheää, vaikka säilöt kirjoittavat koko ajan. Tilannevedos pitää jaetut lohkot varattuina ajon loppuun asti, joten poistot ja [trimmaukset](/fi/docs/repositories-storage#reclaim-space-with-trim) vapauttavat vähemmän tilaa. [Tallennustilan kuntoraportti](/fi/docs/monitoring#storage-health) näyttää, kuinka paljon tilaa on varattuna. Pysäytys tai uudelleenkäynnistys keskeyttää siirron, ja seuraava ajo jatkaa jo tallennetuista soluista.

## Aiheeseen liittyvää

- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations)
- [Säilytys ja tallennustila](/fi/docs/backup-restore-retention)
