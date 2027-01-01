---
title: "Kontroliniai taškai ir istorija"
description: "Ką išsaugo kontrolinis taškas, kaip skaityti istoriją ir pakeitimus, kaip grįžti atgal naujoje kopijoje ir kiek kiekvienas kontrolinis taškas kainuoja jūsų plane."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: lt
sourceHash: "895d77c23b59d58b"
---

# Kontroliniai taškai ir istorija

**Kontrolinis taškas** yra išsaugota visos saugyklos būsena: programa, jos duomenų bazė ir failai kartu. `rdc repo commit` jį padaro akimirksniu bet kokio dydžio saugykloje, nes visais nepakeistais duomenimis kontrolinis taškas dalijasi su darbine kopija. Kontroliniai taškai operatoriui ar jam dirbančiam DI agentui suteikia istoriją, kurią galima skaityti, būdą pamatyti, kas pasikeitė, ir saugų kelią atgal.

## Kas yra kontrolinis taškas

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Darbinė kopija turi būti prijungta, ir ji gali veikti. Kontrolinis taškas užfiksuoja pranešimą, autorių, laiką ir pirminį kontrolinį tašką, todėl kontroliniai taškai sudaro istoriją. Darbinė kopija lieka nepakeista ir dirba toliau. Komanda išveda kontrolinio taško GUID ir vietinėje konfigūracijoje įrašo, kur jis yra.

