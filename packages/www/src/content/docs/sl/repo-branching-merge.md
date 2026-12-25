---
title: "Združevanje in čiščenje commitov"
description: "Združite en fork ali commit v drugega, ne da bi spreminjali delujoči repozitorij, nato počistite nedosegljive commite in preverite sklice."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: sl
sourceHash: "825a40ffd0b50bf9"
---

# Združevanje in čiščenje commitov

`rdc repo merge` združi izvorni commit ali fork v ciljni delovni fork. Rezultat se zgradi v kopiji, ki nato zamenja cilj, zato prekinjeno združevanje pusti prvotni cilj nedotaknjen. `rdc repo gc` in `rdc repo admin fsck` skrbita, da je shramba commitov urejena. Model commitov in vej je opisan na strani [Vejanje kot v Git](/sl/docs/repo-branching).

## Združevanje

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Možnost | Opis |
|---|---|
| `--from <source>` | Izvorni commit ali fork. Obvezno |
| `--force` | Najprej ugasne priklopljen ali delujoč cilj, nato združi. Brez nje je tak cilj zavrnjen |
| `--resolve <ours\|theirs>` | Tristransko združevanje po datotekah. Datoteke, spremenjene na obeh straneh, obdržijo različico cilja (`ours`) ali prevzamejo različico izvora (`theirs`) |
| `--base <guid>` | Skupni prednik za tristransko združevanje. Privzeto predhodnik izvornega commita ali trenutni commit cilja |

Brez `--resolve` združevanje vzame celotno izvorno sliko, zato cilj postane enak izvoru. Z `--resolve` se datoteke, spremenjene samo na eni strani, vzamejo s te strani, datoteke, spremenjene na obeh, pa sledijo zastavici. Poti v sporu so navedene:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Razreševanje deluje na celih datotekah. Ne ustvarja odsekov na ravni vrstic niti oznak sporov.

## Čiščenje nedosegljivih commitov

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Commit je dosegljiv, kadar do njega po verigi predhodnikov vodi vrh veje ali `HEAD`. `gc` izpiše commite na stroju, ki jih ne doseže noben sklic, in jih izbriše samo z `--apply`. Priklopljen commit ali delovni fork se nikoli ne izbriše. Prav tako se ne izbrišejo podatki, ki jih je nadomestil promote: `gc` te vnose `pre-promote-` navede v ločenem seznamu, vnos, ki ni več potreben, pa izbriše ukaz `rdc repo delete <name>:pre-promote-<date>`. Del za dvopičjem vedno napišite: brez njega ime pomeni aplikacijo samo. Ukaz je takrat zavrnjen, dokler konfiguracija vsebuje fork te aplikacije, sicer pa izbriše aplikacijo.

## Preverjanje sklicev

```bash
rdc repo admin fsck -m server-1
```

`fsck` samo bere. Poroča o visečih sklicih (veja ali `HEAD`, ki kaže na commit, ki ga ni na stroju) in o osirotelih commitih (commiti, ki jih ne doseže noben sklic). Če želite izbrisati osirotele commite, si najprej oglejte predogled ukaza `rdc repo gc -m server-1`, nato dodajte `--apply`.

## Povezane strani

- [Vejanje kot v Git](/sl/docs/repo-branching)
- [rdc repo diff](/sl/docs/repo-diff)
