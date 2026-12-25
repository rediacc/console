---
title: "Duomenų regionai"
description: "Kur saugomi paskyros duomenys, kas garantuojama kiekviename regione ir kaip veikia regioninis duomenų buvimas."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: lt
sourceHash: "5f34880b7a0065fa"
---

# Duomenų regionai

Paskyra sukuriama viename duomenų regione, ir jos duomenys laikomi to regiono duomenų saugykloje. Šis pasirinkimas yra nuolatinis: paskyros negalima perkelti į kitą regioną, ir tokio perkėlimo būdo nėra. Regioną rinkitės pagal tai, kur duomenys turi būti pagal teisės aktus, o ne pagal tai, kur šiandien stovi serveriai.

## Regionai

| Regionas | Domenas | Vieta |
|---|---|---|
| Europa (ES) | `eu.rediacc.cloud` | Europos Sąjunga |
| Jungtinės Valstijos (JAV) | `us.rediacc.cloud` | Rytinė Šiaurės Amerika |
| Azija ir Ramiojo vandenyno regionas | `asia.rediacc.cloud` | Azija ir Ramiojo vandenyno regionas |

Vieta yra Cloudflare regionas, o ne duomenų centro miestas, ir Cloudflare, JAV įmonė, konkretaus miesto nežada.

Produktas veikia `rediacc.cloud` domenuose. Dokumentacija ir rinkodaros svetainė yra adresu `www.rediacc.com`. Jos regionų parinkiklis registruojantis pasiūlo regioną pagal lankytojo vietą, o prisijungiant peradresuoja į paskyros regioną po trumpo atgalinio skaičiavimo, kurį galima atšaukti. Įmonės, turinčios savo diegimą, naudoja parinkiklio parinktį „Enterprise klientas?“. Regionui rasti siunčiamas tik el. pašto domenas, o adresas naudojamas tik iš anksto užpildyti prisijungimo puslapį.

## Kas lieka regione

- **Paskyros duomenys:** el. paštas, vardas, organizacija, narystė komandose, įrenginių pavadinimai ir audito žurnalas. Cloudflare juos gali perskaityti.
- **Atsiskaitymo ir prenumeratos įrašai:** planas, aktyvinimai ir licencijų išdavimai.
- **Užšifruoti konfigūracijos duomenys:** užšifruoti kliento pusėje, serveris jų perskaityti negali.
- **Rediacc debesijoje laikomos atsarginės kopijos:** prieš įkeliant užšifruojamos raktais, kuriuos turi klientas.
- **Automatiniai el. laiškai:** slaptažodžio atkūrimai, prisijungimo nuorodos ir pranešimai, siunčiami iš regioninio galinio taško. Azijos ir Ramiojo vandenyno regionas naudoja ES galinį tašką.

## Kas yra globalu

- **CLI leidimų failai:** vieši dvejetainiai failai globaliame CDN.
- **Rinkodaros svetainė ir dokumentacija:** teikiamos visame pasaulyje iš pakraščio (edge) vietų.

## Kiekvieno regiono infrastruktūra

| Komponentas | ES | JAV | Azija ir Ramiojo vandenyno regionas |
|---|---|---|---|
| Duomenų bazė | Pageidaujama vieta: Rytų Europa | Pageidaujama vieta: rytinė Šiaurės Amerika | Pageidaujama vieta: Azija ir Ramiojo vandenyno regionas |
| Konfigūracijų, atsarginių kopijų ir audito duomenų saugykla | ES jurisdikcija (garantuojama) | Be jurisdikcijos (kiek įmanoma) | Be jurisdikcijos (kiek įmanoma) |
| El. paštas | Frankfurtas | Virdžinija | Frankfurtas |

ES regione konfigūracijų, atsarginių kopijų ir audito žurnalo duomenų saugyklai taikoma garantuota jurisdikcija, kurią Cloudflare įgyvendina kaip griežtą apribojimą. Duomenų bazėms, taip pat JAV bei Azijos ir Ramiojo vandenyno regiono duomenų saugykloms nurodoma tik pageidaujama vieta, kurios laikomasi, kiek įmanoma. Cloudflare negarantuoja, kad jos veiks nurodytame regione.

Cloudflare lieka JAV įmonė, kuriai taikoma JAV teisė. Kiekviename plane su paskyra paskyrų paslaugą galima paleisti ir savo serveryje: žr. [Diegimas savo serveriuose](/lt/docs/on-premise).

Kiekvienas regionas turi savo duomenų bazę ir duomenų saugyklą, o užklausų tarp regionų nėra. Regionus kerta trys duomenų srautai. Azijos ir Ramiojo vandenyno regiono el. laiškai siunčiami iš ES galinio taško. Visų regionų telemetrija patenka į vieną galinį tašką ES. Jei organizacija yra priėmusi tekstą apie Rediacc AI, jos pokalbiai per pasaulinį Cloudflare tinklą keliauja į Anthropic. Anthropic gali juos tvarkyti Jungtinėse Valstijose, Europoje, Azijoje ir Australijoje, o duomenis saugo Jungtinėse Valstijose. Išsamiau nurodyta [Duomenų tvarkymo sutartyje](/lt/data-processing-agreement).

## Konfigūracijos šifravimas

Konfigūracijos duomenys užšifruojami kliento pusėje prieš įkeliant, todėl serveris laiko tik šifruotą tekstą. Visas konfigūracijas šifruoja vienas organizacijos raktas, o kiekvienas narys jį atveria prieigos raktu arba atkūrimo kodu. Serveris šio rakto niekada neturi. Žr. [Konfigūracijų duomenų saugykla](/lt/docs/config-storage).

## Atitikties peržiūrai

- Naudotojo paskyra yra tik viename regione.
- Kiekvienas regionas turi savo duomenų bazę ir duomenų saugyklos talpyklą (bucket).
- Rediacc saugo organizacijos raktą tik užšifruotu pavidalu ir negali jo atverti. Debesijos komandų paslauga gauna tų konfigūracijos dalių, kurias ji atveria, raktus ([kurias dalis ir kiek laikui](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Susiję puslapiai

- [Atitiktis BDAR](/lt/docs/legal-gdpr)
- [Duomenų suverenitetas](/lt/docs/legal-data-sovereignty)
- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
- [Paskyros tvarkymas](/lt/docs/account-management)
