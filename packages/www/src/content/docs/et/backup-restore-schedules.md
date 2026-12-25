---
title: "Ajastatud varukoopiad"
description: "Määra nimega varundusstrateegiad, seo need masinatega, juuruta need masinas ajakavadena ning käivita, uuri või tühista varukoopiaid."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: et
sourceHash: "9abc81b10c621981"
sourceCommit: "b6bcdfd60d408f1e1fdb52e1d606f054f5ae3bb3"
---

# Ajastatud varukoopiad

Strateegia on nimega ajakava koos varundusrežiimi, valikulise ribalaiuse piirangu, hoidlafiltrite ja säilituspoliitikaga. Strateegiad seotakse masinatega ning juurutamine muudab seotud strateegiad masinas ajastatud taimeriteks.

Levinud seadistus on tunnipõhine kuum strateegia kõigile hoidlatele pluss nädalapõhine külm hoidlatele, mis vajavad [rakendusega ühtlaseid hetktõmmiseid](/et/docs/backup-restore-cold). Jagatud lahtrid salvestatakse ühe korra.

## Strateegia määramine

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include shop,mail --enable
```

| Valik | Mõju |
|--------|--------|
| `--destination <name>` | Sihtkoha silt. Lisa `--target <storeId>`, et valida varukoopiahoidla, vaata [Varunduse sihtkohad](/et/docs/backup-destinations) |
| `--cron <expression>` | Ajakava, näiteks `"0 2 * * *"` |
| `--mode <hot\|cold>` | Varundusrežiim |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Üleslaadimise, kettalugemise ja protsessori ülempiirid. `none` kustutab kaks viimast |
| `--include <repos>`, `--exclude <repos>` | Komadega eraldatud filtrid. Ühe seadmine kustutab teise ja `none` kustutab filtri |
| `--retention <spec>` | Näiteks `last=7,daily=7,weekly=4,monthly=6`. `none` eemaldab selle |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Vaata [Kriitilise taseme varukoopiad](/et/docs/backup-restore-critical) |
| `--enable`, `--disable` | Lülita strateegia sisse või välja |

Ilma lipuga `--include` katab strateegia kõik andmehoidla hoidlad. Paljas nimi katab hoidla ja selle hargnemised ning `name:tag` ühe hargnemise. Tundmatud nimed lükatakse strateegia salvestamisel tagasi.

Loetle ja uuri käskudega `rdc backup strategy list` ja `rdc backup strategy show <name>`. Eemalda käsuga `rdc backup strategy remove <name>`, lisa `--unbind`, et see igast masinast lahti siduda, või `--destination <name>`, et eemaldada ainult üks sihtkoht.

## Sidumine ja juurutamine

Strateegiat, mis pole ühegi masinaga seotud, ei juurutata kunagi. Sidumine muudab ainult kohalikku konfiguratsiooni, seega jääb masin puutumata kuni juurutamiseni.

1. Seo: `rdc backup strategy bind hourly-hot --machine server-1`. Võta tagasi käsuga `unbind`.
2. Eelvaade: `rdc backup schedule -m server-1 --dry-run`. See loetleb iga strateegia kui `created`, `updated`, `unchanged` või `removed`.
3. Juuruta: `rdc backup schedule -m server-1`. Käivita uuesti pärast iga strateegia või sidumise muudatust. Kui viimane strateegia on keelatud või lahti seotud, eemaldab see käsk taimerid masinast. Seni töötavad need edasi. Käsk küsib enne, sest see peatab selles masinas kõik ajastatud varukoopiad ja teise konfiguratsiooni taimerid võivad välja näha samasugused. Skript kinnitab seda lipuga `--adopt-origin`.

Juurutamine puudutab ainult ajakavasid, mille sisu muutus, seega kordus ei tee midagi. Kui muutuva strateegia varukoopia töötab, peatub juurutamine vihjega see tühistada või anda `--force`, mis rakendab muudatuse järgmisel taktil käivitust tapmata. `--reset-failed` kustutab pärast edukat juurutamist masina kirje varasematest ebaõnnestunud käivitustest ja on vaikimisi väljas, et varasemad tõrked jääksid hoiatussüsteemile nähtavaks.

## Käivitamine, uurimine ja tühistamine

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` käivitab varukoopia kohe, ka siis, kui taimereid pole juurutatud. `status` näitab taimereid, hiljutisi tulemusi ja ühte rida sihtkoha kohta ning nimetab iga hoidla, mille oma varukoopia on seiskunud. Jäta strateegia nimi ära, et tegutseda kõigiga.

## Suured hoidlad sagedastest strateegiatest välja

Suur, täielikult taastatav hoidla või selline, mille varukoopia kestaks kauem kui intervall, kuulub lipu `--include` kaudu nädalapõhisesse strateegiasse, sest ületamine jätab vahele kõik taimeri käivitused selle ajal ([Külmad hetktõmmised](/et/docs/backup-restore-cold)). Sageli piisab ainult toorallikate varundamisest.

## Kogumi ruum ja katkestused

Iga käivitus töötab hetkelise andmehoidla hetktõmmise pealt, seega on andmed ühtlased, kuni hoidlad kirjutavad edasi. Kuni käivituse lõpuni kinnitab see hetktõmmis jagatud plokke, nii et kustutused ja [trimmid](/et/docs/repositories-storage#reclaim-space-with-trim) vabastavad vähem ruumi. [Salvestuse tervise aruanne](/et/docs/monitoring#storage-health) näitab, kui palju on kinnitatud. Peatamine või taaskäivitus katkestab ülekande ja järgmine käivitus jätkab juba salvestatud lahtritest.

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Varunduse sihtkohad](/et/docs/backup-destinations)
- [Säilitus ja salvestus](/et/docs/backup-restore-retention)
