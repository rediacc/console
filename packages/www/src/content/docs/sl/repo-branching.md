---
title: "Vejanje kot v Git"
description: "Obravnavajte forke kot commite Git: zamrznite fork v nespremenljiv commit, poimenujte veje, commite prevzemite v zapisljive forke in preglejte zgodovino."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: sl
sourceHash: "bc3cbc366cf18cbc"
---

# Vejanje kot v Git

Rediacc hipne forke spremeni v zgodovino, podobno Git. **Commit** je zamrznjen, bajtno stabilen fork, ki ga ni mogoče priklopiti. **Veja** je ime, ki kaže na commit. `rdc repo checkout` commit spremeni nazaj v zapisljiv fork, `rdc repo merge` pa združi dve liniji zgodovine.

Commite hrani stroj. Lokalna konfiguracija CLI hrani imena vej, `HEAD` in reflog, kar je enaka delitev, kot jo Git naredi med objekti in referencami.

## Kdaj to uporabiti

- Zamrznite fork, ki ga je vredno obdržati, na primer rezultat zagona agenta UI v forku produkcije, in ga poimenujte.
- Pred tvegano migracijo naredite commit, da dobite točko za povrnitev, ki se ne more spremeniti.
- Primerjajte katera koli dva commita z [`rdc repo diff`](/sl/docs/repo-diff).
- Pregledano delo združite nazaj z [`rdc repo merge`](/sl/docs/repo-branching-merge).

Za kopijo za enkratno uporabo zadostuje navaden `rdc repo fork`. Commit se splača, ko je stanje vredno poimenovati ali poslati drugam.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Fork mora biti priklopljen. Commit zabeleži sporočilo, avtorja, čas in predhodnika, delovni fork pa teče naprej nespremenjen. Commit nespremenljivega repozitorija je zavrnjen: najprej ga prevzemite v zapisljiv fork.

## Veja

```bash
rdc repo branch my-app:work --branch staging
```

To samo zabeleži ime v lokalni konfiguraciji. Fork potrebuje vsaj en commit.

## Prevzem (checkout)

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Prva oblika prevzame commit po njegovem celotnem GUID, ki ga izpiše `rdc repo commit`. Skrajšanega GUID ni mogoče najti. Z `--from` je prvi argument ime veje na tem delovnem forku. Prevzem je skoraj hipen pri kateri koli velikosti repozitorija.

## Pregled zgodovine

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` bere verigo predhodnikov, zabeleženo ob commitu, ne da bi kar koli priklopil, najnovejše najprej. Rezultat JSON ima `success`, `start` in polje `entries`. Vsak vnos ima `guid`, `parent`, `immutable` in, če so nastavljeni, `message`, `author` in `committed_at`.

## Nespremenljivi forki

`rdc repo fork --immutable` v enem koraku ustvari zamrznjen fork, brez ločenega commita. Uporaben je kot osnova, ki mora biti za [prenos razlik](/sl/docs/repo-branching-delta) enaka na dveh strojih.

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Omejitve

- Imena vej, `HEAD` in reflog so v lokalni konfiguraciji, ne na stroju. Prenos commita na drug stroj prenese commit, ne imena veje.
- Commita ni mogoče priklopiti. Za zagon ali urejanje ga prevzemite.
- Zgodovina je ena sama veriga predhodnikov. `log` se ustavi pri commitu, katerega metapodatkov na poizvedovanem stroju ni.

## Povezane strani

- [Združevanje in čiščenje](/sl/docs/repo-branching-merge)
- [Prenos razlik s push in pull](/sl/docs/repo-branching-delta)
- [rdc repo diff](/sl/docs/repo-diff)
- [Repozitoriji](/sl/docs/repositories)
- [Vadnica o vejanju](/sl/docs/tutorial-branching)
