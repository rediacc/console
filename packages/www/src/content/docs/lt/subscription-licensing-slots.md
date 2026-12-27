---
title: "Įrenginiai ir klasteriai"
description: "Kiek įrenginių apima licencija, kodėl naujas įrenginys pirmas 7 dienas nemokamas, kas nutinka viršijus ribą ir kaip skaičiuojami klasteriai."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: lt
sourceHash: "fe45ab4fe73577b3"
---

# Įrenginiai ir klasteriai

Viena licencija apima iki 5 įrenginių, kuriuose tuo pačiu metu veikia kliento programos. Naujas įrenginys pirmas 7 dienas nemokamas, todėl trumpam bandymui, perkėlimui ar pakeitimui kitu įrenginiu papildomos licencijos nereikia. Kiekvieno plano licencijų skaičius nurodytas [kainų puslapyje](/lt/pricing).

## Kaip skaičiuojamas įrenginys

- Įrenginys skaičiuojamas nuo aštuntos dienos po pirmos programos licencijos ir tol, kol jame esanti programa turi licenciją, kurios pratęsimo data dar nepraėjo.
- Vienu metu galima turėti tiek naujų įrenginių, kiek apima planas, ir niekada daugiau nei 100, nebent užsakyme nurodyta kitaip. Naujas darbas dar viename atmetamas, ir niekas nesukuriama. Paties kliento duomenų atkūrimas ten vis tiek veikia; jei `rdc` senesnė, pirmiausia ją atnaujinkite.
- Įrenginys skaičiuojamas pagal aparatinės įrangos ir sistemos tapatybę. Į naują aparatinę įrangą perkeltas įrenginys tuo pačiu laikomas tada, jei jo licencija atnaujinama per 40 dienų nuo jos išdavimo arba per 72 valandas nemokamame plane, už kurį niekada nemokėta. Iš naujo įdiegta sistema yra naujas įrenginys.
- Įrenginys, kuriame tik laikoma nusiųsta (push) ir niekada nepaleista kopija, neskaičiuojamas.

| Planas | Apimami įrenginiai | Nauji įrenginiai vienu metu |
|---|---|---|
| Nemokama paskyra | 2 | 2 |
| Professional, nemokamai atitinkantiems sąlygas | 3 (1, kol patvirtinimas neužbaigtas) | 3 (1) |
| Professional | 5 vienai licencijai | tiek pat |
| Business | 5 vienai licencijai | tiek pat, daugiausia 100 |
| Enterprise | 5 vienai licencijai arba užsakyme nurodytas skaičius | 100 arba užsakyme nurodytas skaičius |

## Įrenginio pašalinimas

Pašalinkite nebenaudojamą įrenginį, ir jo vieta iš karto atsilaisvins. Viskas jame veikia toliau: programos, licencijų pratęsimai, atsarginės kopijos ir paties kliento duomenų atkūrimas. Tik naujas darbas jame 7 dienas laukia. Jei po 7 dienų įrenginys vis dar naudojamas, jis sugrįžta pats ir vėl skaičiuojamas. Išjungtas įrenginys lieka pašalintas. Savininkas ar administratorius gali pašalinti bet kurį įrenginį ir per 24 valandas tai atšaukti. Per pirmas 7 įrenginio dienas jį pašalinti ir tokiu pat būdu tai atšaukti gali ir tas, kas jį pridėjo.

## Viršijus ribą

Kai įrenginių daugiau, nei apima planas, niekas, kas veikia, nesustoja ir papildomo mokesčio nėra.

| Kada | Kas laukia | Kas veikia toliau |
|---|---|---|
| Nuo dienos, kai įrenginys įskaičiuojamas, o planas jau pilnas | Naujas darbas papildomuose įrenginiuose: kūrimas, kopijavimas, perkėlimas į juos, bandomasis atkūrimas | Veikiančios programos, paleidimai iš naujo, pratęsimai, atsarginės kopijos |
| Po 30 dienų | Tas pats darbas visuose įrenginiuose | Tas pats ir programos perkėlimas į planu apimamą įrenginį |
| Paties kliento duomenų atkūrimas | Niekada nelaukia. Jei `rdc` senesnė, pirmiausia ją atnaujinkite | Veikia kiekviename įrenginyje, taip pat pašalintame |
| Vėl neviršijant plano, pašalinus įrenginį ar pridėjus licenciją | Niekas | Viskas, iš karto |

Papildomais laikomi paskiausiai pridėti įrenginiai, nebent savininkas ar administratorius pasirenka kitus. Savininkas gauna el. laišką 5-ąją naujo įrenginio, kuris bus papildomas, dieną, plano viršijimo dieną ir praėjus nuo jos 7 bei 23 dienoms. Trijuose paskutiniuose laiškuose nurodomi papildomi įrenginiai ir diena, nuo kurios naujas darbas lauks visuose įrenginiuose. Tas laikotarpis prasideda nuo laiško apie viršytą planą. Jei skaičius atrodo neteisingas, atsakykite į laišką arba parašykite [pagalbos komandai](/lt/contact): tai patikrins žmogus. Kol atsakymo nėra, joks darbas dėl šio skaičiaus nelaukia, o 30 dienų skaičiavimas sustabdomas.

## Mėnesiniai saugyklų licencijų išdavimai

Portalo naudojimo puslapis ir `rdc plan status -m <machine>` rodo einamojo kalendorinio mėnesio (UTC) skaičių. Programa vienam įrenginiui per mėnesį skaičiuojama vieną kartą. Kita licencija jai tame įrenginyje, pavyzdžiui, gauta vykdant `rdc plan refresh`, neskaičiuojama. Paties įrenginio atliekami pratęsimai ir nepavykę bandymai taip pat neskaičiuojami.

## Klasteriai

Klasteriai yra Enterprise sutarties dalis, sudaromos per sertifikuotą vietinį partnerį arba tiesiogiai su Rediacc. Savarankiškai šios parinkties įsijungti negalima.

1. **Mazgas yra įrenginys.** Pats klasteris neskaičiuojamas, bet skaičiuojamas kiekvienas mazgas, kuriame veikia programos.
2. **Kūrimas nemokamas.** Sukurti klasterį, prijungti mazgus ir paleisti valdymo plokštumą (control plane) galima be licencijos. Mazgas skaičiuojamas, kai jame įkeliama programa, o pirmos 7 dienos nemokamos, kaip ir bet kurio įrenginio.
3. **Klasterio atšaka esamuose mazguose** neprideda įrenginių. Kiekviena saugykla atšakotame klasteryje pirmą kartą naudojama gauna savo licenciją.
4. **Sumažinus klasterį** arba jį sunaikinus, jo mazgų vietos atsilaisvina.
5. **Augimas nieko nesustabdo.** Klasteris, turintis daugiau mazgų, nei apima planas, veikia toliau. Naujas darbas laukia, kaip aprašyta skyriuje [Viršijus ribą](#over-the-limit).

Klasterių įrenginių skaičius sutariamas užsakyme. Norėdami pradėti pokalbį, žr. [Susisiekti](/lt/contact).

## Susiję puslapiai

- [Prenumerata ir licencijavimas](/lt/docs/subscription-licensing)
- [Licencijų pratęsimas įrenginiuose](/lt/docs/subscription-licensing-renewal)