Kontrolinis taškas yra tik skaitomas. Jo negalima prijungti ar paleisti, ir vėliau niekas jo negali pakeisti, todėl į jį galima patikimai grįžti. Norėdami jį paleisti ar redaguoti, išskleiskite jį į naują kopiją (žr. [Grįžimas atgal](#go-back)).

## Būsena kaip po elektros dingimo (crash-consistent)

Veikiančios programos kontrolinis taškas atitinka būseną po elektros dingimo: jame yra tai, kas liktų diske staiga dingus elektrai. Duomenų bazės su žurnalu ar išankstinio rašymo žurnalu (PostgreSQL, MySQL, SQLite ir dauguma kitų) kitą kartą pasileidusios iš tokios būsenos atsikuria, kaip ir po elektros dingimo. Įrašai, dar esantys programos atmintyje, į kontrolinį tašką nepatenka. Jei reikia visiškai ramios būsenos, prieš darydami kontrolinį tašką sustabdykite programą komanda `rdc repo down`.

## Istorijos skaitymas

```bash
rdc repo log my-app:work
```

`log` išvardija darbinės kopijos kontrolinius taškus, pradedant naujausiu, su kiekvieno pranešimu, autoriumi ir laiku. Komanda skaito tik istorijos įrašus, todėl nieko neatrakina ir veikia greitai, kad ir kiek kontrolinių taškų būtų.

## Kas pasikeitė

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` išvardija failus, kurie buvo pridėti, pakeisti, ištrinti ar pervadinti tarp dviejų susijusių būsenų, pavyzdžiui, kontrolinio taško ir darbinės kopijos arba dviejų kontrolinių taškų. Komanda neskaito saugyklos duomenų, todėl jos trukmė priklauso nuo pakeitimo dydžio, o ne nuo saugyklos dydžio. `--content <path>` parodo vieno tekstinio failo eilučių skirtumus. Visas parinktis žr. [rdc repo diff](/lt/docs/repo-diff).

## Grįžimas atgal

Grįžtant niekas niekada neperrašoma. `checkout` nukopijuoja kontrolinį tašką į **naują** įrašomą kopiją, o darbinė kopija ir visi kontroliniai taškai lieka, kokie buvę:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Pirmasis argumentas yra šakos pavadinimas darbinėje kopijoje (žr. [Šakų pavadinimai](#branch-names)) arba, be `--from`, visas kontrolinio taško GUID, kokį išveda `rdc repo commit` ir `rdc repo log`. Užrašytas forma `<guid>@<machine>`, jis nurodo ir įrenginį, kuriame yra kontrolinis taškas. Paleiskite naują kopiją, patikrinkite ją ir palikite arba ištrinkite. Jei ji turi pakeisti gamybinę aplinką, `rdc repo promote my-app:rollback-test` paverčia ją gamybine saugykla. Ši komanda naikina duomenis, nes pakeičia tai, kas yra gamybinėje aplinkoje. Ji keičia pagrindinę (grand) saugyklą, todėl visada prašo patvirtinimo: prieigos rakto palietimo, kai konfigūracija yra [konfigūracijų duomenų saugykloje](/lt/docs/config-storage).

## Suliejimas

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Suliejama sąmoningai stambiai, ištisais failais ar visa būsena. Be `--resolve` paskirtis perima visą šaltinio būseną. Su `--resolve ours` arba `--resolve theirs` vienoje pusėje pakeisti failai imami iš tos pusės, o abiejose pusėse pakeisti failai imami ištisai iš tos pusės, kurią nurodo parinktis. Nėra nei suliejimo eilučių lygmeniu, nei konfliktų žymų. Žr. [Įrašų suliejimas ir sutvarkymas](/lt/docs/repo-branching-merge).

## Išvalymas

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Niekas nepašalinama automatiškai: saugojimo politikos nėra. Kontrolinis taškas diske užima vietą tik tiek, kiek po jo pasikeitė duomenų, bet tai kaupiasi, todėl užimama vieta auga su kiekvienu kontroliniu tašku, kol nepaleidžiama `gc`. `gc` ištrina kontrolinius taškus, kurių nepasiekia joks šakos pavadinimas ir joks `HEAD`, ir tik su `--apply`. Ji neliečia senų duomenų, kuriuos pakeitė pavertimas pagrindine (promote), t. y. elementų, pažymėtų `pre-promote-`.

## Šakų pavadinimai

```bash
rdc repo branch my-app:work --branch before-migration
```

Šakos pavadinimas rodo į naujausią darbinės kopijos kontrolinį tašką, todėl `checkout` gali nurodyti pavadinimą vietoj GUID. Šakų pavadinimai, `HEAD` ir ankstesnių padėčių įrašai laikomi vietinėje CLI konfigūracijoje, ne įrenginyje, taip pat kaip git atskiria objektus nuo nuorodų. Siunčiant kontrolinį tašką į kitą įrenginį, nusiunčiamas kontrolinis taškas, bet ne jo šakų pavadinimai.

## DI agentams

[MCP serverio sąranka](/lt/docs/ai-agents-mcp) siūlo tas pačias operacijas kaip įrankius: `repo_commit`, `repo_log`, `repo_diff` ir `repo_checkout`. Agentas gali padaryti kontrolinį tašką prieš rizikingą veiksmą, perskaityti, ką pakeitė jo darbas, ir pradėti iš naujo nuo kontrolinio taško naujoje kopijoje, neliesdamas gamybinės aplinkos. Keisti gamybinę saugyklą neleidžiama, kol to aiškiai neleidžia žmogus; žr. [DI agentų saugumas](/lt/docs/ai-agents-safety).

## Kiek kainuoja kontrolinis taškas

Kiekvienas kontrolinis taškas yra nauja saugykla su savo licencija, ir kiekviena checkout komanda sukurta kopija taip pat.

- **Su paskyra** (Free paskyra arba mokamas planas) kiekvienas kontrolinis taškas ir kiekviena checkout komanda sukurta kopija panaudoja vieną serverio diegimą iš plano mėnesinio kiekio. [Plano ribose](/lt/docs/subscription-licensing) nurodytas diegimų skaičius per mėnesį. Vienas kontrolinis taškas panaudoja lygiai vieną diegimą, o vėliau pratęsiant jo licenciją nepanaudojamas nė vienas.
- **Kontroliniai taškai neįskaitomi į saugyklų ribą.** Į ribą įskaitomos tik pradinės saugyklos, todėl dėl ilgos istorijos plano riba niekada neviršijama.
- **Be paskyros** (nemokama licencija) kiekvienas kontrolinis taškas ir kiekvienas `checkout` panaudoja vieną iš 3 nemokamų licencijų, kurias įrenginys gali turėti vienu metu; kiekviena galioja 48 valandas.

Didesnis kontrolinių taškų skaičius yra viena iš priežasčių pereiti į mokamą planą: didesnio diegimų kiekio pakanka dažniems kontroliniams taškams, pavyzdžiui, po vieną prieš kiekvieną agento vykdymą.

**Susiję puslapiai:** [Šakojimas kaip su Git](/lt/docs/repo-branching), [rdc repo diff](/lt/docs/repo-diff), [Šakojimo pamoka](/lt/docs/tutorial-branching), [DI agentų saugumas](/lt/docs/ai-agents-safety).
