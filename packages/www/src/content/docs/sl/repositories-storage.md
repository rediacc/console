---
title: "Shramba in velikost repozitorija"
description: "Spremenite velikost repozitorija, sproščeni prostor s trim vrnite v bazen in prepustite stroju samodejno povečevanje in trim repozitorijev."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: sl
sourceHash: "b29fc2faf638eb21"
---

# Shramba in velikost repozitorija

Velikost repozitorija je zgornja meja in ne dodelitev: repozitorij uporablja prostor v shrambi podatkov samo za dejansko zapisane podatke. Upravljajo ga tri orodja: spreminjanje velikosti za zgornjo mejo, trim za vračanje sproščenih blokov v bazen in pravilo velikosti, ki oboje počne samodejno.

## Spreminjanje velikosti

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` deluje, ko je repozitorij priklopljen, in velikosti ne more zmanjšati. `repo resize` zahteva, da repozitorij najprej odklopite (`rdc repo down my-app --unmount`).

## Sproščanje prostora s trim

Brisanje datotek v repozitoriju sprosti prostor samo za ta repozitorij. `repo trim` te bloke vrne v skupni bazen shrambe podatkov, med delovanjem in brez prekinitve.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Repozitorij, ki se varnostno kopira, je preskočen in naveden v poročilu, ker se varnostna kopija še sklicuje na njegove bloke.
- Drugi trim takoj za prvim sporoči 0 bajtov. To je pričakovano.
- `--docker` nikoli ne odstrani označenih slik. `--docker-volumes` odstrani tudi neuporabljene nosilce, kar izbriše podatke, in je na voljo samo v CLI. `--docker` teče tudi med varnostnim kopiranjem.

Za temeljitejše čiščenje shrambe Docker v repozitoriju uporabite `rdc repo prune` (poskusni zagon, dokler ne dodate `--apply`).

## Samodejno pravilo velikosti

Pravilo omogoči samodejno povečevanje med delovanjem in načrtovani trim. Stroj pravila uporablja vsakih nekaj minut.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Zastavica | Pomen | Privzeto |
|---|---|---|
| `--auto-grow` | Povečaj med delovanjem, ko datotečni sistem preseže prag | izklopljeno |
| `--max-quota` | Zgornja meja samodejnega povečevanja. Obvezna z `--auto-grow`: z nastavitvijo soglašate s prekomerno dodelitvijo bazena | brez |
| `--grow-threshold` | Odstotek zasedenosti datotečnega sistema, ki sproži povečanje | 85 |
| `--grow-step` | Povečanje na korak: absolutno (`10G`) ali v odstotkih (`20%`) | 20 % |
| `--grow-when-free-bytes` | Povečaj tudi, ko prosti prostor pade pod to velikost | izklopljeno |
| `--auto-trim` | Izvajaj načrtovani trim | izklopljeno |
| `--trim-interval` | Najmanjše število ur med dvema trim | 24 |

Varovala:

- Samodejno povečevanje se ne izvede, ko je prostega prostora v bazenu manj od rezerve.
- Samodejno povečevanje med dvema povečanjema istega repozitorija počaka in nikoli ne preseže `--max-quota`.
- Nič se ne zmanjša samodejno. Zmanjšanje zgornje meje ostane ročni `repo resize`, ko repozitorij ni priklopljen.
- Nastavitev za posamezen repozitorij preglasi privzeto nastavitev za ves stroj, ponovljen `policy set` pa spremeni samo podane zastavice.

Isti ukaz nastavi tudi [omejitve virov](/sl/docs/repositories-limits).

## Povezane strani

- [Repozitoriji](/sl/docs/repositories)
- [Čiščenje](/sl/docs/pruning)
- [Spremljanje](/sl/docs/monitoring)
