---
title: Razdoblje rada bez nadzora i ključ stroja
description: "Neka agent radi preko noći dok nikoga nema: razdoblje od 8, 12 ili 24 sata ili ključ stroja, te rizici svake mogućnosti."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: hr
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Prema zadanim postavkama na strojevima tima ništa se ne događa dok nitko nije prisutan. Administrator tima može dopustiti da agent nastavi raditi bez nadzora tijekom određenog razdoblja, a vlasnik organizacije umjesto toga može izričito uključiti ključ stroja, koji radi najviše 30 dana. Oboje vrijedi samo za popravke koji se sigurno primjenjuju automatski ([Agentske operacije](/hr/docs/agentic-operations#findings)).

## Otvaranje razdoblja

1. Pri otključavanju administrator tima označi **Neka agent radi dok ovdje nema nikoga**.
2. Odaberite 8, 12 ili 24 sata.
3. Pročitajte upozorenje ispod i označite njegov potvrdni okvir. U početku nije označen, a razdoblje se otvara tek kad ga označite. Prihvaćanje se bilježi s verzijom teksta, vremenom, korisnikom i organizacijom. Nova verzija teksta ponovno traži potvrdu prije sljedeće upotrebe.

Tijekom razdoblja:

- Izvršitelj u svojoj radnoj memoriji otvara odobrene strojeve i repozitorije te SSH ključ i postavke konfiguracije ([pojedinosti](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Odobrenje stoji zapečaćeno na poslužitelju korisničkih računa dok ne istekne.
- Provjere pokreće u intervalu tima i primjenjuje samo popravke koji se sigurno primjenjuju automatski.
- Svaki drugi popravak i svaki izbor koji bi mogao dovesti do gubitka podataka čeka kao kartica s pitanjem u automatskom razgovoru, a administratori tima dobivaju obavijest i upozorenje.
- Izvršitelj se javlja svake 2 minute. Razdoblje koje se ne javi 10 minuta označava se kao zaustavljeno, otvara se nalaz o zaustavljenom agentu, a upozorenje dobivaju administrator koji ga je otvorio i administratori tima.

## Kraj razdoblja

Izvršitelj ne počinje nove zadatke i traži od administratora koji je otvorio razdoblje da odabere jedan od dva odgovora. **Nastavi dok trenutačni zadatak ne završi (najviše 2 sata)** pušta zadatak u tijeku da se nastavi dok ne bude gotov, najkasnije do isteka odobrenja, a zatim uklanja spremnik. **Ukloni spremnik sada** uklanja ga odmah. Kada posao završi, izvršitelj odbacuje otvorene dijelove konfiguracije. Povijest razgovora agenta ostaje sačuvana.

## Rizici

Dok nitko ne gleda, agent može zaustaviti uslugu, izbrisati podatke koje popravak dotiče ili primijeniti pogrešnu promjenu. Rediacc koristi AI, a AI može pogriješiti. Uvjeti korištenja tvrtke Rediacc primjenjuju se na sve što agent učini tijekom razdoblja.

Koraci koji dovode do gubitka podataka nikada nisu pokriveni razdobljem rada bez nadzora, dopuštenjem za naredbu ni ovlaštenjem. Svaki od njih postavlja vlastito pitanje kada se izvodi. Ovaj način rada ostaje isključen na svakoj instalaciji dok Rediacc važeći tekst privole ne označi kao pregledan, a do tada je opcija onemogućena i uz nju stoji taj razlog.

## Ključ stroja

Vlasnik organizacije može izričito uključiti ključ koji drži stroj, za provjere bez nadzora, bez razdoblja. On otvara odobrene strojeve i repozitorije, SSH ključ i postavke konfiguracije i ne drži ključ organizacije. Ima isto ograničenje na popravke koji se sigurno primjenjuju automatski i isti uvjet pregleda.

Tekst o opasnosti je stroži: dok se ne opozove ili ne istekne (najkasnije nakon 30 dana), ključ na stroju može otvarati odobrene strojeve i repozitorije s njihovim tajnama. Prihvaćanje se bilježi zasebno, a ključ je naveden uz gumb **Opozovi**. Ukraden ključ je povreda sigurnosti i vlasnik o tome dobiva obavijest o povredi. Uključite ga samo na stroju kojem se fizički i administrativno vjeruje.

## Povezano

- [Agentske operacije](/hr/docs/agentic-operations)
- [Sigurnosne obavijesti](/hr/docs/security-advisories)
- [Sigurnosni model](/hr/docs/security-model)
