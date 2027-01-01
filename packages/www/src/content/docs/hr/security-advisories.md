---
title: Sigurnosne obavijesti
description: Kako sigurnosne obavijesti stižu do tima, kako se provjerava izloženost, tko odobrava popravak i kako upravljati onime što primate.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: hr
sourceHash: "07c071a3bfbb96a4"
---

# Sigurnosne obavijesti

Rediacc prati javne izvore o ranjivostima, uređuje važne unose i svakom ih timu dostavlja kao slučaj. Slučaj bilježi jesu li spremnici tima pogođeni, tko se time bavi i koji je popravak odabran i odobren.

## Izvori i uređeni feed

- **Zapisi izvora** dolaze iz baze podataka OSV i CISA-ina popisa Known Exploited Vulnerabilities. Izvor kojem se ne može pristupiti prikazuje se kao nedohvaćen od određenog trenutka, nikada kao čist.
- **Uređene obavijesti** unosi su koje objavljuje Rediacc: pogođene komponente i verzije, sonda za provjeru izloženosti, upit za popravak, ozbiljnost i oznaka poznatog iskorištavanja. Stižu kao potpisani feed, a potpis svakog unosa provjerava se prije upotrebe.

Instalacije bez pristupa internetu uvoze datoteku feeda naredbom `rdc advisory import <file>`.

## Postavke

Kartica **Sigurnosne obavijesti** u postavkama određuje najmanju ozbiljnost, komponente koje se preskaču i primate li obavijesti poslane svima. Obavijest poslana svima ide svakom timu jer se ne zna jesu li pogođeni dok se ne provjeri. Zadano stiže vlasniku i administratorima tima, a svaki se korisnik može odjaviti. Timovi s oznakama tehnološkog stoga primaju i odgovarajuće obavijesti ([Agentske operacije](/hr/docs/agentic-operations#stack-labels)).

## Ploča slučajeva

`/account/advisories` prikazuje slučajeve tima: ozbiljnost, stanje, pogođene repozitorije i ocjene, tko je preuzeo slučaj, zajednički razgovor i pitanja na čekanju.

| Radnja | Učinak |
|---|---|
| **Provjeri sada** | Pokreće provjeru izloženosti |
| **Popravi uz AI** | Klik kojim dajete pristanak i koji pokreće model kod vlastitog pružatelja tog člana |
| **Preuzmi** | Označava da član radi na slučaju; ostali vide tko ga drži i pridružuju se razgovoru |
| **Preskoči**, **Odgodi** | Zatvara slučaj uz razlog ili ga skriva na 1, 7 ili 30 dana |

## Provjera izloženosti

`rdc advisory check <advisory-id> [<repo-ref>...]` pokreće sondu obavijesti nad spremnicima, bez poziva modela, i svakom spremniku daje ocjenu: izloženo, ranjivo ali nedostupno, nije pogođeno ili nepoznato (nikada se ne smatra sigurnim). Pogledajte [Sigurnosne obavijesti: provjere i popravci](/hr/docs/security-advisories-fixes#exposure-check).

## Strategije popravka

[Strategije](/hr/docs/security-advisories-fixes#strategies) su definirane, a za svaku je naveden gubitak podataka. Kartica s pitanjem koja ih nudi planirana je, ali još nije ugrađena.

## Odobrenja

Danas asistent u razgovoru o slučaju radi kao i u svakom drugom razgovoru: prije nekih koraka pita, a drugi se koraci mogu izvršiti bez pitanja ([Razgovor s asistentom](/hr/docs/ai-console#assistant-chat)). Planirano, ali još nije ugrađeno: administrator tima odgovara na pitanje o strategiji, opsegu odobrenja i svakom odabiru koji vodi do gubitka podataka, a prvi odgovor vrijedi i sprema se s imenom onoga tko je odgovorio.

Kad to bude ugrađeno, jedno odobrenje pokriva pojedini korak, svaki korak odabrane strategije na jednom repozitoriju koji ne ugrožava podatke, istu strategiju na svakom pogođenom repozitoriju ili kao trajno dopuštenje pokriva sigurne korake obavijesti na imenovanim repozitorijima. Odobrenje je vezano uz plan, pa drukčiji plan treba vlastito, a istječe nakon 24 sata. Korak koji može dovesti do gubitka podataka nikada nije unaprijed odobren: pita kad se izvodi i nijedno ga trajno dopuštenje ne oslobađa.

### Odobravanje iz upozorenja

1. Otvorite upozorenje, koje sa zahtjevom vodi na `/account/approve/`.
2. Pročitajte plan, koji se prikazuje prije nego što se išta traži.
3. Odobrite pristupnim ključem vezanim uz taj zahtjev. Ako pristupnog ključa nema, koriste se prijavljena sesija i dodatna provjera.

Na istoj se stranici odobravaju naredbe koje je pokrenuo CLI, uz kod za uparivanje. Odobrite samo ako se podudara s kodom prikazanim ondje gdje je naredba pokrenuta. Istekao zahtjev ne može se odobriti.

## Uređivanje (root)

`/account/admin/advisories` je stranica za izradu obavijesti u root instalaciji. Na njoj su popis zapisa izvora i uređene obavijesti, koje se ondje mijenjaju, isprobavaju na testnim podacima za sonde te objavljuju ili povlače. **Nacrt uz AI** troši Rediacc kredite. Oznaka za slanje svima otvara slučaj za svaki tim.

## Povezano

- [Sigurnosne obavijesti: provjere i popravci](/hr/docs/security-advisories-fixes)
- [Agentske operacije](/hr/docs/agentic-operations)
- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
