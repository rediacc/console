---
title: Portalo vykdymai
description: "Paskutinių 30 dienų istorija: kiekviena įrenginiuose vykdyta komanda su filtrais, rezultatu, žingsniais ir nuoroda į išsamią informaciją."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: lt
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Portalo vykdymai

Puslapyje **/account/console/runs** pateikta komandų vykdymo istorija („Vykdymai“). Kiekviena organizacijos vykdytojo įvykdyta komanda palieka eilutę, todėl puslapiui nereikia nurodyti įrenginio. Nepavykęs ir iškart pasibaigęs vykdymas rodomi kaip visi kiti.

## Filtro mygtukai

Sąrašą susiaurina keturi mygtukai. Vienu metu aktyvus lygiai vienas, o jį pakeitus sąrašas vėl pradedamas nuo naujausio vykdymo:

- **Mano** rodo prisijungusio naudotojo pradėtus vykdymus. Šis filtras pasirinktas atvėrus puslapį.
- **Komandos narių** rodo naudotojo komandos vykdymus.
- **Vykdomi** rodo dar tebevykstančius vykdymus.
- **Nepavykę** rodo nesėkme pasibaigusius vykdymus.

Teksto laukas virš lentelės filtruoja įkeltas eilutes pagal komandą, įrenginį ar saugyklą.

## Vykdymų sąrašas

Naujausios eilutės rodomos pirmos, po 25, 50 arba 100 puslapyje, o puslapiai verčiami mygtukais **Ankstesnis** ir **Kitas**. Bendras skaičius nerodomas, nes visų organizacijos vykdymų skaičiavimas kainuotų daugiau, nei sąrašas vertas. Dabartinis puslapis perskaitomas iš naujo kas kelias sekundes, todėl veikiančio vykdymo eilutė neatsilieka nuo vykdytojo, puslapio įkelti iš naujo nereikia.

Kiekvienoje eilutėje rodoma:

- **Komanda**: komandos kelias, pavyzdžiui, `repo up` vykdymas.
- **Įrenginys**: įrenginys, kuriame vykdyta; tuščia, jei vykdymas įrenginio nenurodė.
- **Būsena** kaip ženkliukas: Vykdoma, Atjungta, Pavyko, Su įspėjimais, Nepavyko, Atšaukta arba Prarasta. „Prarasta“ reiškia, kad vykdytojas nebepraneša apie vykdymą, todėl jo baigtis nežinoma.
- **Pradėta**: santykinis laikas.
- **Žingsniai**: sudėtinė juosta, jei vykdymas pranešė apie žingsnius su trukme. Ją atvėrus žingsniai išvardijami nuo lėčiausio.
- **Vykdymo informacija**: nuoroda į [atskirą vykdymo puslapį](/lt/docs/portal-run-detail).

Kai mygtuko ir teksto neatitinka joks vykdymas, lentelėje tai parašyta vietoj eilučių. Vykdymai saugomi 30 dienų ir tada ištrinami, todėl senesnė istorija nerodoma.
