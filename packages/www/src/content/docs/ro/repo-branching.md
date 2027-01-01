---
title: "Ramificare în stil Git"
description: "Tratați forkurile ca pe commituri Git: înghețați un fork într-un commit imuabil, numiți ramuri, faceți checkout din commituri în forkuri în care se poate scrie și parcurgeți istoricul."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: ro
sourceHash: "bc3cbc366cf18cbc"
---

# Ramificare în stil Git

Rediacc transformă forkurile, create pe loc, într-un istoric în stil Git. Un **commit** este un fork înghețat, în care nu se mai schimbă niciun octet și care nu poate fi montat. O **ramură** este un nume care indică un commit. `rdc repo checkout` transformă un commit înapoi într-un fork în care se poate scrie, iar `rdc repo merge` combină două linii de istoric.

Sistemul păstrează commiturile. Configurația locală a CLI-ului păstrează numele ramurilor, `HEAD` și reflogul, la fel cum separă Git obiectele de referințe.

## Când folosiți ramificarea

- Înghețați un fork care merită păstrat, de exemplu rezultatul unei execuții a unui agent AI într-un fork al producției, și dați-i un nume.
- Faceți un commit înainte de o migrare riscantă, ca să aveți un punct de revenire care nu se poate schimba.
- Comparați orice două commituri cu [`rdc repo diff`](/ro/docs/repo-diff).
- Îmbinați înapoi o linie de lucru revizuită cu [`rdc repo merge`](/ro/docs/repo-branching-merge).

Pentru o copie de unică folosință este de ajuns un simplu `rdc repo fork`. Commiturile merită atunci când o stare trebuie numită sau livrată.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Forkul trebuie să fie montat. Commitul consemnează mesajul, autorul, ora și părintele, iar forkul de lucru continuă neschimbat. Un commit pe un depozit imuabil este refuzat: faceți mai întâi checkout într-un fork în care se poate scrie.

## Ramură

```bash
rdc repo branch my-app:work --branch staging
```

Comanda consemnează doar un nume în configurația locală. Forkul are nevoie de cel puțin un commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Prima formă face checkout dintr-un commit după GUID-ul lui întreg, pe care îl afișează `rdc repo commit`. Un GUID prescurtat nu este găsit. Cu `--from`, primul argument este numele unei ramuri de pe acel fork de lucru. Checkoutul este aproape instantaneu, oricât de mare ar fi depozitul.

## Parcurgerea istoricului

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` citește lanțul de părinți consemnat la momentul commitului, fără să monteze nimic, de la cel mai nou. Rezultatul JSON are `success`, `start` și un tablou `entries`. Fiecare intrare are `guid`, `parent`, `immutable` și, când sunt stabilite, `message`, `author` și `committed_at`.

## Forkuri imuabile

`rdc repo fork --immutable` creează un fork înghețat într-un singur pas, fără un commit separat. Este util ca bază care trebuie să fie identică pe două sisteme pentru [transferul delta](/ro/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Limitări

- Numele ramurilor, `HEAD` și reflogul se află în configurația locală, nu pe sistem. Trimiterea unui commit transferă commitul, nu și numele ramurii.
- Un commit nu poate fi montat. Faceți checkout ca să îl rulați sau să îl editați.
- Istoricul este un singur lanț de părinți. `log` se oprește la un commit ale cărui metadate lipsesc de pe sistemul interogat.

## Pagini conexe

- [Îmbinare și curățare](/ro/docs/repo-branching-merge)
- [Push și pull delta](/ro/docs/repo-branching-delta)
- [rdc repo diff](/ro/docs/repo-diff)
- [Depozite](/ro/docs/repositories)
- [Tutorial de ramificare](/ro/docs/tutorial-branching)
