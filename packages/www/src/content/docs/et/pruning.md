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
sourceHash: "7c796148c7e3e6a2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kärpimine

Kärpimine eemaldab oleku, mis enam elavale ressursile ei vasta. Kaks käsku katavad kaks ulatust ja kumbki töötab teiseta. Mõlemad rakendavad muudatused vaikimisi, seega käivita esmalt `--dry-run`.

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

- `--orphaned-repos` on jäme. See kustutab iga tõmmise, mida pole kõigis kaustas `~/.config/rediacc/` olevates konfiguratsioonifailides, teiste tööriistade tehtud hargnemised kaasa arvatud.
- `--prune-unknown` on kirurgiline ja tavapärase puhastuse valik. See kustutab ainult tõmmised, mis pole üheski konfiguratsioonis ja mis ei kanna masina olekupeegli hargnemismärki.

### Faas 3: `--prune-unknown` (kirurgiline)

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Hoidlad, mis loodi enne olekupeegli olemasolu ja mida pole sestsaadik uuesti haagitud, näivad käsus `rdc repo list -m` kui `unknown`, olenemata sellest, mis need on. Vaata kuivkäivitus enne kustutamist üle.

## Konfiguratsiooni kärpimine

`rdc config prune` töötab ainult kohaliku konfiguratsioonifailiga, ilma SSH-ta. See puhastab kolm ämbrit:

1. **Sertifikaadivahemälu kirjed**, mille hoidlat, masinat või GUID-i enam konfiguratsioonis pole.
2. **Aegunud arhiveeritud hoidlad**, mis kustutati üle 90 päeva tagasi. Uuemad kirjed säilitatakse ja teatatakse koos allesjäänud päevadega, sest igaühes on kettavõti, mis avab selle hoidla varukoopiad.
3. **Rippuvad viited**: masin, mis on seotud strateegiaga, mida enam pole, ja strateegiafiltrid, mis nimetavad hoidlat, mida enam pole.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Lipp | Mõju |
|------|--------|
| `--purge-archived` | Kustuta kõik arhiveeritud hoidlad koos kettavõtmega, armuajast olenemata. Nende hoidlate varukoopiaid ei saa pärast enam avada. Küsib enne kinnitust, agentidele keeldutakse |
| `--orphan-repos` | Eemalda hoidlakirjed, mis pole paigutatud ühelegi masinale. Nende mandaadid lähevad jäädavalt kaotsi, seega käivita esmalt `rdc config reconcile` |
| `--gone-machine-repos` | Arhiveeri kirjed, mis on paigutatud masinale, mida konfiguratsioonis enam pole. Valib ainult selle ämbri |

Aktiivseid ressursse, mandaate, kontoplokki ja teadaolevaid hoste ei puututa kunagi.

## Migratsioon: olekupeegli täitmine

Peegel, mille taga on `--prune-unknown`, kirjutatakse hargnemise ajal ja iga hoidla oleku salvestamisel, seega pärand hoidlal, mida pole kunagi uuesti haagitud, seda pole. Täitmine on operaatori ülesanne masinas: `sudo renet repository backfill-state-mirror --mark-as-fork <guid>,...`.

## Ohutus

- **Mitu konfiguratsiooni.** `--orphaned-repos` loeb iga konfiguratsioonifaili, seega jääb hoidla failis `production.json` kärpimisest vastu `staging.json` ellu. Aegunud konfiguratsioon kaotab selle kaitse.
- **Arhiveeritud kirjed.** Hoidla, mis eemaldati lipuga `--archive-config`, saab taastada käsuga `rdc repo admin archive restore <guid>` 90 päeva jooksul, sama kaua säilivad ka selle varukoopiad. Seejärel kustutavad mõlemad kärpimiskäsud kirje.
- **Tõmmiste armuaeg.** `rdc machine prune --orphaned-repos` jätab arhiveeritud hoidla tõmmise masinasse 7 päevaks. `--grace-days` võidab `defaults.pruneGraceDays`, mis võidab 7. Sea vaikeväärtus käsuga `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. See 90 päeva ei lühenda.

## Seotud

- [Säilitus ja salvestus](/et/docs/backup-restore-retention)
- [Repositooriumid](/et/docs/repositories)
- [Varukoopia allalaadimine](/et/docs/backup-download)
