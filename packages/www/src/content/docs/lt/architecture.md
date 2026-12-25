---
title: Architektūra
description: "Ką Rediacc suteikia kiekvienai saugyklai: CLI ir serverio agentą, izoliuotą Docker demoną ir šifravimą kiekvienai saugyklai, ir kur laikoma konfigūracija"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: lt
sourceHash: "0044f3aacab2aaa9"
---

# Architektūra

Rediacc sudaro dvi dalys, bendraujančios per SSH: `rdc` CLI operatoriaus darbo kompiuteryje ir Rediacc agentas kiekviename serveryje. Šiame puslapyje aprašoma, kaip jos pasidalija darbą, kokią izoliaciją gauna kiekviena saugykla ir kur laikoma konfigūracija.

## Visa sandara

Srautas iš interneto per atvirkštinį tarpinį serverį patenka į serveryje esančias saugyklas. Kiekviena saugykla yra atskiras izoliuotas vienetas:

- **Savas Docker demonas.** Konteineriai, atvaizdai, tinklai ir tomai priklauso vienai saugyklai.
- **Savas privatus tinklo adresų rėžis.** Kiekviena paslauga gauna savo adresą, o skirtingų saugyklų konteineriai negali pasiekti vienas kito.
- **Savas šifravimo raktas.** Saugyklos duomenys diske šifruojami, o raktas laikomas kliento konfigūracijoje.

Atvirkštinis tarpinis serveris (Traefik) aptinka veikiančius visų saugyklų konteinerius ir nukreipia į juos viešą srautą be jokio rankinio tarpinio serverio konfigūravimo. Žr. [Tinklas](/lt/docs/networking).

## Du įrankiai

- **rdc** veikia macOS, Linux ar Windows. Jis skaito vietinę konfigūraciją, per SSH jungiasi prie serverių ir valdo Rediacc agentą.
- **Rediacc agentas** veikia serveryje su root teisėmis. Jis tvarko šifruotas saugyklas, jų Docker demonus, paslaugų orkestravimą ir atvirkštinį tarpinį serverį. `rdc` jį įdiegia ir nuolat atnaujina.

Kiekviena `rdc` komanda atlieka darbą per SSH, todėl rankiniu būdu jungtis per SSH nereikia. Trumpą taisyklę apie abi dalis žr. [CLI ir serverio agentas](/lt/docs/cli-and-server-agent). Apie vietinį bandomąjį klasterį žr. [Eksperimentinės virtualiosios mašinos](/lt/docs/experimental-vms).

## Naudotojas rediacc

`rdc machine setup` sukuria sistemos naudotoją `rediacc`, kuriam priklauso saugyklų failai ir kurio teisėmis vykdomos Rediaccfile funkcijos. Juo niekas neprisijungia. `rdc` jungiasi sukonfigūruotu SSH naudotoju (pavyzdžiui, `deploy`), o darbas su saugykla vykdomas kaip `rediacc`.

1. SSH naudotojui reikia `sudo` teisių.
2. Visi saugyklos duomenys priklauso `rediacc`, kad ir kuris SSH naudotojas ją tvarkytų.
3. Rediaccfile funkcijos `up()` ir `down()` vykdomos kaip `rediacc`.

## Docker izoliacija

Paleidus saugyklą, ji gauna jai skirtą Docker demoną:

- Skirtingų saugyklų konteineriai nemato vienas kito.
- Kiekviena saugykla turi savo atvaizdų podėlį, tinklus ir tomus.
- Paties serverio Docker demonas, jei toks yra, lieka atskiras.

Rediaccfile funkcijos ir saugyklos komandų apvalkalai automatiškai pasiekia tinkamą demoną, nes `DOCKER_HOST` jau nustatytas. Demono duomenys laikomi šifruotos saugyklos viduje, todėl izoliuoti nuo paties serverio ir kitų saugyklų.

DI agentas, įeinantis į saugyklą komanda `rdc term connect <repo>`, gauna tokią pačią izoliaciją: neprivilegijuotą `rediacc` seansą, apribotą ta saugykla ir vienu jos demonu. Darbas visada pradedamas nuo atšakos, ir kiekviena užduotis gauna savo, todėl agentas niekada neliečia pagrindinės (grand, gamybinės) saugyklos. Žr. [DI agentų saugumas ir apsaugos priemonės](/lt/docs/ai-agents-safety).

## Konfigūracijos sandara

Visa CLI būsena yra vienas JSON failas kataloge `~/.config/rediacc/`, pavyzdžiui, `rediacc.json`. Numatytoji konfigūracija sukuriama pirmą kartą naudojant, o `rdc config init <name>` sukuria konfigūraciją nurodytu pavadinimu. Tiesioginiam SSH nereikia jokios išorinės paslaugos. Pasirenkama [šifruota konfigūracijos sinchronizacija](/lt/docs/config-storage) tą patį failą saugo kiekvienai komandai. Jo skiltys ir saugus redagavimas aprašyti puslapyje [Konfigūracijos sandara](/lt/docs/architecture-config).

## Daugiau informacijos

- [Duomenų saugojimas ir šifravimas](/lt/docs/architecture-storage): šifruotos saugyklos, saugojimo posistemiai ir Kubernetes saugyklos
- [Konfigūracijos sandara](/lt/docs/architecture-config): konfigūracijos failas ir kaip jį redaguoti

## Susiję puslapiai

- [CLI ir serverio agentas](/lt/docs/cli-and-server-agent)
- [Serverio žinynas](/lt/docs/server-reference)
- [Saugumo modelis](/lt/docs/security-model)
