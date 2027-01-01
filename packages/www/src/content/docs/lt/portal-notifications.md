---
title: "Portalo pranešimai ir el. pašto pranešimai"
description: "Puslapis „Pranešimai“ su licencijų, atsarginių kopijų ir paskyros įspėjimais bei puslapis „Pranešimų nustatymai“, kuriame pasirenkama, kuriuos el. laiškus portalas siunčia."
category: Guides
tags:
  - account
subcategory: account
order: 14
language: lt
sourceHash: "bb35d442e0f794b3"
---

# Portalo pranešimai ir el. pašto pranešimai

Portalas apie įvykius praneša dviejose vietose. „Pranešimai“ yra portale rodomas licencijų, atsarginių kopijų ir paskyros įspėjimų sąrašas. Puslapyje „Pranešimų nustatymai“ pasirenkama, apie kuriuos iš tų įvykių pranešama ir el. paštu.

## Pranešimai portale

Puslapis „Pranešimai“ adresu **/account/notices** skirtas sužinoti, kam reikia dėmesio, nelaukiant laiško: licencija artėja prie atnaujinimo termino, nepavyko atsarginė kopija, netrukus baigsis sertifikato galiojimas. Pranešimai saugomi 180 dienų. Varpelis portalo antraštėje rodo neskaitytų skaičių ir atveria kelis naujausius, o „Rodyti viską“ veda į visą puslapį.

Pagrindiniai veiksmai:

- **Skaityta** pažymi vieną pranešimą skaitytu. **Žymėti visus skaitytais** prie varpelio pažymi visus.
- **Atmesti** pašalina pranešimą iš sąrašo.
- **Rodyti išsamiau** išskleidžia pranešimą, apimantį kelias saugyklas ar licencijas. Saugyklų pavadinimai rodomi atrakinus konfigūracijų duomenų saugyklą, o iki tol kiekvienas elementas rodo pirmus 8 savo GUID simbolius.
- **Atverti laiko juostą** rodoma pranešime apie ekspertizės anomaliją ir perkelia į paveiktos saugyklos laiko juostą.
- **Kitas** rodo senesnę istoriją.

Licencijos pranešime kiekvienai licencijai nurodytos atnaujinimo ir galutinio galiojimo datos. Tikslią kiekvieną iš jų atnaujinančią komandą parodo `rdc plan status`. Licencija, kurios saugyklos nebėra, pašalinama su `rdc plan retire <guid>` arba mygtuku „Pašalinti“ puslapyje „Planas“.

### Iššokantys langai

Naujas pranešimas taip pat parodomas iššokančiu langu portalo apačioje dešinėje, tik viename naršyklės skirtuke vienu metu. Pranešimai, buvę iki pirmo apsilankymo naršyklėje, neiššoka.

- **Žymėti kaip skaitytą** pažymi pranešimą skaitytu ir sumažina varpelio skaičių.
- **Uždaryti** paslepia langą ir palieka pranešimą neskaitytą.
- Informaciniai ir įspėjimų langai pasislepia po 10 sekundžių, užvedus pelę ar gavus fokusą laikas sustoja. Kritiniai langai lieka, kol su jais atliekamas veiksmas.
- Vienu metu rodomi daugiausia trys, o `+N more` atveria varpelį.

Jungiklis **Rodyti naujus pranešimus iššokančiuose languose**, esantis puslapio „Pranešimų nustatymai“ skiltyje **Portale**, išjungia iššokančius langus. Varpelis nesikeičia.

## Pranešimų nustatymai

Puslapis „Pranešimų nustatymai“ adresu **/account/notifications** skirtas pasirinkti, kuriuos el. laiškus portalas siunčia. Nuostatas kiekvienas narys turi savo, ir kiekvienas jungiklis įsigalioja iškart.

Puslapyje yra trys grupės:

- **Saugumas.** Slaptažodžio, el. pašto ir dviejų veiksnių autentifikavimo pakeitimai siunčiami visada ir pažymėti žyma „Privaloma“. Prisijungimus naujame įrenginyje, CLI įrenginių patvirtinimus, API žetonų sukūrimą, blokavimus dėl nesėkmingų prisijungimų ir atšauktus seansus galima išjungti.
- **Organizacija ir produktas.** Priimti pakvietimai, vaidmens ir komandos pakeitimai, saugyklų atnaujinimo ir galiojimo priminimai, licencijos pratęsimo priminimai, atsarginių kopijų būklė, sertifikatų, bandomosios licencijos ir delegavimo sertifikatų galiojimo pabaiga bei įspėjimai apie ekspertizės anomalijas. Įvykis siunčiamas tik tada, kai jis aktualus pagal nario vaidmenį.
- **Naujienlaiškis.** **Prenumeruoti** arba **Atsisakyti prenumeratos** valdo produkto naujienas ir naujienlaiškį, nepriklausomai nuo anksčiau minėtų paskyros laiškų.
