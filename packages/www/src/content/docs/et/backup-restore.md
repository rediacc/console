---
title: "Varundamine ja taastamine"
description: "Tee krüptitud hoidlatest hetktõmmised tükksalvestusse, kuhu laaditakse üles ainult muutunud lahtrid ja kus iga hetktõmmis taastub otse, või hoia koopiat teises masinas."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: et
sourceHash: "0d2da61a5cca09fd"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Varundamine ja taastamine

Rediacc varundab krüptitud hoidlaid ja taastab need samas või teises masinas. Masinast väljub šifriteskt ning taastamiseks on vaja konfiguratsioonist hoidla kettavõtit.

Olemas on kaks sõltumatut teed. Ühel viisil varundatud hoidlat pole teisel viisil varundatud.

| Tee | Käsk | Kasutus |
|------|---------|-----|
| Hetktõmmised tükksalvestusse | `rdc backup snapshot` | Ajalugu, millesse tagasi minna. Peamine tee |
| Koopia teises masinas | `rdc repo push`, `rdc repo pull` | Praegune olek otse kontrollitaval riistvaral. Pilvekontot pole vaja |

## Hetktõmmise tegemine

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Esimene käivitus laeb üles iga kirjutatud lahtri. Hilisemad käivitused laevad üles ainult lahtrid, mida varukoopiahoidla juba ei hoia, ja iga hetktõmmis taastub otse, ilma juurdekasvude ahelata. Hetktõmmised vajavad kontoserverit, milleni masin jõuab, ja litsentsitud hoidlat; ilma nendeta keeldutakse käsust, `--dry-run` kaasa arvatud. Vaata [Hetktõmmised](/et/docs/backup-restore-snapshots).

## Taastamine

`rdc backup restore` muudab varukoopia töötavaks hoidlaks. See on sama käsk tükksalvestuse ja koopia jaoks, mille push masinasse jättis.

**Taastamise esimene reegel:** Ära kunagi tööta kliendi ainsa koopia kallal. Tee kõigepealt koopia ja taasta uude kohta.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Loetle hetktõmmiste täielikud ID-d käsuga `rdc backup manifests my-app -o json`; tabel näitab lühikest kuju. Loendis on ka hoidla hargnemiste hetktõmmised ja hetktõmmised masinatest, kus hoidla varem asus, igaüks koos oma hoidla ja masinaga.
2. Vali ajahetk lipuga `--at`, mis võtab hetktõmmise ID või RFC 3339 aja. Aeg lahendub selle hoidla uusimaks sellest masinast pärit hetktõmmiseks selle ajaga või enne seda ning aja, millest varasemat hetktõmmist pole, lükatakse tagasi. Enne kui taastamine midagi loeb, ütleb see, millisest hoidlast, masinast ja ajast hetktõmmis pärineb. Kui hetktõmmis kuulub teisele hoidlale, näiteks hargnemisele, küsib see esmalt ja ilma terminalita peatub.
3. Nimeta tulemus lipuga `--as`. Taastamine uue nime all ei kirjuta midagi üle ja juba olemasolevast nimest keeldutakse.
4. Lisa `--up`, et hoidla pärast ülekannet juurutada.

Enne midagi paigutamist avab taastamine kokkupandud tõmmise testimiseks konfiguratsioonist pärit kettavõtmega. Tõrke korral ei paigutata midagi ja allalaadimine jääb korduskatse jaoks ettevalmistatuna alles. `--allow-unopenable` paigutab tõmmise, mis on tehtud enne kettavõtme muutmist.

Rediaccis hoitud saladused taastamisega tagasi ei tule: jäta `--up` ära, sea need uuesti käsuga `rdc repo secret set <repo> --key <KEY> --value - --current ""` ja käivita siis hoidla käsuga `rdc repo up <repo>`. Vaata [Hoidla saladused](/et/docs/repositories-secrets).

| Lipp | Mõju |
|------|--------|
| `--from <storeId>` | Loe ühte nimetatud varukoopiahoidlat, ilma varuvariandita. Vaata [Varunduse sihtkohad](/et/docs/backup-destinations) |
| `--any-stream` | Koos `--at` loetle ka hargnemiste ja teiste masinate varukoopiad ning küsi, millist kasutada. Ilma terminalita peatub käsk loendiga ja hetktõmmise ID korral kinnitab lipp, et mõeldud on teist hoidlat |
| `--path <file-or-dir>` | Taasta ainult see tee, koos `--at` |
| `--to <dir>` | Koos `--path`: kuhu see paigutada |
| `--no-seed` | Too iga tükk varukoopiahoidlast, mis tõestab, et varukoopiahoidla on loetav |
| `--salvage` | Jätka üle kaotatud tükkide, koos `--as`. Vaata [Kontrollimine ja parandamine](/et/docs/backup-restore-verify) |

[Konfiguratsioonisalv](/et/docs/config-storage) toob kettavõtme värskes masinas tagasi.

Varukoopia avaneb ainult oma hoidla kettavõtmega ja kontol ei ole kettavõtit kunagi loetaval kujul. Kettavõti on selle tööjaama konfiguratsioonis, millel hoidla loodi.

- **Konfiguratsioonisalvega.** Käivita `rdc auth login`, seejärel `rdc vault enable`, lisa uus masin ja taasta. Avamisvõti või taastekood avab salve.
- **Ilma selleta.** Kopeeri vana tööjaama konfiguratsioonifail või selle faili varukoopia konfiguratsioonikataloogi ja nimeta see lipuga `--config <name>`. Kui ühtki koopiat pole alles, ei saa keegi varukoopiaid avada. `rdc vault enable` hoiab selle ära, kui see käivitati enne kadu.

## Säilitus

Server kärbib hetktõmmiseid säilituspoliitika all hoidla põlvnemisliini kohta. Deklareeri see käsuga `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Reeglid, eelvaated ja viivitatud kustutamine on lehel [Säilitus ja salvestus](/et/docs/backup-restore-retention).

## Hostitud varukoopia salvestus

Portaali leht Storage aadressil `/account/backup-storage` näitab hostitud varukoopia kasutust paketi mahu vastu ja hoidlaid, mis seda kasutavad. Masinal, millel on tasuta litsents, hostitud varukoopiat pole. Üle mahu säilitatakse olemasolevad varukoopiad ja uued üleslaadimised blokeeritakse, kuni kasutus langeb või pakett kasvab.

## Selles jaotises

- [Hetktõmmised](/et/docs/backup-restore-snapshots): kuidas need töötavad, maksumus ja piirangud.
- [Külmad hetktõmmised](/et/docs/backup-restore-cold): rakendusega ühtlased käivitused.
- [Masinatevahelised koopiad](/et/docs/backup-restore-machine-copy): push, pull ja migreerimine.
- [Säilitus ja salvestus](/et/docs/backup-restore-retention): poliitika, viivitatud kustutamine, kasutus.
- [Kontrollimine ja parandamine](/et/docs/backup-restore-verify): redel, kettavõtme kontroll, päästmine.
- [Kriitilise taseme varukoopiad](/et/docs/backup-restore-critical): sihtmärgid, konksud, lahtri suurus.
- [Ajastatud varukoopiad](/et/docs/backup-restore-schedules): strateegiad ja taimerid.

## Seotud

- [Varunduse sihtkohad](/et/docs/backup-destinations)
- [Varukoopia allalaadimine](/et/docs/backup-download)
- [Kärpimine](/et/docs/pruning)
