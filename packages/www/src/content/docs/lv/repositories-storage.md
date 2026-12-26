---
title: "Repozitorija krātuve un izmēri"
description: "Mainiet repozitorija izmēru, ar trim atdodiet atbrīvoto vietu pūlam un ļaujiet ierīcei automātiski palielināt repozitorijus un veikt tiem trim."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: lv
sourceHash: "b29fc2faf638eb21"
---

# Repozitorija krātuve un izmēri

Repozitorija izmērs ir maksimums, nevis rezervēta vieta: repozitorijs izmanto datu krātuves vietu tikai faktiski ierakstītiem datiem. To pārvalda trīs rīki: izmēra maiņa nosaka maksimumu, trim atdod atbrīvotos blokus pūlam, un izmēru politika abus dara automātiski.

## Izmēra maiņa

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` darbojas, kamēr repozitorijs ir piemontēts, bet samazināt ar to nevar. `repo resize` prasa, lai repozitorijs vispirms būtu atmontēts (`rdc repo down my-app --unmount`).

## Vietas atgūšana ar trim

Failu dzēšana repozitorijā atbrīvo vietu tikai šim repozitorijam. `repo trim` atdod šos blokus koplietotajam datu krātuves pūlam, repozitorijam darbojoties un bez dīkstāves.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Repozitoriju, kuram notiek aktīva rezerves kopēšana, izlaiž un par to ziņo, jo rezerves kopija vēl atsaucas uz tā blokiem.
- Otrs trim tūlīt pēc pirmā ziņo par 0 baitiem. Tā tam jābūt.
- `--docker` nekad nenoņem tagotus attēlus. `--docker-volumes` noņem arī neizmantotos sējumus, tātad dzēš datus, un ir pieejams tikai CLI. `--docker` darbojas arī rezerves kopēšanas laikā.

Rūpīgākai repozitorija Docker krātuves tīrīšanai izmantojiet `rdc repo prune` (bez `--apply` tā ir tikai izmēģinājuma palaišana).

## Automātiska izmēru politika

Politika ieslēdz automātisku palielināšanu darbības laikā un plānotu trim. Ierīce politikas piemēro ik pēc dažām minūtēm.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Karodziņš | Nozīme | Noklusējums |
|---|---|---|
| `--auto-grow` | Palielināt darbības laikā, kad failu sistēma pārsniedz slieksni | izslēgts |
| `--max-quota` | Automātiskās palielināšanas griesti. Obligāts kopā ar `--auto-grow`: to iestatot, jūs piekrītat, ka kopā var tikt piešķirts vairāk vietas, nekā ir pūlā | nav |
| `--grow-threshold` | Aizņemtās failu sistēmas procenti, kas izraisa palielināšanu | 85 |
| `--grow-step` | Pieaugums vienā solī: absolūts (`10G`) vai procentos (`20%`) | 20 % |
| `--grow-when-free-bytes` | Palielināt arī tad, kad brīvā vieta nokrītas zem šī lieluma | izslēgts |
| `--auto-trim` | Veikt plānotu trim | izslēgts |
| `--trim-interval` | Mazākais stundu skaits starp trim reizēm | 24 |

Drošības ierobežojumi:

- Automātiskā palielināšana atsakās, ja pūla brīvā vieta ir mazāka par rezervi.
- Automātiskā palielināšana nogaida starp divām viena repozitorija palielināšanas reizēm un nekad nepārsniedz `--max-quota`.
- Nekas netiek samazināts automātiski. Maksimuma samazināšana paliek manuāls `repo resize`, kad repozitorijs ir atmontēts.
- Atsevišķa repozitorija iestatījums ir svarīgāks par visas ierīces noklusējumu, un atkārtota `policy set` maina tikai norādītos karodziņus.

Ar to pašu komandu iestata [resursu ierobežojumus](/lv/docs/repositories-limits).

## Saistītās lapas

- [Repozitoriji](/lv/docs/repositories)
- [Tīrīšana](/lv/docs/pruning)
- [Uzraudzība](/lv/docs/monitoring)
