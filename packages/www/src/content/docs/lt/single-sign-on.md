---
title: Bendrasis prisijungimas ir susietos paskyros
description: "Prisijungimas su Google, GitHub, Microsoft ar GitLab, per organizacijos nuosavą OpenID Connect teikėją arba per SAML ar LDAP savo infrastruktūroje įdiegtame serveryje. Taip pat aprašomos susietos paskyros ir tai, kaip seansai lieka priskirti vienai organizacijai."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: lt
sourceHash: "df304669e9657c77"
---

# Bendrasis prisijungimas ir susietos paskyros

Socialinis prisijungimas leidžia patekti į portalą su jau turima Google, GitHub, Microsoft ar GitLab paskyra. Jis prieinamas visuose planuose. Tiekėjas prisijungimo puslapyje rodomas tik tada, kai serveryje jis sukonfigūruotas.

## Socialinis prisijungimas

1. Prisijungimo puslapyje pasirinkite mygtuką **Tęsti su** su norimo tiekėjo pavadinimu.
2. Tiekėjas paprašo sutikimo ir grąžina į Rediacc.
3. Trumpas patvirtinimo puslapis **/account/sso/continue** užbaigia prisijungimą.

Kiekvienas tiekėjas turi patvirtinti el. pašto adresą, o tiekėjo paskyra, kuri to negali, atmetama:

- **Google.** El. paštas turi būti patvirtintas.
- **GitHub.** Paskyroje turi būti patvirtintas pagrindinis el. paštas, o pati paskyra turi būti sukurta bent prieš 7 dienas.
- **Microsoft.** Priimamos asmeninės ir darbo paskyros. Paskyra atpažįstama pagal jos nuomininką (tenant) ir objekto identifikatorių, todėl tas pats žmogus dviejuose nuomininkuose laikomas dviem paskyromis.
- **GitLab.** El. paštas turi būti patvirtintas gitlab.com.

Paskyra atpažįstama pagal pastovų tiekėjo identifikatorių, niekada pagal el. paštą, todėl pakeitus el. paštą pas tiekėją, atveriama ta pati Rediacc paskyra.

## Susiejimas su esama paskyra

Kai tiekėjo el. paštas sutampa su esamos Rediacc paskyros, niekas nesusiejama automatiškai. Susiejimas užbaigiamas tik įvykdžius vieną iš šių sąlygų:

- Naršyklėje jau yra tos paskyros seansas.
- Įvedamas 6 skaitmenų kodas, išsiųstas paskyros el. pašto adresu.

