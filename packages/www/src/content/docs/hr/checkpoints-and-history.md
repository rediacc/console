---
title: "Kontrolne točke i povijest"
description: "Što kontrolna točka sprema, kako čitati povijest i promjene, kako se vratiti na novoj kopiji i koliko svaka kontrolna točka košta u vašem paketu."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: hr
sourceHash: "895d77c23b59d58b"
---

# Kontrolne točke i povijest

**Kontrolna točka** spremljeno je stanje cijelog repozitorija: aplikacije, njezine baze podataka i datoteka zajedno. `rdc repo commit` stvara je u trenu pri bilo kojoj veličini repozitorija, jer kontrolna točka dijeli sve nepromijenjene podatke s radnom kopijom. Kontrolne točke daju operateru, ili AI agentu koji za njega radi, povijest koju može čitati, način da vidi što se promijenilo i siguran put natrag.

## Što je kontrolna točka

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Radna kopija mora biti montirana, a može biti i pokrenuta. Kontrolna točka bilježi poruku, autora, vrijeme i nadređenu kontrolnu točku, pa kontrolne točke tvore povijest. Radna kopija nastavlja nepromijenjena. Naredba ispisuje GUID kontrolne točke i u lokalnoj konfiguraciji bilježi gdje se kontrolna točka nalazi.

Kontrolna točka može se samo čitati. Ne može se montirati ni pokrenuti i ništa je kasnije ne može promijeniti, zbog čega je pouzdana točka na koju se možete vratiti. Da biste je pokrenuli ili uredili, napravite od nje novu kopiju naredbom checkout (pogledajte [Povratak](#go-back)).

## Konzistentnost kao nakon pada

Kontrolna točka pokrenute aplikacije konzistentna je kao nakon pada: sadrži ono što bi iznenadni nestanak struje ostavio na disku. Baze podataka koje vode dnevnik promjena (journal ili write-ahead log; PostgreSQL, MySQL, SQLite i većina drugih) oporave se iz tog stanja pri sljedećem pokretanju, kao i nakon nestanka struje. Zapisi koji su još u memoriji aplikacije nisu u kontrolnoj točki. Za potpuno mirno stanje prije commita zaustavite aplikaciju naredbom `rdc repo down`.

## Čitanje povijesti

```bash
rdc repo log my-app:work
```

`log` ispisuje kontrolne točke iza radne kopije, od najnovije, svaku s porukom, autorom i vremenom. Čita samo zapise povijesti, pa ništa ne otključava i ostaje brz bez obzira na broj kontrolnih točaka.

## Što se promijenilo

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` ispisuje datoteke koje su dodane, izmijenjene, izbrisane ili preimenovane između dva povezana stanja, na primjer kontrolne točke i radne kopije ili dviju kontrolnih točaka. Radi bez čitanja podataka repozitorija, pa zahtjevnost ovisi o veličini promjene, a ne o veličini repozitorija. `--content <path>` prikazuje razlike po retcima u jednoj tekstnoj datoteci. Sve mogućnosti opisane su u [rdc repo diff](/hr/docs/repo-diff).

## Povratak

Povratak nikad ništa ne prepisuje. `checkout` kopira kontrolnu točku u **novu** kopiju u koju se može pisati, a radna kopija i sve kontrolne točke ostaju kakve su bile:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Prvi argument naziv je grane na radnoj kopiji (pogledajte [Nazivi grana](#branch-names)) ili, bez `--from`, cijeli GUID kontrolne točke, onakav kakav ispisuju `rdc repo commit` i `rdc repo log`. Zapisan kao `<guid>@<machine>`, navodi i stroj na kojem se kontrolna točka nalazi. Pokrenite novu kopiju, provjerite je i zadržite je ili izbrišite. Kad treba zamijeniti produkciju, `rdc repo promote my-app:rollback-test` čini je produkcijskim repozitorijem. Promote je destruktivan jer zamjenjuje ono što produkcija sadrži, dakle mijenja grand repozitorij i uvijek traži odobrenje, to jest dodir pristupnog ključa kad je konfiguracija u [pohrani konfiguracija](/hr/docs/config-storage).

## Spajanje

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Spajanje je namjerno grubo. Bez `--resolve` odredište preuzima cijelo izvorno stanje. Uz `--resolve ours` ili `--resolve theirs`, datoteke promijenjene na jednoj strani uzimaju se s te strane, a datoteke promijenjene na obje strane uzimaju se u cijelosti sa strane koju zastavica navodi. Nema spajanja po retcima ni oznaka sukoba. Pogledajte [Spajanje i čišćenje](/hr/docs/repo-branching-merge).

## Čišćenje

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Ništa se ne uklanja automatski: nema pravila čuvanja. Kontrolna točka zauzima prostor samo za podatke koji su se promijenili nakon nje, ali to se zbraja, pa pohrana raste sa svakom kontrolnom točkom dok se ne pokrene `gc`. `gc` briše kontrolne točke do kojih ne vodi nijedan naziv grane ni `HEAD`, i to samo uz `--apply`. Ne dira ono što je promote zamijenio, to jest unose s oznakom `pre-promote-`.

## Nazivi grana

```bash
rdc repo branch my-app:work --branch before-migration
```

Naziv grane pokazuje na najnoviju kontrolnu točku radne kopije, pa ga `checkout` može navesti umjesto GUID-a. Nazivi grana, `HEAD` i zapis prijašnjih položaja nalaze se u lokalnoj CLI konfiguraciji, a ne na stroju, što je ista podjela koju git radi između objekata i refova. Slanje kontrolne točke na drugi stroj prenosi kontrolnu točku, ali ne i nazive njezinih grana.

## Za AI agente

[MCP poslužitelj](/hr/docs/ai-agents-mcp) nudi iste operacije kao alate: `repo_commit`, `repo_log`, `repo_diff` i `repo_checkout`. Agent može prije rizičnog koraka napraviti kontrolnu točku, pročitati što je njegov rad promijenio i krenuti ispočetka od kontrolne točke na novoj kopiji, bez diranja produkcije. Mijenjanje produkcijskog repozitorija ostaje odbijeno dok čovjek to ne dopusti; pogledajte [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety).

## Koliko košta kontrolna točka

Svaka kontrolna točka novi je repozitorij s vlastitom licencom, a jednako tako i svaki checkout.

- **S korisničkim računom** (besplatni korisnički račun ili plaćeni paket) svaka kontrolna točka i svaki checkout troše po jedno postavljanje na poslužitelju iz mjesečne kvote paketa. [Ograničenja paketa](/hr/docs/subscription-licensing) navode broj postavljanja mjesečno. Jedna kontrolna točka troši točno jedno postavljanje, a kasnije produljenje njezine licence ne troši nijedno.
- **Kontrolne točke ne broje se u ograničenje broja repozitorija.** Ograničenje broji samo izvorne repozitorije, pa se zbog duge povijesti ono nikad ne prekoračuje.
- **Bez korisničkog računa** (Besplatna licenca) svaka kontrolna točka i svaki checkout koriste po jednu od 3 besplatne licence koje stroj smije imati istodobno, a svaka vrijedi 48 sati.

Više kontrolnih točaka jedan je razlog za prelazak na plaćeni paket: veća kvota postavljanja pokriva česte kontrolne točke, na primjer jednu prije svakog pokretanja agenta.

**Povezano:** [Grananje kao u Gitu](/hr/docs/repo-branching), [rdc repo diff](/hr/docs/repo-diff), [Vodič: grananje](/hr/docs/tutorial-branching), [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety).
