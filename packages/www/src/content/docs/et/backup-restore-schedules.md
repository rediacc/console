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
sourceHash: "936f111711ac67ed"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Ajastatud varukoopiad

Strateegia on nimega ajakava koos varundusrežiimi, valikulise ribalaiuse piirangu, hoidlafiltrite ja säilituspoliitikaga. Strateegiad seotakse masinatega ning juurutamine muudab seotud strateegiad masinas ajastatud taimeriteks.

Levinud seadistus on tunnipõhine kuum strateegia kõigile originaalhoidlatele pluss nädalapõhine külm hoidlatele, mis vajavad [rakendusega ühtlaseid hetktõmmiseid](/et/docs/backup-restore-cold). Jagatud lahtrid salvestatakse ühe korra.

## Strateegia määramine

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Valik | Mõju |
|--------|--------|
| `--destination <name>` | Sihtkoha silt. Lisa `--target <storeId>`, et valida varukoopiahoidla, vaata [Varunduse sihtkohad](/et/docs/backup-destinations) |
| `--cron <expression>` | Ajakava, näiteks `"0 2 * * *"` |
| `--mode <hot\|cold>` | Varundusrežiim |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Üleslaadimise, kettalugemise ja protsessori ülempiirid. `none` kustutab kaks viimast |
| `--include <repos>`, `--exclude <repos>` | Komadega eraldatud filtrid. Ühe seadmine kustutab teise ja `none` kustutab filtri |
| `--include-forks`, `--no-include-forks` | Varunda ka kõigi strateegia kaetud hoidlate hargnemised. Vaikimisi väljas |
| `--retention <spec>` | Näiteks `last=7,daily=7,weekly=4,monthly=6`. `none` eemaldab selle. Vaata jaotisest [Poliitika deklareerimine](/et/docs/backup-restore-retention#declare-a-policy), milliste rakendusteni poliitika jõuab |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Vaata [Kriitilise taseme varukoopiad](/et/docs/backup-restore-critical) |
| `--enable`, `--disable` | Lülita strateegia sisse või välja |

Tundmatud nimed lükatakse strateegia salvestamisel tagasi.

Loetle ja uuri käskudega `rdc backup strategy list` ja `rdc backup strategy show <name>`. Eemalda käsuga `rdc backup strategy remove <name>`, lisa `--unbind`, et see igast masinast lahti siduda, või `--destination <name>`, et eemaldada ainult üks sihtkoht.

## Originaalid ja hargnemised

Strateegia varundab originaale. Hargnemine on töötamiseks mõeldud koopia, seega on selle varundamine valikuline. Ilma lipuga `--include` katab strateegia kõik andmehoidlas oleva, välja arvatud konfiguratsiooni kirja pandud hargnemised. Hoidla, mida konfiguratsioon ei tunne, jääb kaetuks.

| Mida varundada | Kasuta |
|------------|-----|
| Üks originaal | `--include orders` |
| Üks hargnemine | `--include orders:test` |
| Originaal ja selle hargnemised | `--include 'orders:*'` |
| Kõik hargnemised | `--include-forks` |

`--include` piirab strateegia nimedega, mida see loetleb. Et lisada üks hargnemine strateegiale, mis katab kõik, anna hargnemisele sihtmärk valikuga `--repo-rpo orders:test=24h` või kasuta teist strateegiat. `--exclude orders` jätab välja originaali ja `--exclude 'orders:*'` ka selle hargnemised.

Hargnemise loomine, kustutamine või edendamine rdc-ga arvutis uuendab juurutatud ajakava. See jääb samaks, kui käsk jooksis hostitud teenuse kaudu, kui varukoopia parajasti töötab või kui taimerid ei nimeta ühtegi kontoserverit. rdc annab sellest siis teada ning `rdc backup schedule -m server-1` uuendab ajakava. Pärast edendamist jäävad originaalile tema varukoopiad, nüüd edendatud andmetega.

Kui originaal kustutatakse või hargnemine konfiguratsioonis ümber nimetatakse, võib hargnemisest saada originaal, mille taimerid endiselt välja jätavad. `rdc backup status` nimetab sellise rakenduse ja lõpetab koodiga 1.

rdc 4.0.1-ga juurutatud ajakava varundab ka hargnemisi. Pärast uuendamist käivita üks kord `rdc backup schedule -m server-1` sellest konfiguratsioonist, millega ajakava juurutati. Käivitus kuvab esmalt originaalid, mis jäävad, ja hargnemised, mis jäetakse välja, ning `--dry-run` kuvab sama ilma midagi muutmata. Seni varundatud hargnemised nimetatakse hoiatuses koos nende ID-dega, sest mõnes teises konfiguratsioonis võib neist mõni olla originaal. Juba salvestatud hetktõmmiseid ei kustutata.

Enne `--include-forks` kasutamist uuenda rdc igas arvutis, mis konfiguratsiooni jagab: rdc 4.0.1 kaotab selle seade konfiguratsiooni salvestamisel.

## Sidumine ja juurutamine

Strateegiat, mis pole ühegi masinaga seotud, ei juurutata kunagi. Sidumine muudab ainult kohalikku konfiguratsiooni, seega jääb masin puutumata kuni juurutamiseni.

1. Seo: `rdc backup strategy bind hourly-hot --machine server-1`. Võta tagasi käsuga `unbind`.
2. Eelvaade: `rdc backup schedule -m server-1 --dry-run`. See loetleb iga strateegia kui `created`, `updated`, `unchanged` või `removed`.
3. Juuruta: `rdc backup schedule -m server-1`. Käivita uuesti pärast iga strateegia või sidumise muudatust. Kui viimane strateegia on keelatud või lahti seotud, eemaldab see käsk taimerid masinast. Seni töötavad need edasi. Käsk küsib enne, sest see peatab selles masinas kõik ajastatud varukoopiad ja teise konfiguratsiooni taimerid võivad välja näha samasugused. Skript kinnitab seda lipuga `--adopt-origin`.

Juurutamine puudutab ainult ajakavasid, mille sisu muutus, seega kordus ei tee midagi. Kui muutuva strateegia varukoopia töötab, peatub juurutamine vihjega see tühistada või anda `--force`, mis rakendab muudatuse järgmisel taktil käivitust tapmata. `--reset-failed` kustutab pärast edukat juurutamist masina kirje varasematest ebaõnnestunud käivitustest ja on vaikimisi väljas, et varasemad tõrked jääksid hoiatussüsteemile nähtavaks.

Juurutus võrdleb uusi taimereid masinas olevatega. See nimetab iga originaalhoidla, mida hakataks varundama harvemini, ja näitab pikimat vahet või varukoopiate arvu nädalas enne ja pärast muudatust. Mitu varukoopiat ühe tunni jooksul loetakse üheks. Inimest teavitatakse ja juurutus jätkub, AI-agendi puhul aga lükatakse juurutus tagasi. Masinas endas käsuga `systemctl edit` seatud aeg jääb kehtima ja seda ei võrrelda.


## Käivitamine, uurimine ja tühistamine

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` käivitab varukoopia kohe, ka siis, kui taimereid pole juurutatud. `status` näitab taimereid, hiljutisi tulemusi ja ühte rida sihtkoha kohta ning nimetab iga hoidla, mille oma varukoopia on seiskunud. Hargnemine, mida ükski ajakava ei kata, loetletakse valikulisena ega ole leid. Jäta strateegia nimi ära, et tegutseda kõigiga.

## Suured hoidlad sagedastest strateegiatest välja

Suur, täielikult taastatav hoidla või selline, mille varukoopia kestaks kauem kui intervall, kuulub lipu `--include` kaudu nädalapõhisesse strateegiasse, sest ületamine jätab vahele kõik taimeri käivitused selle ajal ([Külmad hetktõmmised](/et/docs/backup-restore-cold)). Sageli piisab ainult toorallikate varundamisest.

## Kogumi ruum ja katkestused

Iga käivitus töötab hetkelise andmehoidla hetktõmmise pealt, seega on andmed ühtlased, kuni hoidlad kirjutavad edasi. Kuni käivituse lõpuni kinnitab see hetktõmmis jagatud plokke, nii et kustutused ja [trimmid](/et/docs/repositories-storage#reclaim-space-with-trim) vabastavad vähem ruumi. [Salvestuse tervise aruanne](/et/docs/monitoring#storage-health) näitab, kui palju on kinnitatud. Peatamine või taaskäivitus katkestab ülekande ja järgmine käivitus jätkab juba salvestatud lahtritest.

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Varunduse sihtkohad](/et/docs/backup-destinations)
- [Säilitus ja salvestus](/et/docs/backup-restore-retention)
