---
title: "Kärpimine"
description: "Eemalda orvuks jäänud andmehoidla artefaktid, tundmatud hoidlatõmmised ja kohaliku konfiguratsiooni jäägid, et vabastada kettaruumi ja hoida olek ühtne."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: et
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kärpimine

Kärpimine eemaldab oleku, mis enam elavale ressursile ei vasta. Kaks käsku katavad kaks ulatust ja kumbki töötab teiseta. Mõlemad rakendavad muudatused vaikimisi, seega käivita esmalt `--dry-run`. Kuivkäivitus ei kirjuta midagi ei masinas ega konfiguratsioonis.

| Käsk | Puhastab |
|---|---|
| `rdc machine prune <machine>` | Andmehoidla artefaktid masinas ja soovi korral orvuks jäänud või tundmatud hoidlatõmmised |
| `rdc config prune` | Kohaliku konfiguratsiooni jäägid: sertifikaadivahemälu, aegunud arhiivid, rippuvad viited |

Tükihoidla hetktõmmiseid siin ei kärbita. Server kärbib neid [säilituspoliitika](/et/docs/backup-restore-retention) all. Elavate hoidlate sees ruumi tagasinõudmiseks kasuta [`rdc repo trim`](/et/docs/repositories-storage#reclaim-space-with-trim).

## Masina kärpimine

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Põhikäivitus puhastab selle, mille kustutatud hoidlad maha jätavad: tühjad haakekataloogid, aegunud lukufailid, tapetud varukoopia käivituste hetktõmmised, orvud VS Code'i liivakastid, orvud tulemüüriahelad ja enam aktiivsete hoidlate orvud SSH `authorized_keys` kirjed. Mõned kategooriad paljastavad teisi, seega teine käivitus püüab kaskaadi. Puhas andmehoidla lõpetab kuivkäivituse teatega `No orphaned resources found. Datastore is clean.`

### Hoidlatõmmiste kustutamine

Kaks valikulist lippu kustutavad ka hoidlatõmmised. Mõlemad kontrollivad esmalt: masinas haagitud või töötavat hoidlat teatatakse ja see jäetakse vahele ning `--force-delete-mounted` kirjutab selle üle.

- `--orphaned-repos` on jäme. See kustutab iga tõmmise, mida ükski kaustas `~/.config/rediacc/` olev konfiguratsioonifail ei nimeta, teiste tööriistade tehtud hargnemised kaasa arvatud.
- `--prune-unknown` on kirurgiline ja tavapärase puhastuse valik. See kustutab ainult tõmmised, mis pole üheski neist konfiguratsioonifailidest ja mis ei kanna masina olekupeegli hargnemismärki.

Tõmmist, mida mõni konfiguratsioon nimetab, ei kustutata kunagi, ega ka tõmmist, millest konfigureeritud hargnemine põlvneb. Sellise vanemtõmmise eemaldamiseks kustuta esmalt selle hargnemised: käivitus nimetab need. Kustutatud hoidla tõmmis eemaldatakse ainult masinas, kus hoidla kustutati. Teises masinas jääb see alles, ütlegu `--force` või `--grace-days` mida tahes, ja käivitus nimetab käsu, mis selle seal kustutab: `rdc repo admin orphan delete <guid>@<machine>`. Sama kehtib, kui arhiveeritud kirje ei ütle, kus hoidla kustutati. `--force` lõpetab ainult arhiveeritud tõmmiste armuaja. See ei jäta ühtegi küsimust vahele. Kontoserveris salvestatud konfiguratsioonist loetakse nii serveri koopiat kui ka kohalikku faili, nii et ka veel üles laadimata kohalik muudatus loeb. Kui mõnda konfiguratsiooni ei saa lugeda, keeldutakse käivitusest, ka `--force` korral, ja käsk lõpetab nullist erineva koodiga.

Vahetult enne iga kustutamist loetakse masin ja kõik konfiguratsioonid uuesti üle. Vahepeal haagitud, taastatud või registreeritud tõmmis jäetakse vahele ja käivitus ütleb, miks. Kui mõnda konfiguratsiooni ei saa poole pealt enam lugeda, peatub käivitus, teatab, mida ta kustutas ja mida alles jättis, ka JSON-is, ja lõpetab koodiga 1.

Veebikonsoolis ja `rdc serve` kaudu loeb käivitus ainult ühte konfiguratsiooni. See loetleb tõmmised, mille see konfiguratsioon ise arhiveeris, ega kustuta ühtegi. Nende kustutamiseks käivita käsk `rdc`-ga arvutis.

### Tundmatute tõmmiste kustutamine valikuga `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Hoidlad, mis loodi enne olekupeegli olemasolu ja mida pole sestsaadik uuesti haagitud, näivad käsus `rdc repo list -m` kui `unknown`, olenemata sellest, mis need on. Vaata kuivkäivitus enne kustutamist üle.

Hargnemise käivitamine käsuga `rdc repo up` talletab, et tegemist on hargnemisega, ja `--prune-unknown` ei kustuta kunagi talletatud hargnemist. Sel viisil saab käivitada ainult hoidla, mida mõni konfiguratsioon nimetab. Algset hoidlat kaitseb ainult konfiguratsioon, mida see arvuti saab lugeda. Kui loendis olev tõmmis kuulub teises arvutis olevale konfiguratsioonile, ära käivita siin käsku ilma valikuta `--dry-run`: käivitus võib selle tõmmise kustutada.

Käivitus loetleb iga tõmmise GUID-i, suuruse ja vanuse ning loetud konfiguratsioonid. Teiste arvutite konfiguratsioone nende hulgas ei ole, seega võib loendis olla tõmmis, mida mõni neist kasutab.

### Push-toimingutest alles jäänu eemaldamine

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Push teise masinasse jätab tõmmise koopia mõlemasse masinasse, et järgmine push saadaks ainult erinevuse. `--push-bases` loetleb need koopiad ega eemalda midagi muud. Eemaldatakse ainult koopia, mis on seda kindlasti: masinas või mõnes konfiguratsioonis on selle push-toimingu kohta kirje. Koopia, mille keegi on rakendusena avanud, jääb alles, nagu ka kõik, milles käivitus kindel ei ole. Kõigepealt loetleb see vabaneva ruumi ja küsib kinnitust. Nende rakenduste järgmine push saadab korra terve tõmmise. Tehisaru ja veebikonsoolis tehtud käivitus saavad ainult loendi. Kustutatud hoidla võtab oma koopiad mõlemast masinast kaasa ja ütleb, millised on mõnda masinasse jäänud. Need eemaldab hiljem `--push-bases`.

## Konfiguratsiooni kärpimine

`rdc config prune` töötab ainult kohaliku konfiguratsioonifailiga, ilma SSH-ta. See puhastab kolm ämbrit:

1. **Sertifikaadivahemälu kirjed**, mille hoidlat, masinat või GUID-i enam konfiguratsioonis pole.
2. **Aegunud arhiveeritud hoidlad**, mis kustutati üle 90 päeva tagasi, kui konfiguratsiooni mõnel teisel kirjel on sama kettavõti. Kirje, milles on kettavõtme ainus koopia, jääb alles, ükskõik kui vana see on, ja käsk nimetab selle. Uuemad kirjed teatatakse koos allesjäänud päevadega.
3. **Rippuvad viited**: masin, mis on seotud strateegiaga, mida enam pole, ja strateegiafiltrid, mis nimetavad hoidlat, mida enam pole. Varundusstrateegia `--include` loendist võetakse hoidla välja ainult siis, kui see on kustutatud, või pärast küsimist, sest ümber nimetatud rakendus kaotaks oma varukoopia. Kui selle uus nimi on kindel, läheb loend sellega kaasa. Loendi viimane nimi jääb alati alles, sest tühi loend tähendab kõiki originaale.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Lipp | Mõju |
|------|--------|
| `--purge-archived` | Kustuta kõik arhiveeritud hoidlad koos kettavõtmega, vanusest olenemata. Nende hoidlate varukoopiaid ei saa pärast enam avada. Käsk loetleb need kõik, märgib võtme ainsad koopiad ja palub inimesel sisestada kirjete arvu. Agentidele keeldutakse |
| `--orphan-repos` | Teisalda arhiivi hoidlakirjed, mis pole paigutatud ühelegi masinale. Igaüks säilitab oma kettavõtme ja hoidla saladused. Tehisaru teeb seda ainult inimese heakskiidul. Käivita esmalt `rdc config reconcile` |
| `--gone-machine-repos` | Arhiveeri kirjed, mis on paigutatud masinale, mida konfiguratsioonis enam pole. Valib ainult selle ämbri |

Aktiivseid ressursse, mandaate, kontoplokki ja teadaolevaid hoste ei puututa kunagi.

## Ohutus

- **Mitu konfiguratsiooni.** Mõlemad lipud loevad arvuti iga konfiguratsioonifaili, seega jääb hoidla failis `production.json` kärpimisest vastu `staging.json` ellu. Aegunud konfiguratsioon kaotab selle kaitse.
- **Arhiveeritud kirjed.** Hoidla, mis eemaldati lipuga `--archive-config`, saab taastada käsuga `rdc repo admin archive restore <guid>`. 90 päeva möödudes kustutavad mõlemad kärpimiskäsud kirje, välja arvatud juhul, kui selles on kettavõtme ainus koopia. Selline kirje kaob ainult siis, kui inimene kustutab selle jäädavalt käsuga `rdc repo admin archive purge <guid>`.
- **Tõmmiste armuaeg.** Mõlemad lipud jätavad arhiveeritud hoidla tõmmise sellesse masinasse, kus hoidla kustutati, 7 päevaks, kui pole antud `--force`. `--grace-days` võidab `defaults.pruneGraceDays`, mis võidab 7. Sea vaikeväärtus käsuga `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. See 90 päeva ei lühenda. Kui arvuti ja masina kellad erinevad, loeb see kell, mis on taga.
- **Terved masinad ja andmehoidlad.** Käskudest `rdc machine deprovision` ja `rdc datastore delete` keeldutakse, kui seal on mõni tõmmis, mida praegune konfiguratsioon ei nimeta, kui seal hoitakse veel alles kustutatud rakendust või kui tõmmiseid ei saa loetleda. `--force` seda ei muuda. Masin, mida enam pole või mis enam ei vasta, eemaldatakse konfiguratsioonist käsuga `rdc machine remove`, mis ei hävita midagi.

## Seotud

- [Säilitus ja salvestus](/et/docs/backup-restore-retention)
- [Repositooriumid](/et/docs/repositories)
- [Varukoopia allalaadimine](/et/docs/backup-download)
