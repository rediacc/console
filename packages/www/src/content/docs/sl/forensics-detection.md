---
title: "Forenzika: zaznavanje"
description: "Kako forenzika označi nenavaden promet, preklopi repozitorij na popoln zajem ter opozori lastnike in skrbnike."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: sl
sourceHash: "1863590d94209bbb"
---

# Forenzika: zaznavanje

Sam zajem pokaže, kaj se je zgodilo, šele ko nekdo pogleda. Zaznavanje pregleduje zapise, kakor prihajajo, zato je repozitorij, ki začne pošiljati podatke ven, označen že med dogajanjem. Vsak repozitorij se primerja z lastno zgodovino, nikoli s stalnim pragom za vse. Pri uporabniških računih, ki jih gosti Rediacc, je zaznavanje načrtovano in še ni na voljo.

## Sprožilec ob skoku prometa

Na vsaki ravni zajema sprožilec spremlja odhodne bajte na minuto. Ko ena minuta preseže desetkratnik drsečega povprečja repozitorija in hkrati 50 MiB, repozitorij za 24 ur preklopi na zajem `full`. Sprožilec najprej potrebuje 24 ur opazovanja. Minuta, ki ga sproži, ne vstopi v povprečje, zato en odliv podatkov ne more dvigniti izhodišča, ki naj ujame naslednjega.

Sprožilec teče na stroju, zato se odzove takoj, tudi brez povezave.

## Zaznavala na strežniku

Strežnik uporabniških računov na prejetih zapisih izvaja lastna zaznavala, zato zaznavanje deluje tudi, ko napadalec obvladuje stroj. Posameznih zapisov ne bere noben jezikovni model.

| Zaznavalo | Kaj išče |
|---|---|
| Izhodišča po urah v tednu | Bajte, povezave, cilje, imena DNS in procese zunaj običajnega ritma repozitorija za tisto uro |
| Novost tokov | Tok, ki ni podoben prej videnim tokovom |
| Odstopajoče skupine | Skupina tokov, ocenjena kot odstopanje, z značilnostmi, ki so vplivale na oceno |
| Prvič videno | Proces, ki odpre občutljivo datoteko, ki je prej ni odprl |

Vsaka najdba navaja razloge, ki so jo povzročili, njena razlaga pa je sestavljena iz teh razlogov.

## Opozorila

Najdba postane obvestilo v portalu in e-poštno sporočilo lastnikom, skrbnikom in varnostnemu stiku. Najdba na stroju brez povezave preklopi repozitorij tega stroja na `full` in se dostavi, ko se povezava vrne, s prvotnim časom zaznave.

## Posodobitve zaznaval

Parametri zaznaval so dostavljeni kot podpisani svežnji, nepodpisan ali starejši sveženj pa se zavrne. Namestitve brez povezave z internetom prejmejo isti podpisani sveženj z `rdc server bundle`, razen če je podana možnost `--no-models`.

## Naslednji koraki

1. Odprite preiskavo repozitorija, da vidite označene tokove na časovnici.
2. Razglasite incident, da zamrznete dokaze ([Odziv na incidente](/sl/docs/incident-response)).

## Povezane strani

- [Forenzika](/sl/docs/forensics)
- [Odziv na incidente](/sl/docs/incident-response)
