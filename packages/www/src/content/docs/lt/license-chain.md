---
title: "Licencijų grandinė ir delegavimas"
description: "Kaip Rediacc užtikrina, kad licencijų išdavimo klastojimą būtų galima aptikti, ir kaip veikia deleguotas pasirašymas, kai diegiama savo serveriuose."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: lt
sourceHash: "b022967ff67ec012"
---

# Licencijų grandinė ir delegavimas

Kiekviena paskyrų serverio išduota licencija įrašoma į registrą, kurį galima tik papildyti, o kiekvienas įrašas kriptografiškai susietas su ankstesniuoju. Todėl klastojimą, pakartotinį panaudojimą ir dalijimąsi licencijomis galima aptikti pačiame įrenginyje. Kai diegiama savo serveriuose, tai papildo delegavimo sertifikatas, leidžiantis vietiniam serveriui pasirašyti licencijas neviršijant prenumeratos ribų.

## Nuo ko apsaugo grandinė

- **Praleisti ar sukeisti įrašai.** Kiekvienos prenumeratos eilės numeriai tik didėja.
- **Pakeista istorija.** Kiekvienas įrašas susietas su visais ankstesniais, todėl pakeitus seną licenciją nebegalioja visos vėlesnės.
- **Serverio grąžinimas atgal.** Kiekvieno serverio Rediacc agentas prisimena didžiausią matytą kiekvienos saugyklos eilės numerį, todėl atgal laike grįžęs serveris atmetamas.

Įrenginys atmeta licenciją, neišlaikiusią bet kurios iš šių patikrų, ir nurodo priežastį. Pakartotinis jau įdiegtos licencijos patikrinimas priimamas, todėl saugyklos kaskart paleidžiamos įprastai.

## Ką tikrina įrenginys

| Patikra | Ką reiškia nesėkmė |
|---|---|
| Parašas galioja | Licencija suklastota arba pakeista |
| Eilės numeris ne mažesnis už paskutinį matytą | Serveris grąžino grandinę atgal |
| Pasikartojantis numeris turi tą pačią grandinės maišą | Išsišakojusi grandinė panaudojo numerį pakartotinai |
| Grandinės maiša atitinka licencijos turinį | Grandinės įrašas pakeistas |

Įrašytą grandinės būseną skaito ar keičia tik operacijos, tikrinančios visu lygiu. Saugyklos paleidimas jos niekada nekeičia. Žr. [Ko reikia kiekvienai operacijai](/lt/docs/subscription-licensing-operations).

## Kaip išduodama ir pratęsiama licencija

Darbo kompiuteris, būdamas autentifikuotas, paprašo licencijos, o serveris ją pasirašo suteikdamas kitą eilės numerį. Pratęsimą vykdo įrenginys, kuris neturi paskyros prisijungimo duomenų: teisę įrodo pati įdiegta licencija. Pratęsiant išlaikoma saugyklos tapatybė ir nustatomi nauji galiojimo terminai. Pratęsimas niekada neatmetamas dėl įrenginių skaičiaus, o nauja licencija gali būti atmesta. Žr. [Licencijų pratęsimas įrenginiuose](/lt/docs/subscription-licensing-renewal).

Pratęsimas gali būti atmestas su vienu iš šių kodų. Atmetus įdiegta licencija nepaliečiama.

| Kodas | Reikšmė |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Parašas arba grandinės maiša nesutampa su serverio įrašu |
| `INVALID_LICENSE_PAYLOAD` | Netinkamas licencijos formatas |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Pridėtas delegavimo sertifikatas netinkamas, nebegalioja arba atšauktas |
| `LICENSE_IDENTITY_MISMATCH` | Tai ne licencijuotas įrenginys, o 40 dienų lengvatinis laikotarpis praėjo |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Reikia sutvarkyti prenumeratą |
| `MACHINE_REMOVED` | Įrenginys pašalintas iš paskyros. Žr. [Kodėl pratęsimas atmetamas](/lt/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Saugykla priklauso kitai prenumeratai |
| `LICENSE_RENEWAL_FAILED` | Kita nesėkmė |

## Delegavimas savo serveriuose
Savo infrastruktūroje įdiegtas paskyrų serveris pasirašo licencijas savo raktu, kurį įgalioja pagrindinio paskyrų serverio delegavimo sertifikatas. Rediacc agentas tikrina abu lygius: sertifikatą pagal Rediacc, o licenciją pagal sertifikatą. Įrenginys atmeta licenciją, viršijančią planą, saugyklos dydį ar bendrą sertifikate nurodytą išdavimų skaičių arba naudojamą sertifikatui nebegaliojant. Įrenginius ir mėnesinius išdavimus skaičiuoja pats vietinis serveris. Kiekviena prenumerata turi vieną aktyvų sertifikatą, o klientai jį tvarko portale adresu **/account/delegation-certs**.

Galiojimas, plano numatytosios reikšmės, vieno aktyvaus sertifikato užtikrinimas ir darbo portale eiga aprašyti puslapyje [Delegavimo sertifikatai](/lt/docs/license-chain-delegation). Pratęsimas be ryšio, išsišakojusios grandinės aptikimas ir auditai aprašyti puslapyje [Pratęsimas ir auditas be išorinio ryšio](/lt/docs/license-chain-air-gapped).

## Susiję puslapiai

- [Delegavimo sertifikatai](/lt/docs/license-chain-delegation)
- [Pratęsimas ir auditas be išorinio ryšio](/lt/docs/license-chain-air-gapped)
- [Diegimas savo serveriuose](/lt/docs/on-premise)
- [Prenumerata ir licencijavimas](/lt/docs/subscription-licensing)
- [Laidų kanalai](/lt/docs/release-channels)
