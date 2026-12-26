---
title: "Rezerves kopiju pārbaude un labošana"
description: "Pārbaudiet, vai momentuzņēmumus var atjaunot, pārbaudiet diska atslēgu, salabojiet bojātos gabalus, izglābiet atlikušo un lasiet brīdinājumus par kļūmēm."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: lv
sourceHash: "c85e91efbd4a61a6"
---

# Rezerves kopiju pārbaude un labošana

Augšupielādēts momentuzņēmums vēl nav momentuzņēmums, ko var atjaunot. Katram momentuzņēmumam ir pārbaudes stāvoklis, ko maina tālāk aprakstītās pārbaudes.

| Stāvoklis | Iestata | Pierāda |
|-------|--------|--------|
| `unverified` | Katrs jauns momentuzņēmums | Vēl neko |
| `verified` | Izlases pārbaude pēc izpildes, `--deep` vai tīra `--store` pārbaude | Enkura vai saglabātie gabali atbilst savām jaucējvērtībām |
| `proven` | `rdc backup check` vai `--restore-test` | Diska atslēga atver īstu saturu |
| `failed` | Jebkura pārbaude, kas atradusi problēmu | Uz to nevar paļauties |

Momentuzņēmums ar `failed` tāds paliek, līdz izdodas pārbaude, kas nolasa tos pašus datus. Glabāšanas politika patur arī katras plūsmas jaunāko `verified` un jaunāko `proven` momentuzņēmumu, un tos izdzēst nevar.

## Pārbaudes izpilde

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` ierīcē no jauna aprēķina katras šūnas jaucējvērtību.
- `--store` liek serverim no jauna aprēķināt katra saglabātā gabala jaucējvērtību un nosaukt trūkstošos vai bojātos. Pārbaude aptver repozitoriju kopā ar tā atzarojumiem un kopijām citās ierīcēs, jo tiem ir kopīgi gabali.
- `--restore-test` no krātuves atjauno enkura momentuzņēmumu ar pagaidu nosaukumu, salīdzina to un izdzēš kopiju. `--restore-to <machine>` to izpilda citur, ja avota ierīcē nepietiek brīvas vietas.
- `rdc backup check` paņem šī repozitorija jaunāko momentuzņēmumu no tā ierīces, ar diska atslēgu atver tā failu sarakstu un atjauno vienu failu pagaidu direktorijā. Atzarojumu pārbaudiet kā `name:tag`. `--path <file>` izvēlas failu. Momentuzņēmums bez saglabāta saraksta nav `proven`.

Pirmās trīs opcijas nevar apvienot. Plānotajām vienībām nav nevienas diska atslēgas, tāpēc `check` un `--restore-test` izpilda no CLI. Saprātīgs biežums ir `check` reizi mēnesī un `--restore-test` reizi ceturksnī.

## Plānotā pārbaude

`rdc backup schedule` pievieno nejauši izvēlētu šūnu izlases pārbaudi pēc katras izpildes un ikdienas taimeri, kas katrā izpildē pilnībā pārbauda vienu repozitoriju, pēc kārtas apejot visus. To pielāgo stratēģijas bloks `verify`.

## Pierādiet atjaunošanu katrā ierīcē

Ierīcei, kurā atjaunošana nekad nav izmēģināta no sākuma līdz galam, rezerves kopiju nav.

1. Izpildiet `rdc backup snapshot my-app`.
2. Apstipriniet ar `rdc backup manifests my-app -o json`.
3. Izpildiet `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Salīdziniet kopiju, tad izpildiet `rdc repo delete my-app-drill --yes`.

Strādājošais repozitorijs netiek aiztikts. Neizslēdziet līdzšinējo rezerves kopēšanas risinājumu, līdz šī pārbaude ir izdevusies.

## Labošana un glābšana

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` liek serverim vēlreiz nolasīt katru bojāto objektu, izdzēst to tikai tad, ja tas joprojām ir nepareizs, un no ierīces enkura augšupielādēt šūnu no jauna. Tas atsakās darboties, kamēr rezerves kopēšana aizņem šo līniju, atzīmē skartos momentuzņēmumus kā `failed` un beidzas ar kodu, kas nav nulle, ja enkurā trūkst gabala. `--dry-run` neko nemaina.

`--salvage` ir momentuzņēmumiem, ko nevar salabot. Tas atjauno tikai ar jaunu nosaukumu, bojātās šūnas ieraksta kā caurumus, uzskaita tos pa baitu diapazoniem un beidzas ar `restored-damaged` un kodu, kas nav nulle. Caurums repozitorija šifrēšanas galvenē padara attēlu neatveramu, bet atsevišķu failu, kas neskar bojātu šūnu, joprojām var atjaunot ar `--path`.

## Failu sarakstu atslēgas

Momentuzņēmumu failu saraksti ir aizzīmogoti ar publisko atslēgu, ko CLI instalē, kad izvieto grafiku. `rdc backup toc-key sync my-app --dry-run` to pārbauda, bet `--replace` nomaina atšķirīgu atslēgu. Momentuzņēmumu bez saraksta joprojām var atjaunot pilnībā.

## Brīdinājumi par kļūmēm

Neveiksmīgs momentuzņēmums vai pārbaude, vai plūsma, kas pārstāj ziņot, nonāk kontā kā viens ikdienas kopsavilkuma e-pasts katram abonementam, ko ieslēdz un izslēdz iestatījums Brīdinājumi par rezerves kopiju stāvokli portāla lapā Paziņojumi. `rdc machine health` parāda neveiksmīgu pārbaudi un beidzas ar kodu, kas nav nulle. Mērķi pievieno savus brīdinājumus, skatiet [Kritiskā līmeņa rezerves kopijas](/lv/docs/backup-restore-critical).

## Saistītās lapas

- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Rezerves kopiju momentuzņēmumi](/lv/docs/backup-restore-snapshots)
