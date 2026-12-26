---
title: Krātuve un šifrēšana
description: Kā repozitoriji tiek šifrēti glabāšanā ar atslēgu, kas glabājas klienta konfigurācijā, divas datu krātuves aizmugursistēmas un Kubernetes repozitoriji
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: lv
sourceHash: "f5d9b49f65289ae0"
---

# Krātuve un šifrēšana

Abās krātuves aizmugursistēmās katrs repozitorijs glabāšanā ir šifrēts ar savu atslēgu, un atslēga glabājas klienta konfigurācijā. Repozitoriji atrodas katras ierīces datu krātuvē. Šajā lapā ir aprakstīts, ko aizsargā šifrēšana, abas datu krātuves aizmugursistēmas un Kubernetes repozitoriji. Par kopējo uzbūvi skatiet [Arhitektūra](/lv/docs/architecture).

Repozitoriji tiek glabāti servera datu krātuvē (pēc noklusējuma `/mnt/rediacc`). Katrs repozitorijs:

1. Saņem nejauši ģenerētu paroles frāzi, ko sauc par diska atslēgu.
2. Ir šifrēts kā viens veselums: lietotnes dati, Docker attēli un sējumi.
3. Ir atbloķēts tikai tad, kad ir piemontēts, un atbloķējams tikai ar savu diska atslēgu.

Diska atslēga tiek glabāta CLI konfigurācijā un **nekad** serverī, tāpēc, kamēr lietotne ir apturēta un aizslēgta, bez tās datus nevar nolasīt neviens, pat ne ar root tiesībām serverī vai ar servera disku kopiju. Kamēr lietotne darbojas, persona ar root tiesībām serverī to var. Ja ir ieslēgta automātiskā palaišana, serverī paliek sekundāra atslēga, lai repozitorijs tiktu piemontēts sāknēšanas laikā. Skatiet [Automātiska palaišana pēc ierīces ieslēgšanas](/lv/docs/services-autostart).

## Krātuves aizmugursistēmas

Aizmugursistēmu izvēlas vienreiz, veidojot datu krātuvi.

| Aizmugursistēma | Kur atrodas dati | Atzarojumi |
|---|---|---|
| **Local** (noklusējums) | Datu krātuve pašas ierīces diskā | Gatavi dažās sekundēs jebkurā lielumā, papildu vietu diskā aizņem tikai atzarojuma izmaiņas |
| **Ceph RBD** | Attēls ārējā Ceph klasterī | Tāpat, turklāt ar `rdc datastore fork` var atzarot uzreiz visu datu krātuvi |

Abas aizmugursistēmas piedāvā vienu un to pašu repozitoriju modeli, tāpēc `repo` komandas, rezerves kopijas un atzarojumi darbojas vienādi. Ar Ceph klienti cits no cita ir izolēti Ceph klastera iekšienē. Abās aizmugursistēmās katrs repozitorijs ir šifrēts ar savu atslēgu. Zem tiem esošais Ceph sējums netiek šifrēts otrreiz. Par katras aizmugursistēmas inicializēšanu skatiet [Ierīces iestatīšana](/lv/docs/setup), bet par datu krātuves komandām skatiet [Servera uzziņa](/lv/docs/server-reference).

## Kubernetes repozitoriji

Ierīcē var darboties arī **klasteri**. Klasteris ir konteiners, un Kubernetes repozitorijs ir nosaukumvieta tajā.

- Klasteris kopā ar stāvokli un datiem tiek atzarots un migrēts kā viena vienība.
- Kubernetes repozitorijs ir nosaukumvieta `<repo>` un tās sējumi. Katra repozitorija pastāvīgos sējumus atzaro neatkarīgi no pārējiem.
- `KUBECONFIG` tiek iestatīts tāpat, kā Docker repozitorijos tiek iestatīts `DOCKER_HOST`.

`rdc cluster fork` klonē visu klasteri kopā ar datiem, un `rdc cluster migrate` ar īsu pārslēgšanos pārceļ to uz citu ierīci tajā pašā Ceph krātuvē. Par modeli, komandām un izmērītajiem pārslēgšanās laikiem skatiet [Kubernetes](/lv/docs/kubernetes).

## Saistītās lapas

- [Arhitektūra](/lv/docs/architecture)
- [Ierīces iestatīšana](/lv/docs/setup)
- [Kubernetes](/lv/docs/kubernetes)
