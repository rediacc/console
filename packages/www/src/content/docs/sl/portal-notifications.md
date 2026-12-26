---
title: "Obvestila v portalu in po e-pošti"
description: Stran Obvestila za opozorila o licencah, varnostnih kopijah in uporabniškem računu ter stran Nastavitve obvestil, na kateri določite, katera e-poštna sporočila portal pošilja.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: sl
sourceHash: "bb35d442e0f794b3"
---

# Obvestila v portalu in po e-pošti

Portal o dogodkih poroča na dveh mestih. Obvestila so seznam opozoril o licencah, varnostnih kopijah in uporabniškem računu v portalu. Na strani Nastavitve obvestil določite, o katerih od teh dogodkov prejmete tudi e-pošto.

## Obvestila

Stran Obvestila na **/account/notices** pokaže, kaj zahteva vašo pozornost, ne da bi čakali na e-pošto: licenca, ki se ji bliža rok za osvežitev, neuspela varnostna kopija, potrdilo pred potekom. Obvestila se hranijo 180 dni. Zvonec v glavi portala pokaže število neprebranih in odpre nekaj najnovejših, Pokaži vse pa vodi na celotno stran.

Glavna dejanja:

- **Označi kot prebrano** označi eno obvestilo kot prebrano. **Označi vse kot prebrano** pod zvoncem to naredi za vsa.
- **Skrij** odstrani obvestilo s seznama.
- **Pokaži podrobnosti** razširi obvestilo, ki združuje več repozitorijev ali licenc. Imena repozitorijev se prikažejo, ko je shramba konfiguracij odklenjena, do takrat pa vsak element kaže prvih 8 znakov svojega GUID.
- **Odpri časovnico** se prikaže pri obvestilu o forenzični anomaliji in odpre časovnico prizadetega repozitorija.
- **Naslednja** pokaže stran s starejšimi obvestili.

Obvestilo o licencah navede vsako licenco z datumom, do katerega jo je treba osvežiti, in datumom dokončnega poteka. `rdc plan status` prikaže natančen ukaz, ki posamezno licenco podaljša. Licenco, katere repozitorij ne obstaja več, odstranite z `rdc plan retire <guid>` ali z gumbom Opusti na strani Paket.

### Pojavna okna

Novo obvestilo se prikaže tudi kot pojavno okno spodaj desno v portalu, v enem zavihku brskalnika naenkrat. Obvestila, ki so obstajala pred prvim obiskom v brskalniku, se ne prikažejo kot pojavna okna.

- **Označi kot prebrano** počisti obvestilo in število ob zvoncu.
- **Zapri** skrije pojavno okno in pusti obvestilo neprebrano.
- Informativna in opozorilna pojavna okna se skrijejo po 10 sekundah, ko je na njih kazalec ali fokus, pa se odštevanje ustavi. Kritična ostanejo, dokler ne ukrepate.
- Hkrati so prikazana največ tri, `+N more` pa odpre zvonec.

Stikalo **Prikaži nova obvestila kot pojavna okna** v razdelku **V portalu** na strani Nastavitve obvestil izklopi pojavna okna. Zvonec ostane nespremenjen.

## Nastavitve obvestil

Na strani Nastavitve obvestil na **/account/notifications** izberete, katera e-poštna sporočila portal pošilja. Nastavitve ima vsak član svoje in vsako stikalo velja takoj.

Stran ima tri skupine:

- **Varnost.** Spremembe gesla, e-poštnega naslova in dvofaktorskega preverjanja pristnosti se vedno pošljejo in imajo oznako Obvezno. Prijave z novih naprav, odobritve naprav za CLI, ustvarjanje žetonov API, zaklepanja po neuspelih prijavah in preklicane seje je mogoče izklopiti.
- **Organizacija in izdelek.** Sprejeta povabila, spremembe vlog in ekip, opomniki za osvežitev in potek repozitorijev, opomniki za podaljšanje licenc, stanje varnostnih kopij, potek potrdil, preizkusnih licenc in potrdil o prenosu pooblastil ter opozorila o forenzičnih anomalijah. Dogodek se pošlje samo, kadar je glede na vlogo člana zanj pomemben.
- **E-novice.** Naroči se ali Odjavi se ureja novice o izdelku in e-novice, neodvisno od zgornjih sporočil o uporabniškem računu.