Jei paskyros su tokiu el. paštu nėra, o registracija atvira, paskyra sukuriama, ir el. paštas pažymimas kaip patvirtintas. Iš [uždarytos šalies](/lt/docs/installation#closed-countries) paskyra nesukuriama. Šalyje, kurioje paskyra skirta tik darbui, prisijungus socialine paskyra Rediacc paskyra nesukuriama: pirmajai registracijai reikia el. pašto adreso ir patvirtinimo, kad ji bus naudojama darbui. Įmonės režimu veikiančiame egzemplioriuje registracija uždaryta, o socialinis prisijungimas išjungtas, kol savininkas jo neįjungia.

**Nustatymai** išvardija susietas paskyras. Atsiejus paskyrą baigiami visi seansai, pradėti prisijungus per tą tiekėją. Vienintelio likusio prisijungimo būdo atsieti negalima, todėl pirmiausia turi būti slaptažodis ar kitas tiekėjas.

## Prisijungimo duomenų užraktas

Socialine paskyra pradėtas seansas nėra prisijungimo duomenimis patvirtintas seansas. Prašymas pakeisti slaptažodį, užregistruoti prieigos raktą, nustatyti ar išjungti dviejų veiksnių autentifikavimą, pakeisti el. paštą, keisti atkūrimo duomenis ar atsieti paskyrą atmetamas su 403 `LOCAL_FACTOR_REQUIRED`, kol seanse nepatvirtintas vietinis veiksnys. Naujas autentifikavimo programėlės kodas ar prieigos rakto patikra tame pačiame seanse panaikina užraktą 10 minučių. Prisijungimo nuoroda (magic link) ar slaptažodis neįskaitomi, o kito seanso įrodymas nieko neleidžia.

Be to, socialiniai seansai baigiasi praėjus 12 valandų po prisijungimo, kad ir kiek jais naudotasi.

## Organizacijai priskirti seansai

Kiekvienas seansas priklauso vienai organizacijai, pasirenkamai prisijungiant. Jei organizacijų kelios ir nė viena nenurodyta, seansas priskiriamas paskutinei naudotai.

- Į užklausą, kurioje nurodyta kita organizacija, atsakoma 403 `ORG_SESSION_MISMATCH`, o portalas užrakina visas atrakintas konfigūracijų duomenų saugyklas.
- Portalo darbo srities meniu pasirinkus kitą organizaciją, atveriamas naujas jai priskirtas seansas, o senasis baigiamas. Socialine paskyra pradėtas seansas perjungiamas taip pat. Organizacijos vienkartinio prisijungimo (SSO) seanso perjungti negalima, o organizacija, reikalaujanti savo prisijungimo, atsako 403 `SSO_REQUIRED` ir pateikia prisijungimo URL.
- Į serverio atšauktą seansą atsakoma 401 `SESSION_REBIND`. Seansai, sukurti iki šio priskyrimo atsiradimo, turi prisijungti dar kartą.

CLI šiuos atsakymus paverčia suprantamais pranešimais. Po tokio pranešimo vėl prisijunkite su `rdc auth login` arba pranešime pateiktu prisijungimo URL ir pakartokite komandą.

## Organizacijos bendrasis prisijungimas

Rediacc debesijoje organizacija gali leisti savo žmonėms prisijungti per savo pačios OpenID Connect teikėją. Bendrasis prisijungimas įeina į planus nuo Professional.

1. Savininkas arba administratorius portale atveria **Bendrasis prisijungimas (SSO)** ir įveda teikėjo išdavėją, kliento ID ir kliento paslaptį.
2. Prisijungimo URL pavadinimas tame pačiame puslapyje nustato adresą, kuriuo žmonės prisijungia: `/account/login/<name>`.

Tame puslapyje taip pat patvirtinami organizacijos domenai naudojant TXT įrašą. SCIM, esantis planuose nuo Business, leidžia tapatybės teikėjui pridėti ir šalinti narius. Jo žetonai sukuriami per API, nes portale jiems dar nėra puslapio.

## SAML ir LDAP savo infrastruktūroje įdiegtame serveryje

Prie [savo infrastruktūroje įdiegto serverio](/lt/docs/on-premise) galima prisijungti per pačios įmonės SAML teikėją ar LDAP katalogą. Rediacc debesija nesiūlo nė vieno iš jų, o savo infrastruktūroje įdiegtas serveris nesiūlo socialinio prisijungimo. Bendrasis prisijungimas įeina į planus nuo Professional.

Abiejų būdų nustatymus serveris skaito iš savo aplinkos kintamųjų. Jei nustatyti tik kai kurie privalomi kintamieji, serveris nepasileidžia, o žurnale nurodoma, ko trūksta. `rdc server install` sukurtas „compose“ failas šių kintamųjų neperduoda, todėl kiekvienas naudojamas kintamasis pridedamas į jo paslaugos `web` sąrašą `environment`.

**SAML** reikia `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` ir `PUBLIC_SITE_URL`. Tada prisijungimo puslapyje rodomas mygtukas, vedantis pas teikėją. Teikėjas nustatomas šiomis reikšmėmis:

| Nuostata pas teikėją | Reikšmė |
|---|---|
| Subjekto ID (Entity ID, audience) | `https://<server>/account/api/v1/auth/saml` |
| Atsakymo adresas (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Parašas | Pasirašomas teiginys (assertion), ne tik atsakymas |
| Name ID | Nuolatinis (persistent). El. pašto adresas ar laikinas (transient) ID atmetamas. |
| Atributas | El. pašto adresas kaip `email` arba `mail` |

**LDAP** reikia `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` ir `LDAP_BASE_DN`. Ryšys visada šifruojamas: `ldaps://` arba `ldap://` su `LDAP_START_TLS=true`. `LDAP_CA_CERT` nurodo privačią sertifikavimo įstaigą, o `LDAP_USER_FILTER` pakeičia paieškos filtrą. Jame turi būti `{username}`, kitaip serveris nepasileidžia. Prisijungimas yra užklausa `POST /account/api/v1/auth/ldap/login` su `username` ir `password`. Prisijungimo puslapyje tam nėra formos.

Abiem būdams galioja tos pačios taisyklės:

- Prisijungia tik serverio organizacijos nariai, todėl naujas žmogus pirmiausia pakviečiamas.
- Pirmą kartą prisijungiant el. pašto adresas iš teikėjo ar katalogo susiejamas su nariu. Žmonės ten negali turėti galimybės patys pakeisti šio adreso.
- Vėliau prisijungiant remiamasi nuolatiniu ID, todėl naujas vardas ar el. pašto adresas nieko nekeičia.
- Seansas baigiasi praėjus 12 valandų nuo prisijungimo, ir galioja [prisijungimo duomenų užraktas](/lt/docs/single-sign-on#the-credential-lock).

## Tapatybės priklauso vienam serveriui

Savo infrastruktūroje įdiegtas serveris per pirmąjį SAML ar LDAP prisijungimą suteikia sau ID, ir jį turi kiekviena ten susieta tapatybė. Su Rediacc debesijos tapatybe niekada negalima prisijungti prie savo infrastruktūroje įdiegto serverio, ir atvirkščiai, net kai abu naudoja tą patį tapatybės teikėją. Žmogus, kuris naudojasi abiem, turi dvi atskiras paskyras.
