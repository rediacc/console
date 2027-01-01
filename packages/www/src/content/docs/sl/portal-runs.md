---
title: Zagoni v portalu
description: "Zgodovina zadnjih 30 dni: vsak ukaz, izveden na strojih, s filtri, rezultatom, koraki in povezavo do podrobnosti."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: sl
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Zagoni v portalu

Na strani **/account/console/runs** je zgodovina ukazov, imenovana Zagoni. Vsak ukaz, ki ga izvede izvajalnik organizacije, pusti vrstico, zato na tej strani ni treba navesti stroja. Neuspel zagon in zagon, ki se je takoj končal, sta navedena tako kot vsi drugi.

## Filtri

Seznam zožijo štirje filtri. Vedno je aktiven natanko eden, ob menjavi pa se seznam začne znova pri najnovejšem zagonu:

- **Moji** prikaže zagone, ki jih je sprožil prijavljeni uporabnik. Izbran je ob prihodu na stran.
- **Ekipa** prikaže zagone uporabnikove ekipe.
- **V teku** prikaže zagone, ki še potekajo.
- **Neuspeli** prikaže zagone, ki so se končali z napako.

Besedilno polje nad tabelo filtrira naložene vrstice po ukazu, stroju ali repozitoriju.

## Seznam zagonov

Vrstice so razvrščene od najnovejše, po 25, 50 ali 100 na stran, med stranmi pa se premikate z **Prejšnja** in **Naslednja**. Stran ne prikazuje skupnega števila, ker bi štetje vseh zagonov organizacije zahtevalo več, kot je seznam vreden. Trenutna stran se znova prebere vsakih nekaj sekund, zato vrstica zagona v teku sledi izvajalniku brez ponovnega nalaganja.

Vsaka vrstica prikazuje:

- **Ukaz**, pot ukaza, na primer zagon `repo up`.
- **Stroj**, na katerem je tekel, prazno pri zagonu brez stroja.
- **Stanje** kot značko: V teku, Odklopljen, Uspel, Opozorila, Neuspel, Preklican ali Izgubljen. Izgubljen pomeni, da je izvajalnik nehal poročati o zagonu, zato njegov izid ni znan.
- **Začetek** kot relativni čas.
- **Koraki**, zložen trak pri zagonu, ki je poročal o časovno merjenih korakih. Ko ga odprete, so koraki navedeni od najpočasnejšega.
- **Podrobnosti zagona**, povezavo na [lastno stran zagona](/sl/docs/portal-run-detail).

Kadar noben zagon ne ustreza filtru in besedilu, tabela to pove, namesto da bi prikazala vrstice. Zagoni se hranijo 30 dni in se nato izbrišejo, zato starejše zgodovine ni na seznamu.
