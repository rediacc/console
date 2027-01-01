---
title: Agentske operacije
description: Nalazi, dežurni nadzor za tim, automatizirani razgovori, oznake tehnološkog stoga i podjela dojmova na web-portalu Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: hr
sourceHash: "65ce84b8bfcd76de"
---

Agentske operacije pretvaraju probleme na strojevima tima u posao koji tim vidi i na koji može reagirati. Svaki problem koji provjere pronađu, primjerice zaustavljeni spremnik ili sigurnosna kopija koja kasni, otvara jedan zajednički razgovor. Sigurnosna obavijest umjesto toga otvara slučaj, a njegov razgovor počinje kad član odabere **Popravi uz AI**. Provjere koje pronalaze probleme determinističke su i ne pozivaju nijedan model. Model se pokreće tek kad netko klikne.

## Nalazi

Svaki je problem nalaz s izvorom (advisory, health, backup, forensics ili feedback), kodom, ozbiljnošću (info, warning, error ili critical) i predmetom. Nalaz je otvoren, u postupku popravka, popravljen, odgođen ili odbačen. Kad se nalaz riješi, njegov se razgovor označi riješenim i ostaje sačuvan.

Svaki kod pripada klasi popravka koja ograničava samostalnost agenta:

- **Auto-safe.** Popravci niskog rizika, kao što su ponovno pokretanje spremnika ili uklanjanje slika koje se ne koriste. Izvode se dok je prisutan član tima i unutar [razdoblja rada bez nadzora](/hr/docs/agentic-operations-unattended).
- **Auto-with-backup.** Izvodi se tek nakon uspješne snimke stanja i nakon što osoba odgovori na karticu s pitanjem.
- **Operator-only.** Razgovor ispisuje točnu naredbu i nikad je ne izvršava.

Popravci iz sigurnosnih obavijesti nikad nisu automatski ([Sigurnosne obavijesti](/hr/docs/security-advisories)).

Poslužitelj čuva samo kodove, ozbiljnosti, stanja i hashirane predmete. Nazivi repozitorija, nazivi spremnika i redci dnevnika ostaju u šifriranom tijelu razgovora i čitljivi su samo uz otključanu konfiguraciju. Neuspjelo sigurnosno kopiranje javlja se samo kodom razloga, a slobodni tekst s pojedinostima šifrira se na stroju.

## Uključivanje dežurnog nadzora za tim

1. Administrator tima otvara postavke tima.
2. Postavite interval provjere: isključeno (zadano), 15 minuta, 30 minuta, 1 sat ili 4 sata.

Provjere se izvode u pregledniku jednog člana tima koji ima otvorenu i otključanu konzolu. Bez takvog člana ništa se ne izvodi. Uz interval od 1 sata spremnik koji se zaustavio u 09:10 otvara razgovor najkasnije u 10:10. Provjere istodobno izvodi samo jedna otključana sesija.

## Automatizirani razgovori

Svaki novi ili promijenjeni otvoreni nalaz otvara ili ažurira jedan razgovor, koji počinje determinističkim tekstom, primjerice nazivom spremnika, izlaznim kodom i zadnjim redcima dnevnika. Automatizirani razgovori dijele se s timom i navedeni su u odjeljku **Automatizirano** u povijesti razgovora, iznad odjeljka Prikvačeno.

Odgovorom član daje pristanak i pokreće model kod pružatelja AI-ja koji je u upotrebi. Kod popravka klase auto-safe **Popravi** cijelom timu označava da je popravak nalaza u tijeku i otvara njegov razgovor. Asistent prije nekih koraka pita člana, a drugi se koraci mogu izvršiti bez pitanja ([Razgovor s asistentom](/hr/docs/ai-console#assistant-chat)).

## Oznake tehnološkog stoga

Oznake tehnološkog stoga imenuju komponente koje repozitorij pokreće, primjerice nginx, postgres ili php. One usmjeravaju sigurnosna upozorenja pravom timu. Pohranjuju se nešifrirano i dolaze s nepromjenjivog popisa komponenti.

1. Odaberite **Predloži oznake** na repozitoriju. Kratak razgovor s agentom čita compose datoteke, slike i pokrenute procese. Za svaku je oznaku potreban dokaz: pokrenuti proces, sloj slike ili instalirani paket. Uz oznaku stoji jedan redak tog dokaza.
2. Odobrite, uredite ili odbacite svaku oznaku. Prije toga ništa se ne sprema.
3. Ili komponente s popisa dodajte i uklonite ručno, bez agenta.

## Podjela dojmova

**Podijeli dojmove** nalazi se u izborniku s plusom u polju za unos. Nakon pada izvršitelja, neuspjelog odgovora ili pogreške na stranici, razgovor također prikazuje karticu koja to nudi, a model se ne poziva dok se kartica ne klikne. Agent postavi nekoliko pitanja, a zatim sastavi izvješće iz kojeg su uklonjene osjetljive pojedinosti. Ništa se ne šalje dok se skica ne odobri.

Redak ispod trake razgovora glasi „Rediacc koristi AI i može pogriješiti.” i vodi na ovu stranicu.

## Povezano

- [Razdoblje rada bez nadzora i ključ stroja](/hr/docs/agentic-operations-unattended)
- [Sigurnosne obavijesti](/hr/docs/security-advisories)
- [AI na web-portalu](/hr/docs/ai-console)
