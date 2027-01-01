---
title: "Prenos razlik s push in pull"
description: "Med stroji prenesite samo spremenjene bloke repozitorija z uporabo nespremenljive osnove, ki je na obeh koncih."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: sl
sourceHash: "d8c930220364651e"
---

# Prenos razlik s push in pull

Kadar je ista nespremenljiva osnova na dveh strojih, `rdc repo push` in `rdc repo pull` namesto celotne šifrirane slike preneseta samo spremenjene bloke. Repozitorij velikosti 1 GB z nekaj spremenjenimi bloki se prenese v le nekaj megabajtih.

## Samodejni prenos razlik

V običajnem primeru zastavica ni potrebna. Po polnem prenosu s push CLI poslano sliko ohrani kot nespremenljivo osnovo na obeh strojih in si to zabeleži. Naslednji push tega repozitorija pošlje samo razliko.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Ponovni polni push obstoječega forka zahteva `--force`, ker to zamenja celotno sliko.

## Določitev osnove

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` navede nespremenljiv commit, ki obstaja na obeh strojih. Na obeh koncih mora biti enak, kar zagotavlja commit ali fork z `--immutable`.
- `--strategy <auto|physical|shared>` določa, kako se zaznajo spremenjeni bloki. `auto` je skoraj vedno prava izbira.
- `pull --force` prepiše obstoječi lokalni repozitorij.

## Omejitve

- Prenos razlik deluje samo med stroji. Push v objektno shrambo v oblaku vedno pošlje celotno sliko.
- Osnova mora biti na obeh strojih in do bajta enaka.

Praktičen primer je v [vadnici o prenosu razlik](/sl/docs/tutorial-delta-transfer).

## Povezane strani

- [Vejanje kot v Git](/sl/docs/repo-branching)
- [Selitev repozitorija](/sl/docs/repositories-migrate)
