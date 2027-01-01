---
title: "Skladnost s HIPAA"
description: "Kako arhitektura šifriranja in izolacije Rediacc ustreza zahtevam HIPAA glede zaščitnih ukrepov za zdravstvene podatke."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: sl
sourceHash: "25d5c42c279aecac"
---

Zakon o prenosljivosti in odgovornosti zdravstvenega zavarovanja (HIPAA) določa ameriške standarde za varovanje zaščitenih zdravstvenih podatkov (PHI), ki jih hranijo zavezani subjekti in njihovi poslovni sodelavci. Celotno besedilo: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc zagotavlja tehnične zaščitne ukrepe. Skladnost s HIPAA zahteva tudi pravilnike, analizo tveganj, usposabljanje in pogodbe, ki jih nobena programska oprema ne zagotovi.

## Tehnični zaščitni ukrepi

| Zahteva | Sklic | Zmožnost Rediacc |
|-------------|-----------|--------------------|
| Nadzor dostopa | 45 CFR 164.312(a) | Preverjanje pristnosti s ključem SSH, žetoni API z omejenim obsegom in vezavo na IP, izolacija med repozitoriji. |
| Revizijski nadzor | 45 CFR 164.312(b) | Revizijski dnevnik zajema preverjanje pristnosti, žetone API, shrambo konfiguracij, licenciranje in operacije na strojih, s pregledom po uporabnikih in ekipah ter izvozom JSON. |
| Celovitost | 45 CFR 164.312(c) | Forki ohranijo kopijo izvirnih podatkov pred spremembo. `rdc repo admin validate` preveri šifriran repozitorij, njegov datotečni sistem in konfiguracijo. |
| Šifriranje | 45 CFR 164.312(a)(2)(iv) | Vsak repozitorij je v mirovanju šifriran z lastnim ključem. Shramba konfiguracij se šifrira na odjemalcu. |
| Varnost prenosa | 45 CFR 164.312(e) | Oddaljene operacije tečejo prek SSH, varnostne kopije pa prenašajo šifrirane nosilce. |

## Upravni in fizični zaščitni ukrepi

| Zahteva | Zmožnost Rediacc |
|-------------|--------------------|
| Dostop zaposlenih | Žetoni API z omejenim obsegom in dostop po ekipah, pri čemer se žetoni ob odstranitvi iz ekipe prekličejo. |
| Varnostni incidenti | Revizijski dnevnik pri operacijah, ki jih zajema, zabeleži, kdo je kaj naredil. Zapisi o tokovih za plačljive pakete, ki pokažejo količino in cilj, ne vsebine, so načrtovani in pri uporabniških računih, ki jih gosti Rediacc, še niso na voljo. Posebno poročilo za HIPAA se ne ustvari. |
| Načrtovanje neprekinjenega delovanja | Šifrirane varnostne kopije na več ciljih z `rdc repo push` in `rdc repo pull` ter forki za obnovitev. |
| Varnost prostorov in naprav | Stroje nadzoruje stranka. Nepriklopljen repozitorij je šifriran nosilec, ki ga brez poverilnic ni mogoče prebrati. |

## Pogodbe s poslovnimi sodelavci

Programska oprema Rediacc teče na strankini infrastrukturi. Podatki repozitorijev ne gredo skozi sisteme Rediacc, razen gostovanih varnostnih kopij, ki so šifrirane s ključi, ki jih ima stranka, in tistega, kar [gostovana ukazna storitev](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) in klepet z UI prebereta, kadar ju stranka uporablja. Rediacc sam ne ponuja pogodbe BAA. Rediacc AI se ne sme uporabljati z zdravstvenimi podatki. Pogodba BAA je običajno potrebna s ponudnikom infrastrukture, na primer z gostiteljem v oblaku ali pri kolokaciji.

Neobvezna shramba konfiguracij prek strežnika uporabniških računov Rediacc usklajuje konfiguracije, šifrirane na odjemalcu, ki jih ta ne more dešifrirati. Ali storitev uporabniških računov Rediacc potrebuje pogodbo BAA, je odvisno od tega, kaj organizacija v njej hrani. PHI naj ne bo v konfiguracijskih vnosih, imenih repozitorijev in oznakah, stališče pa potrdite s pravnim svetovalcem.

## Razvojne kopije

Fork repozitorija s PHI vsebuje PHI. Kljuke `up()` v datoteki Rediaccfile lahko po forku zaženejo lastne skripte organizacije, ki odstranijo PHI in žetone. Rediacc sam podatkov ne razosebi, zato rezultat preverite, preden kopijo uporabijo razvijalci.

## Povezane strani

- [Pregled skladnosti](/sl/docs/legal-overview)
- [Shramba konfiguracij](/sl/docs/config-storage)
- [Varnostni model](/sl/docs/security-model)
