---
title: "Migrācijas ceļvedis"
description: "Pārceliet esošu projektu ar tā failiem, Docker pakalpojumiem un datubāzēm uz šifrētu Rediacc repozitoriju."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: lv
sourceHash: "4501bb7c04b05623"
---

# Migrācijas ceļvedis

Esošu projektu, vai nu tradicionālā serverī, vai izstrādes datorā, uz šifrētu repozitoriju pārceļ sešos soļos: izveidot repozitoriju, augšupielādēt failus, sakārtot īpašumtiesības, pievienot Rediaccfile, pielāgot compose failu un palaist pakalpojumus. Priekšnosacījumi ir instalēts [rdc CLI](/lv/docs/installation) un ierīce, kurai veikta [ierīces iestatīšana](/lv/docs/setup).

Repozitorijā atrodas lietotne un tās dati. Avota servera operētājsistēma netiek pārcelta.

## Vispirms pārbaudiet lietotni

`rdc repo import-check` pārbauda lietotni tur, kur tā darbojas šodien, un sagatavo tās pārcelšanu. Komanda tikai lasa: tā neko nemaina avotā, neko tur neinstalē un neizpilda nevienu no soļiem, ko izdrukā.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Avots ir Linux ierīce, kas pieņem konfigurācijas SSH atslēgu. Tai nav vajadzīgs `rdc machine setup`. Bez `-m` komanda pārbauda datoru, kurā tā darbojas, bet `--path <dir>` pārbauda pirmkoda koku.

Atskaite sākas ar vienu rindu par katru lietotni un tās vērtējumu:

| Vērtējums | Nozīme |
|---------|---------|
| ready | Repozitorijs pieņem compose failu tādu, kāds tas ir |
| needs changes | Repozitorijs to pieņems pēc uzskaitītajām izmaiņām |
| needs a container first | Lietotne darbojas ārpus konteinera, vai tās pirmkodā nav Dockerfile |
| cannot be moved as it is | Repozitorijs noraida kādu lietotnes izmantotu iestatījumu, vai lietotne darbojas tikai Windows |
| unknown | Kaut ko neizdevās nolasīt, un atskaitē pateikts, ko |

Lietotnei, kas ir gatava vai kam vajadzīgas izmaiņas, tiek parādīts arī repozitorija izmērs, Rediaccfile melnraksts un pārcelšanas komandas pareizā secībā. Atskaitē nosaukti noslēpumi, bet to vērtības nekad netiek rādītas. Beigās uzskaitīts, kas netika pārbaudīts. Ar `-o json` to pašu atskaiti var nolasīt MI aģents.

Datubāzi nedrīkst kopēt pa failiem, kamēr tā raksta datus. Soļos lietotne uz kopēšanas laiku tiek apturēta un pēc tam palaista no jauna.

Windows ierīci pārbaudīt nevar. Komanda to pasaka un tā vietā izdrukā kontrolsarakstu. Ar `--path` tā nolasa pirmkoda koka .NET projektus un pasaka, kuri no tiem var darboties Linux.

## 1. Izveidojiet repozitoriju

Izvēlieties lielumu projektam kopā ar Docker attēliem un konteineru datiem.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Apturētu repozitoriju var palielināt ar `rdc repo resize`, bet palaistu ar `rdc repo expand`.

## 2. Augšupielādējiet failus

Piemontējiet repozitoriju, nepalaižot pakalpojumus, priekšskatiet pārsūtīšanu un tad augšupielādējiet.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Vēlākām sinhronizācijām, kurām precīzi jāatbilst lokālajai mapei, pievienojiet `--mirror`, kas dzēš attālos failus, kuru lokāli nav. Vispirms izpildiet ar `--dry-run`. Citas opcijas skatiet lapā [Rīki](/lv/docs/tools).

## 3. Sakārtojiet failu īpašumtiesības

