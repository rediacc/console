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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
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

Dodatnom lokalnom spremištu podataka, onome koje ispisuje `rdc datastore list`, veličina se mijenja dok ne radi. Zaustavite njegove repozitorije, odvojite ga, promijenite mu veličinu i ponovno ga priključite:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Ako se promjena veličine prekine, ponovno pokrenite istu naredbu. Ona dovršava ono što je preostalo.

Spremište podataka na Cephu može se samo povećavati, i povećava se dok je priključeno. Pokrenite ovo na stroju koji ga drži:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Spremište podataka koje stvara `rdc machine setup` nije na tom popisu. Proširite ga dok je u upotrebi, na samom stroju:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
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
| Preuzimanje sa stroja kojeg više nema | `rdc datastore attach <datastore> --to <machine> --force` |
| Odvajanje od stroja | `rdc datastore detach <datastore>` |
| Fork spremišta podataka | `rdc datastore fork <datastore> --tag <tag>` |
| Brisanje | `rdc datastore delete <datastore>` |

Spremište podataka na Cephu u svakom trenutku pripada jednom stroju. `--force` starom stroju oduzima pristup, a kad se on vrati, ne dira spremište podataka. Za to je potrebna aktualna verzija na svakom stroju koji koristi spremište podataka: ažurirajte svaki naredbom `rdc machine setup <machine>` i jednom ga ponovno pokrenite. Starija verzija ne zna čije je spremište podataka i može ga montirati drugi put, što uništava podatke. Osim toga, koristi jednu Ceph vezu za sva svoja spremišta podataka, pa se oduzimanjem pristupa jednome zaustavljaju i ostala.

Kad nijedan stroj nije zapisan kao vlasnik, moguće je da je spremište podataka posljednja koristila starija verzija, i sam `--force` se odbija. Dodajte `--old-machine-is-gone` samo kad taj stroj ostaje isključen ili više nikada ne pokreće svoju staru verziju. Fork se ne može preuzeti sa stroja kojeg više nema: napravite novi fork njegova izvornika.

Ceph ključ svakog stroja treba ovlasti `mon 'profile rbd'` i `osd 'profile rbd pool=<pool>'`. Sa suženim ključem spremište podataka nakon ponovnog pokretanja ostaje odvojeno, a `--force` se odbija.

## Povezano

- [Postavljanje stroja](/hr/docs/setup) za početak u tri naredbe
- [Arhitektura](/hr/docs/architecture) za usporedbu dviju pozadina
- [Kubernetes](/hr/docs/kubernetes) za klastere i trajne volumene
- [Repozitoriji](/hr/docs/repositories) za stvaranje i promjenu veličine repozitorija
