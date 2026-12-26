---
title: Paskyros saugumas ir API
description: Prisijungimo būdai, API žetonai, seansai, teisių modelis ir CLI autentifikavimas.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: lt
sourceHash: "a28aac8898e51ee2"
---

# Paskyros saugumas ir API

Rediacc autentifikuoja žmones portale, scenarijus ir agentus per API žetonus, o CLI autentifikuojama įrenginio kodu. Ką gali daryti kiekvienas iš jų, lemia trys teisių lygmenys.

## Prisijungimo būdai

![Auth Flow](/img/account-auth-flow.svg)

- **Slaptažodis.** El. paštas ir slaptažodis.
- **Prisijungimo nuoroda.** Nuoroda el. paštu be slaptažodžio, galiojanti 15 minučių.
- **Dviejų veiksnių autentifikavimas.** Autentifikavimo programėlė (TOTP) su atsarginiais kodais. Įjungus 2FA, prisijungiant reikia slaptažodžio arba prisijungimo nuorodos ir 6 skaitmenų kodo.
- **Susietos paskyros.** Skiltyje **Nustatymai** susieta Google, GitHub, Microsoft arba GitLab paskyra leidžia prisijungti be slaptažodžio. Taip pradėtame seanse, prieš keičiant prisijungimo duomenis, reikia patvirtinti vietinį veiksnį, pavyzdžiui, autentifikavimo programėlės kodą. Žr. [Bendrasis prisijungimas ir susietos paskyros](/lt/docs/single-sign-on).

Profilį, slaptažodį ir 2FA tvarkykite puslapyje [Veikla, seansai ir nustatymai](/lt/docs/account-security-activity).

Kai nustačius dviejų veiksnių autentifikavimą parodomi atsarginiai kodai, mygtuku **Kodus išsisaugojau** pažymima, kad jie išsaugoti. Tą patį vėliau galima padaryti paskyros nustatymuose mygtuku **Patvirtinti atsarginius kodus**. Sugeneravus naujus kodus šis patvirtinimas panaikinamas, o saugumo kontrolinio sąrašo eilutė „Atsarginiai kodai išsaugoti“ tai parodo. Organizacijos savininkai ir administratoriai narių dviejų veiksnių autentifikavimo būseną mato puslapyje [Organizacijos saugumas](/lt/docs/organization-security).

## API žetonai

API žetonais autentifikuojamos operacijos tarp sistemų, pavyzdžiui, licencijų aktyvinimas ir būsenos patikros.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Portale atverkite **Žetonai** ir pasirinkite **+ Sukurti žetoną**.
2. Pasirinkite teises ir, jei norite, komandą.
3. Nukopijuokite žetoną. Jo reikšmė parodoma tik kartą.

Žetonas susiejamas su pirmosios užklausos IP adresu, gali būti apribotas viena komanda ir atšaukiamas, kai jį sukūręs asmuo palieka organizaciją.

### Kai pasikeičia IP adresas

Iš bet kurio kito adreso žetonas atmetamas, pavyzdžiui, kai interneto tiekėjas priskiria naują adresą.

- **Interaktyvus terminalas su įjungtu 2FA.** CLI paprašo 6 skaitmenų kodo, perkelia žetoną į naują adresą ir pakartoja komandą. Atsarginiai kodai perkėlimui netinka.
- **Scenarijai ir CI.** Komanda nepavyksta ir nurodo du sprendimus: vieną kartą interaktyviame terminale įvykdyti bet kurią `rdc` komandą, pavyzdžiui, `rdc auth status`, ir įvesti kodą arba įvykdyti `rdc auth login`.
- **2FA išjungtas.** Žetono perkelti negalima. Naują išduoda `rdc auth login`.
- **Neteisingi kodai.** 5 neteisingi kodai per 15 minučių užblokuoja perkėlimą, pirmą kartą 5 minutėms, o vėliau kaskart dvigubai ilgiau, iki 1 valandos. Po 4 užblokavimų žetono perkelti nebegalima iki kito `rdc auth login`.

Kiekvienas perkėlimas su senu ir nauju adresu įrašomas į portalo veiklos žurnalą.

## CLI prisijungimas

```bash
rdc auth login
```

Komanda parodo kodą ir adresą, pavyzdžiui, `/account/authorize`. Patvirtinus kodą naršyklėje, prisijungimas baigiamas. Tai veikia ir įrenginiuose be grafinės aplinkos. Automatizavimui perduokite žetoną komanda `rdc auth login --token -` arba nustatykite `REDIACC_TOKEN`.

[Konfigūracijų duomenų saugykla](/lt/docs/config-storage) naudoja atskirą patvirtinimą, kuris susietas su prisijungusia paskyra ir baigia galioti po 10 minučių. Kas ką mato, paaiškina [Saugumo modelis](/lt/docs/security-model).

## Seansai

| Seansas | Trukmė | Atnaujinimas |
|---|---|---|
| Prieigos | 15 minučių | Automatiškai per atnaujinimo seansą |
| Atnaujinimo | 7 dienos | Pakeičiamas po kiekvieno naudojimo |
| Padidintų teisių | 10 minučių | Reikia autentifikuotis iš naujo |

Padidintų teisių seansai saugo jautrius veiksmus: slaptažodžio ir el. pašto keitimą, 2FA nustatymą, nuosavybės perdavimą ir negrįžtamus administratoriaus veiksmus.

## Teisių lygmenys

![Permission Flow](/img/account-permission-flow.svg)

1. **Sistemos vaidmuo.** Prieiga prie sistemos administravimo.
2. **Organizacijos vaidmuo.** Savininkas, administratorius arba narys.
3. **Komandos vaidmuo.** Komandos administratorius arba narys. Organizacijos savininkams ir administratoriams komandos patikros netaikomos.

Užklausą dėl komandos ištekliaus turi leisti visi taikomi lygmenys.

## DI agentai

`rdc` pagal aplinkos požymius ir procesų kilmę kiekvieną iškvietimą priskiria žmogui arba agentui. Agentai gauna mažiau teisių, o kiekvienas sprendimas įrašomas į CLI vietinį audito žurnalą, t. y. failą įrenginyje, kuriame veikia `rdc`. Žurnalą patikrinkite komanda `rdc config audit verify`. Visa matrica pateikta puslapyje [DI agentų saugumas ir apsaugos priemonės](/lt/docs/ai-agents-safety).

## Susiję puslapiai

- [Paskyros tvarkymas](/lt/docs/account-management)
- [Veikla, seansai ir nustatymai](/lt/docs/account-security-activity)
- [Bendrasis prisijungimas ir susietos paskyros](/lt/docs/single-sign-on)
- [Saugumo modelis](/lt/docs/security-model)
- [Laidų kanalai](/lt/docs/release-channels)
