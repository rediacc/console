---
title: Operațiuni agentice
description: Constatări, supraveghetorul echipei, chaturi automate, etichete de stivă și trimiterea de feedback în portalul web Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: ro
sourceHash: "65ce84b8bfcd76de"
---

Operațiunile agentice transformă problemele de pe sistemele unei echipe în sarcini pe care echipa le vede și le poate rezolva. Fiecare problemă găsită de verificări, de exemplu un container oprit sau un backup întârziat, deschide un singur chat comun. Un aviz de securitate deschide în schimb un caz, iar chatul lui începe când un membru selectează **Remediere cu AI**. Verificările care găsesc probleme sunt deterministe și nu apelează niciun model. Un model rulează numai după clicul unei persoane.

## Constatări

Fiecare problemă este o constatare cu o sursă (aviz, stare, backup, analiză criminalistică sau feedback), un cod, o gravitate (info, warning, error sau critical) și un subiect. O constatare este open, fixing, fixed, snoozed sau dismissed. Când o constatare dispare, chatul ei este marcat ca rezolvat și se păstrează.

Fiecare cod corespunde unei clase de remediere care limitează autonomia agentului:

- **Auto-safe.** Reparații cu risc redus, cum ar fi repornirea unui container sau eliminarea imaginilor nefolosite. Rulează când un membru al echipei este prezent și în timpul unei [ferestre nesupravegheate](/ro/docs/agentic-operations-unattended).
- **Auto-with-backup.** Rulează numai după un instantaneu reușit și după ce o persoană răspunde la cardul cu întrebarea.
- **Operator-only.** Chatul afișează comanda exactă și nu o rulează niciodată.

Remedierile pentru avize nu sunt niciodată automate ([Avize de securitate](/ro/docs/security-advisories)).

Serverul păstrează doar coduri, gravități, stări și subiecte în formă de hash. Numele depozitelor, numele containerelor și liniile de jurnal rămân în corpul criptat al chatului și pot fi citite numai cu configurația deblocată. Despre un backup eșuat, serverul primește doar un cod al motivului, iar detaliile în text liber sunt criptate pe sistem.

## Activarea supraveghetorului echipei

1. Un administrator al echipei deschide setările echipei.
2. Stabiliți intervalul de verificare: dezactivat (implicit), 15 minute, 30 de minute, 1 oră sau 4 ore.

Verificările rulează în browserul unui membru al echipei care are consola deschisă și deblocată, iar fără un astfel de membru nu rulează nimic. Cu un interval de 1 oră, un container care s-a oprit la 09:10 deschide un chat până la 10:10. La un moment dat, verificările rulează într-o singură sesiune deblocată.

## Chaturi automate

Fiecare constatare deschisă nouă sau modificată deschide ori actualizează un chat, care începe cu un text determinist, de exemplu containerul, codul de ieșire și ultimele linii de jurnal. Chaturile automate sunt comune echipei și apar în secțiunea **Automatizate** din istoricul chatului, deasupra secțiunii Fixate.

Un răspuns este clicul de consimțământ care pornește modelul la furnizorul AI folosit în acel moment. Pentru o remediere auto-safe, **Remediere** marchează constatarea ca fiind în curs de remediere pentru toată echipa și îi deschide chatul. Asistentul întreabă membrul înaintea unor pași, iar alți pași pot rula fără întrebare ([Chatul asistentului](/ro/docs/ai-console#assistant-chat)).

## Etichete de stivă

Etichetele de stivă numesc componentele pe care le rulează un depozit, cum ar fi nginx, postgres sau php. Ele trimit alertele de securitate către echipa potrivită. Sunt stocate necriptat și provin dintr-o listă fixă de componente.

1. Selectați **Propunere de etichete** la un depozit. O scurtă conversație cu agentul citește fișierele compose, imaginile și procesele care rulează. Fiecare etichetă trebuie să aibă o dovadă (un proces care rulează, un strat de imagine sau un pachet instalat) și conține o linie din ea.
2. Aprobați, editați sau respingeți fiecare etichetă. Până atunci nu se salvează nimic.
3. Sau, fără agent, adăugați și eliminați manual componente din listă.

## Trimiterea de feedback

**Trimitere feedback** se află în meniul cu semnul plus al casetei de mesaje. După o cădere a executantului, o rundă eșuată sau o eroare de pagină, chatul arată și un card care o propune, iar niciun model nu este apelat până când nu faceți clic pe card. Agentul pune câteva întrebări, apoi redactează un raport din care detaliile sensibile sunt eliminate. Nimic nu se trimite până când ciorna nu este aprobată.

Sub bara de chat apare textul „Rediacc folosește AI și poate greși.”, cu un link către această pagină.

## Pagini conexe

- [Fereastra nesupravegheată și cheia de sistem](/ro/docs/agentic-operations-unattended)
- [Avize de securitate](/ro/docs/security-advisories)
- [AI în portalul web](/ro/docs/ai-console)
