---
title: "Pohrana i šifriranje"
description: "Kako su repozitoriji šifrirani u mirovanju ključem koji se čuva u konfiguraciji kupca, dvije vrste spremišta podataka i Kubernetes repozitoriji"
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: hr
sourceHash: "f5d9b49f65289ae0"
---

# Pohrana i šifriranje

U obje vrste pohrane svaki je repozitorij šifriran u mirovanju vlastitim ključem, a ključ se čuva u konfiguraciji kupca. Repozitoriji se nalaze u spremištu podataka pojedinog stroja. Ova stranica opisuje što šifriranje štiti, dvije vrste spremišta podataka i Kubernetes repozitorije. Cjelokupni dizajn opisan je na stranici [Arhitektura](/hr/docs/architecture).

Repozitoriji se pohranjuju u spremište podataka na poslužitelju (zadano `/mnt/rediacc`). Svaki repozitorij:

1. Ima nasumično stvorenu zaporku, koja se naziva ključ diska.
2. Šifriran je u cijelosti: podaci aplikacije, Docker slike i volumeni.
3. Otključan je samo dok je montiran i samo svojim ključem diska.

Ključ diska čuva se u CLI konfiguraciji i **nikada** na poslužitelju, pa dok je aplikacija zaustavljena i zaključana, bez njega nitko ne može pročitati podatke, ni s root pristupom poslužitelju ni s kopijom njegovih diskova. Dok aplikacija radi, osoba s root pristupom poslužitelju to može. Kad je uključeno automatsko pokretanje, na poslužitelju ostaje sekundarni ključ kako bi se repozitorij montirao pri pokretanju sustava. Pogledajte [Automatsko pokretanje pri podizanju sustava](/hr/docs/services-autostart).

## Vrste pohrane

Vrsta pohrane bira se jednom, pri stvaranju spremišta podataka.

| Vrsta | Gdje su podaci | Forkovi |
|---|---|---|
| **Lokalna** (zadano) | Spremište podataka na vlastitom disku stroja | Spremni za nekoliko sekundi bez obzira na veličinu, dodatni prostor zauzima se samo kako se fork mijenja |
| **Ceph RBD** | Slika na vanjskom Ceph klasteru | Isto, a cijelo spremište podataka može se odjednom forkati naredbom `rdc datastore fork` |

Obje vrste daju isti model repozitorija, pa se naredbe `repo`, sigurnosne kopije i forkovi ponašaju jednako. Uz Ceph su korisnici međusobno izolirani unutar Ceph klastera. Svaki je repozitorij u obje vrste šifriran vlastitim ključem. Ceph volumen ispod njih ne šifrira se drugi put. Za inicijalizaciju pojedine vrste pogledajte [Postavljanje stroja](/hr/docs/setup), a za naredbe za spremište podataka stranicu [Referenca za poslužitelj](/hr/docs/server-reference).

## Kubernetes repozitoriji

Stroj može ugostiti i **klastere**. Klaster je spremnik, a Kubernetes repozitorij imenski je prostor unutar njega.

- Klaster, zajedno sa svojim stanjem i podacima, forka se i migrira kao jedna cjelina.
- Kubernetes repozitorij čine imenski prostor `<repo>` i njegovi volumeni. Trajni volumeni svakog repozitorija forkaju se neovisno o drugima.
- `KUBECONFIG` se ubacuje na isti način kao `DOCKER_HOST` kod Docker repozitorija.

`rdc cluster fork` klonira cijeli klaster zajedno s podacima, a `rdc cluster migrate` premješta ga na drugi stroj na istoj Ceph pohrani uz kratko prebacivanje. Model, naredbe i izmjerena trajanja prebacivanja opisani su na stranici [Kubernetes](/hr/docs/kubernetes).

## Povezano

- [Arhitektura](/hr/docs/architecture)
- [Postavljanje stroja](/hr/docs/setup)
- [Kubernetes](/hr/docs/kubernetes)
