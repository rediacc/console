---
title: "Säilön tallennustila ja mitoitus"
description: "Muuta säilön kokoa, palauta vapautunut tila varantoon trim-toiminnolla ja anna koneen kasvattaa ja trimmata säilöjä automaattisesti."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: fi
sourceHash: "b29fc2faf638eb21"
---

# Säilön tallennustila ja mitoitus

Säilön koko on enimmäismäärä, ei varaus: säilö käyttää tietovaraston tilaa vain tosiasiallisesti kirjoitetulle datalle. Sitä hallitaan kolmella työkalulla: koon muutos enimmäismäärälle, trim vapautuneiden lohkojen palauttamiseen varantoon ja kokokäytäntö, joka tekee molemmat automaattisesti.

## Koon muuttaminen

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` toimii säilön ollessa liitettynä eikä voi pienentää. `repo resize` edellyttää, että säilön liitos on ensin irrotettu (`rdc repo down my-app --unmount`).

## Tilan vapauttaminen trim-toiminnolla

Tiedostojen poistaminen säilön sisällä vapauttaa tilaa vain kyseiselle säilölle. `repo trim` palauttaa nämä lohkot jaettuun tietovarastovarantoon käytön aikana ja ilman käyttökatkoa.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Säilö, jonka varmuuskopiointi on käynnissä, ohitetaan ja siitä ilmoitetaan, koska varmuuskopio viittaa edelleen sen lohkoihin.
- Heti ensimmäisen jälkeen ajettu toinen trim ilmoittaa 0 tavua. Se on odotettua.
- `--docker` ei koskaan poista tagattuja levykuvia. `--docker-volumes` poistaa myös käyttämättömät taltiot, mikä poistaa dataa, ja se on käytettävissä vain CLI:stä. `--docker` ajetaan myös varmuuskopioinnin aikana.

Kun säilön Docker-tallennustilaa halutaan siivota perusteellisemmin, käytä komentoa `rdc repo prune` (koeajo, kunnes annat `--apply`).

## Automaattinen kokokäytäntö

Käytäntö ottaa käyttöön automaattisen kasvatuksen käytön aikana ja ajastetut trim-ajot. Kone soveltaa käytäntöjä muutaman minuutin välein.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Valitsin | Merkitys | Oletus |
|---|---|---|
| `--auto-grow` | Kasvata käytön aikana, kun tiedostojärjestelmä ylittää kynnyksen | off |
| `--max-quota` | Automaattisen kasvatuksen yläraja. Pakollinen valitsimen `--auto-grow` kanssa: sen asettaminen on suostumus varannon ylivaraamiseen | ei mitään |
| `--grow-threshold` | Tiedostojärjestelmän käyttöprosentti, joka laukaisee kasvatuksen | 85 |
| `--grow-step` | Kasvu askelta kohti: absoluuttinen (`10G`) tai prosenttiosuus (`20%`) | 20% |
| `--grow-when-free-bytes` | Kasvata myös, kun vapaa tila alittaa tämän koon | off |
| `--auto-trim` | Aja ajastetut trim-ajot | off |
| `--trim-interval` | Vähimmäisaika tunteina trim-ajojen välillä | 24 |

Suojakaiteet:

- Automaattinen kasvatus kieltäytyy, kun varannon vapaa tila alittaa varatun vähimmäismäärän.
- Automaattinen kasvatus odottaa saman säilön kahden kasvatuksen välillä eikä koskaan ylitä arvoa `--max-quota`.
- Mikään ei pienene automaattisesti. Enimmäiskoko pienennetään aina käsin komennolla `repo resize`, kun säilö ei ole liitettynä.
- Säilökohtainen asetus ohittaa koko koneen oletuksen, ja toistettu `policy set` muuttaa vain annetut valitsimet.

Sama komento asettaa [resurssirajat](/fi/docs/repositories-limits).

## Aiheeseen liittyvää

- [Säilöt](/fi/docs/repositories)
- [Siivous](/fi/docs/pruning)
- [Valvonta](/fi/docs/monitoring)
