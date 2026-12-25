---
title: "rdc repo diff"
description: "Prikažite razlike na razini datoteka, kao u alatu Git, između dvaju forkanih repozitorija bez ručnog montiranja i obilaženja obaju stabala."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: hr
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` ispisuje datoteke koje su se promijenile između dvaju srodnih repozitorija: forka i njegova izvornika ili bilo kojih dvaju repozitorija forkanih od zajedničkog pretka. Naredba samo čita. Izvodi se na stroju, a njezin trošak ovisi o količini promijenjenih podataka, a ne o veličini repozitorija, pa za repozitorij od 1 GB i repozitorij od 100 GB s istim izmjenama usporedba traje jednako dugo.

## Kada je koristiti

- Da vidite koje je datoteke AI agent mijenjao u forku produkcije prije nego što promjenu spojite natrag.
- Da nakon obnove potvrdite da se vratio očekivani skup datoteka i da se ništa drugo nije promijenilo.
- Da pregledate nakupljena odstupanja dugotrajnog forka.

Obje strane moraju imati zajedničkog pretka po forku, pa se nesrodni repozitoriji ne mogu uspoređivati.

## Pokretanje usporedbe

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Pozicijski argument određuje cilj usporedbe (nova strana). `--base` je stara strana, a zadana je vrijednost izvornik zabilježen u lokalnoj konfiguraciji.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` znači dodano, `M` izmijenjeno, `D` izbrisano, a `R` preimenovano.

## Opcije

| Opcija | Opis |
|---|---|
| `--base <ref>` | Repozitorij s kojim se uspoređuje |
| `--name-only` | Jedna putanja po retku, bez slova stanja |
| `--stat` | Promjena u bajtovima i blokovima po datoteci, uz ukupan zbroj |
| `--content [path]` | Objedinjeni diff jedne tekstne datoteke. Za binarne datoteke ispisuje `Binary files differ` |
| `--fast` | Preskače provjeru sadržaja. Brže je, ali datoteka može biti pogrešno prijavljena kao izmijenjena |
| `-o json` | Strukturirani izlaz za skripte i agente |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON izlaz

Rezultat se nalazi u polju `data` standardne ovojnice ([Referenca za JSON izlaz](/hr/docs/ai-agents-json-output)): brojači `added`, `modified`, `deleted` i `renamed`, `total_bytes_changed` i polje `entries`. Napredak se ispisuje na stderr, pa stdout ostaje čist za `jq`.

| Polje zapisa | Opis |
|---|---|
| `status` | `A`, `M`, `D` ili `R` |
| `path`, `old_path` | Putanja na ciljnoj strani. `old_path` pojavljuje se kod preimenovanja |
| `type` | `file`, `dir`, `symlink` ili `other` |
| `old_size`, `size` | Veličina u bajtovima na svakoj strani |
| `bytes_changed`, `blocks_changed` | Količina promijenjenih podataka, zaokružena naviše na cijele blokove |
| `content_changed` | Je li se promijenio sadržaj, a ne samo metapodaci |
| `mode_changed`, `uid_changed`, `gid_changed` | Promjene metapodataka, uz staru i novu vrijednost kad su istinite |
| `old_target`, `new_target` | Ciljevi simboličkih veza, za promijenjene simboličke veze |

## Ograničenja

- Preimenovanje se prepoznaje samo kad ista datoteka zadrži svoj identitet. Brisanje i ponovno stvaranje prikazuju se kao brisanje i dodavanje.
- `--content` radi samo s tekstnim datotekama.
- Jako fragmentiran datotečni sustav produljuje izvođenje čak i kad se promijenilo malo bajtova.

## Povezano

- [Grananje kao u Gitu](/hr/docs/repo-branching)
- [Repozitoriji](/hr/docs/repositories)
- [Git diff za šifrirane slike diska](/hr/blog/git-diff-for-encrypted-disk-images)
