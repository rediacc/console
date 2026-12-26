---
title: "Ekspertizė: aptikimas"
description: "Kaip skaitmeninė ekspertizė pažymi neįprastą srautą, perjungia saugyklą į visą duomenų fiksavimą ir įspėja savininkus bei administratorius."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: lt
sourceHash: "1863590d94209bbb"
---

# Ekspertizė: aptikimas

Vien fiksavimas parodo, kas nutiko, tik kai kas nors pažiūri. Aptikimas įrašus peržiūri jiems atkeliaujant, todėl saugykla, pradėjusi siųsti duomenis į išorę, pažymima tuo metu, kai tai vyksta. Kiekviena saugykla lyginama su savo istorija, o ne su visoms bendra fiksuota riba. Rediacc debesijoje laikomose paskyrose aptikimas planuojamas ir dar neprieinamas.

## Staigaus šuolio trigeris

Bet kuriame fiksavimo lygyje trigeris stebi išsiunčiamus baitus per minutę. Kai per vieną minutę išsiunčiama daugiau nei dešimt kartų už pačios saugyklos slenkamąjį vidurkį ir daugiau nei 50 MiB, saugykla 24 valandoms perjungiama į `full` fiksavimą. Trigeriui pirmiausia reikia 24 valandų stebėjimo. Suveikimo minutė į vidurkį neįtraukiama, todėl vienas duomenų nutekinimas negali pakelti atskaitos lygio, kuris turėtų aptikti kitą.

Trigeris veikia įrenginyje, todėl reaguoja iš karto, net neprisijungus prie tinklo.

## Serverio aptikimo priemonės

Paskyrų serveris gaunamiems įrašams taiko savo aptikimo priemones, todėl aptikimas veikia ir pažeidus įrenginį. Atskirų įrašų neskaito joks kalbos modelis.

| Aptikimo priemonė | Ko ieško |
|---|---|
| Savaitės valandos atskaitos lygiai | Baitų, jungčių, paskirties adresų, DNS vardų ir procesų, neatitinkančių įprasto saugyklos ritmo tą valandą |
| Srauto naujumas | Srauto, nepanašaus į anksčiau matytus |
| Paketo išskirtys | Srautų paketo, įvertinto kaip išskirtis, su požymiais, lėmusiais įvertį |
| Matoma pirmą kartą | Proceso, atveriančio jautrų failą, kurio anksčiau nebuvo atvėręs |

Kiekviename radinyje išvardytos priežastys, dėl kurių jis atsirado, o jo paaiškinimas sudaromas iš tų priežasčių.

## Įspėjimai

Radinys tampa pranešimu portale ir el. laišku savininkams, administratoriams ir saugumo kontaktui. Radinys neprisijungusiame įrenginyje perjungia to įrenginio saugyklą į `full`, o atsiradus ryšiui pristatomas nurodant pradinį aptikimo laiką.

## Aptikimo priemonių atnaujinimai

Aptikimo priemonių parametrai pateikiami pasirašytais paketais, o nepasirašytas ar senesnis paketas atmetamas. Nuo tinklo atskirtos (air-gapped) sistemos gauna tą patį pasirašytą paketą su `rdc server bundle`, nebent nurodoma `--no-models`.

## Kiti veiksmai

1. Pradėkite saugyklos tyrimą, kad pažymėtus srautus matytumėte laiko juostoje.
2. Paskelbkite incidentą, kad įrodymai būtų užfiksuoti ([Reagavimas į incidentus](/lt/docs/incident-response)).

## Susiję puslapiai

- [Ekspertizė](/lt/docs/forensics)
- [Reagavimas į incidentus](/lt/docs/incident-response)
