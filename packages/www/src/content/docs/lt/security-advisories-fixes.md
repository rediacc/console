---
title: "Saugumo pranešimai: patikros ir pataisymai"
description: "Pažeidžiamumo patikra ir pataisymo strategijos, kurias agentas siūlo paveiktai saugyklai, ką kiekviena daro su duomenimis ir klausimai prieš sukuriant repeticijos atšaką."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: lt
sourceHash: "3d13867263b71051"
---

# Saugumo pranešimai: patikros ir pataisymai

Pažeidžiamumo patikra parodo, ar saugykla paveikta. Toliau pateiktos strategijos yra paveiktai saugyklai numatyti pataisymai, prie kiekvienos nurodyta, kokie duomenys prarandami. Klausimo kortelė, kurioje agentas jas siūlys, ir komandos administratoriaus patvirtinimas pataisymui ([Saugumo pranešimai](/lt/docs/security-advisories#approvals)) suplanuoti, bet dar neprijungti: šiandien strategija įgyvendinama joje nurodytomis `rdc` komandomis.

## Pažeidžiamumo patikra

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Patikra vykdo saugumo pranešimo zondą konteineriuose, nesikreipdama į DI modelį. Zondas nuskaito versiją, aplinkos reikšmę, konfigūracijos atitiktį arba konteinerio pasiekiamumą, naudodamas tik leidžiamųjų sąrašo programas, o pirmiausia patikrinamas jo parašas. Kiekvienas konteineris gauna vieną įvertinimą.

| Įvertinimas | Reikšmė |
|---|---|
| Pažeidžiama, pasiekiama (Exposed) | Paveiktas ir pasiekiamas |
| Pažeidžiama, nepasiekiama (Vulnerable, unreachable) | Paveiktas, bet nepasiekiamas |
| Nepaveikta (Unaffected) | Nepaveiktas |
| Nežinoma (Unknown) | Nuskaityti nepavyko; niekada nelaikomas saugiu |

Jei saugyklos nuskaityti nepavyko, komandos išėjimo kodas yra `1`.

## Strategijos

| Strategija | Kas vyksta | Duomenų praradimas |
|---|---|---|
| Repeticija atšakoje, tada taikymas vietoje | Pataisymas pirmiausia vykdomas atšakoje, tada saugykloje po momentinės kopijos. Rekomenduojama | Sėkmės atveju nėra. Atšaukus pakeitimą prarandami vėlesni įrašai |
| Vietoje su momentine kopija | Momentinė kopija, pritaikymas, patikra. Pataisų lygio versijoms | Atšaukus pakeitimą prarandami vėlesni įrašai |
| Pataisymas atšakoje, tada perkėlimas į pagrindinę (promote) | Atšaka perkeliama į pagrindinę, o seni duomenys lieka kaip atsarginė atšaka | Įrašai, atlikti tarp atšakos sukūrimo ir perkėlimo į pagrindinę |
| Perkėlimas įšaldžius įrašymą | Įrašymas įšaldomas, galutinė atšaka pataisoma ir perkeliama į pagrindinę, tada įrašymas atnaujinamas | Nėra. Prastova lygi įšaldymo trukmei |
| Perkėlimas prijungiant naujus pakeitimus | Prieš perkeliant į pagrindinę suliejami pakeitimai, atsiradę nuo atšakos sukūrimo | Galimas, nes suliejimas veikia failų lygmeniu. Netinka saugykloms su duomenų bazių tomais; kol kas tai niekas neužtikrina |
| Blue-green perjungiant maršrutą | Srautas perjungiamas į pataisytą atšaką ir gali būti iškart grąžintas | Įrašai, kurių atšaka nematė |
| Canary | Dalis srauto pirmiausia nukreipiama į pataisytą atvaizdą. Tik klasterių saugykloms | Nėra |
| Pirmiausia atsarginė kopija | Atsarginė kopija, taikymas vietoje, nesėkmės atveju atkūrimas | Atkuriant prarandami vėlesni įrašai |
| Poveikio mažinimas be atnaujinimo | Konfigūracijos pakeitimas pašalina pažeidžiamumo sąlygą | Pasiekiamumas, ne duomenys |
| Praleisti, atidėti arba prisiimti riziką | Atvejo būsena pakeičiama nurodant priežastį | Nėra |

## Prieš repeticijos atšaką

Suplanuota: prieš sukurdamas repeticijos atšaką agentas užduos du klausimus, rekomenduodamas siauriausią pasirinkimą, ir pokalbyje parodys savo pataisymo užklausą (tik skaityti) kaip „Prompt from Rediacc, revision N“. Kol kas abu dalykai nustatomi rankiniu būdu:

1. Atšakos **išeinantis tinklo srautas**: nauja atšaka gauna `registry`, todėl pati atšaka nepasiekia nieko išorėje, o atvaizdus atsisiunčia tik jos Docker demonas. Pati atšaka vis tiek gali ieškoti vardų per savo mašinos vardų serverius, o `none` nutraukia ir tai. `rdc repo policy set <fork> --egress` nustato `none`, `registry`, `open` arba serverių sąrašą (atšaka pasiekia išvardytus serverius), žr. [Atšakos išeinantis srautas](/lt/docs/repositories-limits#fork-egress).
2. **Duomenų prijungimas**: `rdc repo fork --read-only` paleidžia atšakos konteinerius su tik skaitomu jos duomenų vaizdu.

## Pasirinkimas

- Rinkitės repeticiją, kai saugykloje yra duomenų, kurių neįmanoma atkurti iš naujo.
- Įrašymo įšaldymą naudokite, kai negalima prarasti nė vieno įrašo ir trumpa prastova priimtina.
- Poveikio mažinimą naudokite, kai pataisytos versijos dar nėra.

## Susiję puslapiai

- [Saugumo pranešimai](/lt/docs/security-advisories)
- [Atšakos](/lt/docs/repositories)
- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
