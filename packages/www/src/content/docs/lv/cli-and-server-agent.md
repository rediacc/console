---
title: "CLI un servera aģents"
description: "Kas darbojas darbstacijā, kas darbojas serverī un kāpēc ikdienas darbam vajag tikai rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: lv
sourceHash: "fc35718b4066450d"
---

# CLI un servera aģents

Rediacc ir divas daļas. `rdc` CLI darbojas darbstacijā, un Rediacc aģents darbojas katrā serverī. Ar roku instalē tikai `rdc`. Katru uzdevumu sāk no `rdc`.

| | rdc | Rediacc aģents |
|---|-----|-------|
| **Darbojas** | Darbstacijā | Katrā serverī |
| **Savienojas ar** | SSH | Saņem darbu no `rdc` |
| **Lieto** | Visi | To vada `rdc`, ar roku nekas nav jādarbina |
| **Instalēšana** | Instalē ar roku | Instalē un atjaunina `rdc` |

> Ikdienas darbs pilnībā notiek ar `rdc`.

## Kā tie strādā kopā

Katra `rdc` komanda visu darbu izdara no darbstacijas:

1. Nolasa lokālo konfigurāciju (`~/.config/rediacc/rediacc.json`)
2. Savienojas ar serveri, izmantojot SSH
3. Atjaunina Rediacc aģentu serverī, ja vajag jaunāku versiju
4. Izpilda darbību serverī
5. Atgriež rezultātu terminālī

Darbplūsmā nav ne manuālas SSH sesijas, ne instalēšanas soļa serverī.

## Parastam darbam lietojiet `rdc`

Visus biežākos uzdevumus veic ar `rdc` darbstacijā:

```bash
# Iestatīt jaunu serveri
rdc machine setup server-1

# Izveidot un palaist repozitoriju
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Apturēt repozitoriju
rdc repo down my-app

# Pārbaudīt ierīces stāvokli
rdc machine health server-1
```

Pilnu gaitu skatiet lapā [Ātrais sākums](/lv/docs/quick-start).

Interaktīvu čaulu serverī atveriet ar `rdc term connect server-1`. Neliels komandu kopums darbam tieši serverī, piemēram, avārijas atkopšanai, kad darbstacija nevar savienoties, ir uzskaitīts lapā [Servera uzziņa](/lv/docs/server-reference). Šīm komandām vajag root tiesības (`sudo`).

## Eksperimentāli: `rdc ops` (lokālās virtuālās mašīnas)

`rdc ops` darbstacijā pārvalda lokālu virtuālo mašīnu klasteri:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Izpildās caur lokālo adapteri.

Šīs komandas izpildās lokāli, nevis izmantojot SSH. Pilnu dokumentāciju skatiet lapā [Eksperimentālās virtuālās mašīnas](/lv/docs/experimental-vms).

## Piezīme par Rediaccfile

`Rediaccfile` savus pakalpojumus palaiž un aptur ar `renet compose -- ...`, kas ir Rediacc aģenta komanda. Rediaccfile funkcijas izpildās serverī, kur aģents jau ir instalēts, tāpēc viens un tas pats fails darbojas visās ierīcēs.

No darbstacijas darba slodzes palaidiet un apturiet ar `rdc repo up` un `rdc repo down`.
