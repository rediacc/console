---
title: "Grananje kao u Gitu"
description: "Koristite forkove kao Git commitove: zamrznite fork u nepromjenjivi commit, imenujte grane, izdvajajte commitove u forkove za pisanje i pregledajte povijest."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: hr
sourceHash: "bc3cbc366cf18cbc"
---

# Grananje kao u Gitu

Rediacc trenutačne forkove pretvara u povijest nalik Gitovoj. **Commit** je zamrznut fork, stabilan do bajta, koji se ne da montirati. **Grana** je naziv koji pokazuje na commit. `rdc repo checkout` pretvara commit natrag u fork za pisanje, a `rdc repo merge` spaja dvije linije povijesti.

Stroj čuva commitove. Lokalna konfiguracija CLI-ja čuva nazive grana, `HEAD` i reflog, što je ista podjela koju Git pravi između objekata i referenci.

## Kada ga koristiti

- Zamrznite i imenujte fork koji vrijedi sačuvati, na primjer rezultat rada AI agenta na forku produkcije.
- Napravite commit prije rizične migracije kako biste dobili točku povratka koja se ne može promijeniti.
- Usporedite bilo koja dva commita pomoću [`rdc repo diff`](/hr/docs/repo-diff).
- Spojite pregledanu liniju rada natrag pomoću [`rdc repo merge`](/hr/docs/repo-branching-merge).

Za privremenu kopiju dovoljan je obični `rdc repo fork`. Commitovi se isplate kada je neko stanje vrijedno imenovanja ili slanja.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Fork mora biti montiran. Commit bilježi poruku, autora, vrijeme i roditelja, a radni fork nastavlja nepromijenjen. Commit nepromjenjivog repozitorija odbija se: najprije ga izdvojite u fork za pisanje.

## Grana

```bash
rdc repo branch my-app:work --branch staging
```

Ovo samo bilježi naziv u lokalnoj konfiguraciji. Fork treba imati barem jedan commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Prvi oblik izdvaja commit po njegovu cijelom GUID-u, koji ispisuje `rdc repo commit`. Skraćeni GUID ne pronalazi se. Uz `--from` prvi je argument naziv grane na tom radnom forku. Checkout je gotovo trenutačan bez obzira na veličinu repozitorija.

## Pregled povijesti

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` čita lanac roditelja zabilježen pri commitu, bez montiranja ičega, od najnovijeg. JSON rezultat sadrži `success`, `start` i niz `entries`. Svaki zapis ima `guid`, `parent`, `immutable` i, ako su postavljeni, `message`, `author` i `committed_at`.

## Nepromjenjivi forkovi

`rdc repo fork --immutable` stvara zamrznut fork u jednom koraku, bez zasebnog commita. Koristan je kao osnova koja mora biti identična na dva stroja za [prijenos razlika](/hr/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Ograničenja

- Nazivi grana, `HEAD` i reflog nalaze se u lokalnoj konfiguraciji, a ne na stroju. Slanjem commita prenosi se commit, a ne naziv grane.
- Commit se ne može montirati. Izdvojite ga da biste ga pokrenuli ili uređivali.
- Povijest je jedan lanac roditelja. `log` staje na commitu čiji metapodaci nedostaju na upitanom stroju.

## Povezano

- [Spajanje i čišćenje](/hr/docs/repo-branching-merge)
- [Push i pull razlika](/hr/docs/repo-branching-delta)
- [rdc repo diff](/hr/docs/repo-diff)
- [Repozitoriji](/hr/docs/repositories)
- [Vodič: grananje](/hr/docs/tutorial-branching)
