---
title: "Spremišta podataka"
description: "Odredite veličinu, povećajte i odaberite pozadinu za spremište koje sadrži šifrirane repozitorije."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: hr
sourceHash: "8b5c69a747065ee2"
---

# Spremišta podataka

Spremište podataka je prostor za pohranu na stroju koji sadrži njegove šifrirane repozitorije. `rdc machine setup` prema zadanim postavkama stvara lokalno spremište podataka na vlastitom disku poslužitelja. Ta pozadina odgovara gotovo svakom postavljanju na jednom stroju i ne traži ništa osim poslužitelja.

## Veličina spremišta podataka

`--datastore-size` uz `rdc machine setup` prima postotak dostupnog diska (`95%`, zadano) ili apsolutnu veličinu poput `50G` ili `1T`. Veličina repozitorija određuje se zasebno pri naredbi `repo create` i može rasti tijekom rada, pa nije potrebno rezervirati više nego što treba.

Provjera slobodnog prostora na stroju:

```bash
rdc machine status server-1 --system
```

## Povećanje spremišta podataka

Promijenite veličinu tijekom rada i navedite spremište podataka koje ispisuje `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Volumeni repozitorija unutar spremišta podataka povećavaju se zasebno naredbom `rdc repo expand` (pokrenut) ili `rdc repo resize` (zaustavljen).

## Ceph za zajedničku pohranu

Za zajedničku ili proširivu pohranu stvorite spremište podataka na vanjskom Ceph klasteru. Takvo se spremište nalazi na blokovnoj slici sustava Ceph (RBD), može se premještati među strojevima, a forkovi na njemu jednako su brzi kao na lokalnom.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Opcija | Opis |
|--------|-------------|
| `--backend <type>` | `local` (na vlastitom disku stroja, ostaje na stroju) ili `rbd` (Ceph, može se premještati među strojevima) |
| `--pool <name>` | Ceph pool, zadano `rbd` |
| `--image <name>` | Naziv RBD slike, zadano naziv spremišta podataka |
| `--cluster <name>` | Veže spremište podataka uz Kubernetes klaster; tada sadrži samo Kubernetes repozitorije |

U konfiguraciju se spremaju samo nazivi poola i slike. Ceph ključevi (keyring) ostaju na strojevima.

## Stvaranje repozitorija na imenovanom spremištu podataka

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Premještanje ili uklanjanje spremišta podataka

| Zadatak | Naredba |
|------|---------|
| Prikaz stanja | `rdc datastore status <datastore>` |
| Priključivanje drugom stroju | `rdc datastore attach <datastore> --to <machine>` |
| Odvajanje od stroja | `rdc datastore detach <datastore>` |
| Fork spremišta podataka | `rdc datastore fork <datastore> --tag <tag>` |
| Brisanje | `rdc datastore delete <datastore>` |

## Povezano

- [Postavljanje stroja](/hr/docs/setup) za početak u tri naredbe
- [Arhitektura](/hr/docs/architecture) za usporedbu dviju pozadina
- [Kubernetes](/hr/docs/kubernetes) za klastere i trajne volumene
- [Repozitoriji](/hr/docs/repositories) za stvaranje i promjenu veličine repozitorija
