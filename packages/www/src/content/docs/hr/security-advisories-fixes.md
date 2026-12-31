---
title: "Sigurnosne obavijesti: provjere i popravci"
description: "Provjera izloženosti i strategije popravka koje agent nudi za pogođeni repozitorij, što svaka čini s podacima te pitanja koja se postavljaju prije probnog forka."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: hr
sourceHash: "3d13867263b71051"
---

# Sigurnosne obavijesti: provjere i popravci

Provjera izloženosti kaže je li repozitorij pogođen. Donje strategije popravci su predviđeni za pogođeni repozitorij, a za svaku je naveden gubitak podataka. Kartica s pitanjem koja ih nudi u agentu i odobrenje popravka od administratora tima ([Sigurnosne obavijesti](/hr/docs/security-advisories#approvals)) planirani su i još nisu uključeni: zasad se strategija provodi `rdc` naredbama koje navodi.

## Provjera izloženosti

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Provjera pokreće sondu iz obavijesti nad spremnicima, bez poziva modela. Sonda čita verziju, vrijednost varijable okruženja, podudaranje u konfiguraciji ili izloženost spremnika, koristi samo binarne datoteke s popisa dopuštenih, a njezin se potpis najprije provjerava. Svaki spremnik dobiva jednu ocjenu.

| Ocjena | Značenje |
|---|---|
| Exposed (izloženo) | Pogođen i dostupan |
| Vulnerable, unreachable (ranjivo, nedostupno) | Pogođen, ali nedostupan |
| Unaffected (nije pogođeno) | Nije pogođen |
| Unknown (nepoznato) | Nije se mogao očitati; nikada se ne smatra sigurnim |

Naredba završava s kodom `1` kada se neki repozitorij nije mogao očitati.

## Strategije

| Strategija | Što se događa | Gubitak podataka |
|---|---|---|
| Proba na forku, zatim primjena na mjestu | Popravak se najprije izvodi na forku, a zatim na repozitoriju nakon snimke stanja. Preporučeno | Nema ako uspije. Povratak na staro gubi kasnije zapise |
| Na mjestu uz snimku stanja | Snimka stanja, primjena, provjera. Za nadogradnje zakrpa | Povratak na staro gubi kasnije zapise |
| Popravak na forku, zatim promicanje | Fork se promiče, a stari se podaci čuvaju kao rezervni fork | Zapisi između forka i promicanja |
| Promicanje uz zamrzavanje zapisivanja | Zapisivanje se zamrzava, posljednji se fork popravlja i promiče, a zatim se zapisivanje nastavlja | Nema. Zastoj traje koliko i zamrzavanje |
| Promicanje uz sustizanje | Promjene nastale nakon forka spajaju se prije promicanja | Moguć, jer spajanje radi na datotekama. Nije za repozitorije s volumenima baza podataka; to zasad ništa ne sprječava |
| Blue-green prebacivanjem rute | Promet prelazi na popravljeni fork i može se odmah vratiti | Zapisi koje fork nije vidio |
| Canary | Određeni udio prometa najprije ide na popravljenu sliku. Samo za repozitorije u klasteru | Nema |
| Najprije sigurnosna kopija | Sigurnosna kopija, primjena na mjestu, obnova u slučaju neuspjeha | Obnova gubi kasnije zapise |
| Ublažavanje bez nadogradnje | Promjena konfiguracije uklanja okidač | Dostupnost, ne podaci |
| Preskakanje, odgoda ili prihvaćanje rizika | Stanje slučaja mijenja se uz navedeni razlog | Nema |

## Prije probnog forka

Planirano: agent će prije probnog forka postaviti dva pitanja, preporučiti najuži izbor i svoj upit za popravak prikazati u razgovoru samo za čitanje kao „Prompt from Rediacc, revision N”. Dotad se oboje postavlja ručno:

1. **Izlazni mrežni promet** forka: novi fork dobiva `registry`, pa sam fork ne doseže ništa izvana, a slike preuzima samo njegov Docker daemon. Sam fork i dalje može razrješavati imena preko poslužitelja imena svojeg stroja, a `none` prekida i to. `rdc repo policy set <fork> --egress` postavlja `none`, `registry`, `open` ili popis poslužitelja (fork doseže navedene poslužitelje), pogledajte [Izlazni promet forka](/hr/docs/repositories-limits#fork-egress).
2. **Montiranje podataka**: `rdc repo fork --read-only` pokreće spremnike forka nad prikazom njegovih podataka koji je samo za čitanje.

## Odabir

- Odaberite probu kada repozitorij sadrži podatke koji se ne mogu ponovno izraditi.
- Upotrijebite zamrzavanje zapisivanja kada se nijedan zapis ne smije izgubiti, a kratak je zastoj prihvatljiv.
- Upotrijebite ublažavanje dok još ne postoji popravljena verzija.

## Povezano

- [Sigurnosne obavijesti](/hr/docs/security-advisories)
- [Repozitoriji](/hr/docs/repositories)
- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