Augšupielādētajiem failiem ir lokālā lietotāja īpašumtiesības. Repozitorija failiem ir viens kopīgs īpašnieks, lai VS Code, termināļiem un rīkiem būtu vienāda piekļuve. To iestata šī komanda:

```bash
rdc repo admin ownership my-project
```

Ja ir Docker konteineri, komanda atrod to rakstāmās datu mapes un izlaiž tās, jo tādu pakalpojumu kā MariaDB vai Nextcloud faili pieder šo pakalpojumu pašu lietotājiem.

- Izpildiet to pēc augšupielādes.
- Izpildiet to vēlreiz pēc pirmās `repo up`, ja datu mapes jāizslēdz. Kamēr konteineri nav darbojušies, nekas netiek izslēgts, un konteineri pirmajā startā savus datus izveido no jauna.
- `--uid <uid>` vecākiem failiem izvēlas citu īpašnieku. Jauniem repozitorijiem atstājiet noklusējumu.

## 4. Pievienojiet Rediaccfile

`Rediaccfile` projekta saknē nosaka, kā pakalpojumi tiek palaisti un apturēti.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Lietojiet `renet compose --`, Rediacc aģenta komandu ierīcē, nevis `docker compose` vai `sudo docker`. Šī apvalkkomanda pievieno resursdatora tīklu, adreses katram pakalpojumam un pakalpojumu atklāšanu, uz ko repozitoriji paļaujas, un vienkārša `docker compose` pārbaudes laikā tiek noraidīta. `sudo` turklāt pazaudē `DOCKER_HOST`, tāpēc konteineri nonāk sistēmas dēmonā. Par dzīves ciklu skatiet [Pakalpojumi](/lv/docs/services).

## 5. Pielāgojiet compose failu

Noņemiet `ports:` kartējumus un `network_mode` un savienojiet pakalpojumus pēc nosaukuma. Sīkāk un piemēru pirms un pēc skatiet lapā [Compose failu migrēšana](/lv/docs/migration-compose).

## 6. Palaidiet pakalpojumus

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` piemontē repozitoriju, palaiž tā Docker dēmonu un izpilda `up()` no Rediaccfile failiem. Lai pakalpojumi pēc servera pārstartēšanas startētu automātiski, izpildiet `rdc repo admin autostart enable my-project`: tā serverī saglabā atslēgu, tāpēc repozitoriju var piemontēt ikviens, kam ir root piekļuve. Skatiet [Automātiska palaišana pēc ierīces ieslēgšanas](/lv/docs/services-autostart).

## Datubāzes un atkarības

Projektiem ar datubāzi, piemēram, WordPress ar MariaDB vai API ar Redis, augšupielādējiet failus, izpildiet `repo up`, lai konteineri izveidotu datu mapes, un tad sakārtojiet īpašumtiesības. Datubāzi, kurā jau ir dati, aptur avotā pirms failu kopēšanas vai pārceļ ar datubāzes pašas eksporta (dump) rīku. Augšupielādējot izlaidiet `node_modules` un atkarības instalējiet funkcijā `up()`.

## Problēmu novēršana

| Pazīme | Risinājums |
|---------|-----|
| Pēc augšupielādes tiek liegta atļauja (permission denied) | Izpildiet `rdc repo admin ownership my-project` |
| Pēc īpašumtiesību sakārtošanas konteiners pārstāja darboties | Apturiet ar `rdc repo down`, izdzēsiet šī konteinera datu mapi un izpildiet `rdc repo up`; konteiners to izveidos no jauna |
| Konteiners nestartē | Izlasiet `rdc repo logs my-project -c <container>` un pārliecinieties, ka pakalpojums palaists ar `renet compose` |

## Saistītās lapas

- [Compose failu migrēšana](/lv/docs/migration-compose)
- [Pakalpojumi](/lv/docs/services)
- [Rediacc noteikumi](/lv/docs/rules-of-rediacc)
- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
