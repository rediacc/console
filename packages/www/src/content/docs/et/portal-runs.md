---
title: Portaali käivitused
description: Käivituste leht, kus on kõik organisatsiooni masinatel käivitatud käsud, filtrikiibid, sammude riba ja link iga käivituse üksikasjadele.
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: et
sourceHash: "41c233d3f61b1471"
sourceCommit: "d86b56316d33410a7b2c8044bcf09199594ab3aa"
---

# Portaali käivitused

Käivitused on käskude ajalugu aadressil **/account/console/runs**. Iga käsk, mille organisatsiooni täitja käivitab, jätab ühe rea, mistõttu ei pea lehel ühtegi masinat nimetama. Ebaõnnestunud käivitus ja kohe lõppenud käivitus on loendis nagu iga teinegi.

## Filtrikiibid

Loendit kitsendab neli kiipi. Korraga on aktiivne täpselt üks ja selle vahetamine alustab loendit uuesti kõige uuemast käivitusest:

- Esimene kiip näitab käivitusi, mille on algatanud sisseloginud kasutaja. Lehele jõudes on see valitud.
- **Meeskond** näitab kasutaja meeskonna käivitusi.
- **Töötavad** näitab käivitusi, mis alles käivad.
- **Ebaõnnestunud** näitab käivitusi, mis lõppesid veaga.

Tabeli kohal olev tekstikast filtreerib laaditud ridu käsu, masina või hoidla järgi.

## Käivituste loend

Read tulevad uuemad ees, 25, 50 või 100 lehe kohta, ja neis liigutakse nuppudega **Eelmine** ja **Järgmine**. Leht ei näita kogusummat, sest organisatsiooni kõigi käivituste kokkulugemine läheks maksma rohkem, kui loend väärt on. Praegust lehte loetakse uuesti iga paari sekundi järel, nii et töötav rida püsib täitjaga sammu ilma uuesti laadimata.

Iga rida näitab:

- **Käsk**, käsu tee, näiteks käsu `repo up` käivitus.
- **Masin**, millel see töötas, tühi käivituse puhul, mis masinat ei nimetanud.
- **Olek** märgina: Töötab, Lahti ühendatud, Õnnestus, Hoiatused, Ebaõnnestus, Tühistatud või Kadunud. Kadunud tähendab, et täitja lõpetas käivituse kohta aruandmise, mistõttu selle tulemus on teadmata.
- **Alustatud**, suhtelise ajana.
- **Sammud**, virnastatud riba käivituse jaoks, mis teatas ajastatud samme. Selle avamine loetleb sammud aeglaseimast alates.
- **Töö üksikasjad**, link [käivituse enda lehele](/et/docs/portal-run-detail).

Kui ükski käivitus ei sobi kiibi ja tekstiga, ütleb tabel seda ridade näitamise asemel. Käivitusi säilitatakse 30 päeva ja seejärel kustutatakse, nii et vanemat ajalugu ei loetleta.
