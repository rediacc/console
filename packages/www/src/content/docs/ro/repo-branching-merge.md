---
title: "Îmbinarea și curățarea commiturilor"
description: "Îmbinați un fork sau un commit în altul fără să modificați un depozit activ, apoi colectați commiturile inaccesibile și verificați referințele."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: ro
sourceHash: "825a40ffd0b50bf9"
---

# Îmbinarea și curățarea commiturilor

`rdc repo merge` aduce un commit sau un fork sursă într-un fork de lucru țintă. Rezultatul este construit într-o copie și apoi pus în locul țintei, deci o îmbinare întreruptă lasă ținta inițială intactă. `rdc repo gc` și `rdc repo admin fsck` țin în ordine spațiul de commituri. Pentru modelul din spatele commiturilor și ramurilor, vedeți [Ramificare în stil Git](/ro/docs/repo-branching).

## Îmbinare

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Opțiune | Descriere |
|---|---|
| `--from <source>` | Commitul sau forkul sursă. Obligatoriu |
| `--force` | Oprește mai întâi o țintă montată sau pornită, apoi îmbină. Fără ea, o astfel de țintă este refuzată |
| `--resolve <ours\|theirs>` | Îmbinare în trei direcții, pe fișiere. Fișierele modificate în ambele părți păstrează versiunea țintei (`ours`) sau o iau pe cea a sursei (`theirs`) |
| `--base <guid>` | Strămoșul comun pentru îmbinarea în trei direcții. Implicit, commitul părinte al sursei sau commitul curent al țintei |

Fără `--resolve`, îmbinarea preia întreaga imagine a sursei, deci ținta devine identică cu sursa. Cu `--resolve`, fișierele modificate într-o singură parte sunt luate din acea parte, iar cele modificate în ambele părți urmează opțiunea. Căile în conflict sunt raportate:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Rezolvarea lucrează cu fișiere întregi. Nu produce fragmente la nivel de linie și nici marcaje de conflict.

## Colectarea commiturilor inaccesibile

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Un commit este accesibil când vârful unei ramuri sau `HEAD` duce la el prin lanțul de părinți. `gc` listează commiturile de pe sistem la care nu ajunge nicio referință și le șterge numai cu `--apply`. Un commit montat sau un fork de lucru nu este colectat niciodată. Nici datele pe care le-a înlocuit o promovare nu sunt colectate: `gc` listează separat aceste intrări `pre-promote-`, iar `rdc repo delete <name>:pre-promote-<date>` șterge una care nu mai este necesară. Scrieți întotdeauna partea de după două puncte: fără ea, numele înseamnă aplicația însăși. Comanda este atunci refuzată cât timp configurația conține un fork al aplicației, iar altfel șterge aplicația.

## Verificarea referințelor

```bash
rdc repo admin fsck -m server-1
```

`fsck` doar citește. Raportează referințele rămase fără țintă (o ramură sau `HEAD` care indică un commit ce nu există pe sistem) și commiturile orfane (commituri la care nu ajunge nicio referință). Pentru a șterge commiturile orfane, consultați mai întâi previzualizarea comenzii `rdc repo gc -m server-1`, apoi adăugați `--apply`.

## Pagini conexe

- [Ramificare în stil Git](/ro/docs/repo-branching)
- [rdc repo diff](/ro/docs/repo-diff)
