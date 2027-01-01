---
title: Activitate, sesiuni și setări
description: Verificați sesiunile de conectare și evenimentele contului și gestionați profilul, parola și setările de autentificare cu doi factori.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: ro
sourceHash: "26539a11dfb215b1"
---

# Activitate, sesiuni și setări

Securitatea personală se află pe două pagini din portal: Activitate arată cine ce a făcut și de unde, iar setările contului conțin datele de conectare.

## Activitate și sesiuni

Pagina Activitate de la **/account/activity** listează fiecare sesiune conectată, cu adresa IP și dispozitivul.

- **Revocare** încheie o sesiune.
- **Revocare alte sesiuni** le încheie pe toate, în afară de cea curentă.

Sub sesiuni se află istoricul evenimentelor, cu un filtru după tip, sursa și autorul fiecărui eveniment și **Vedeți detalii** pentru înregistrarea completă.

Istoricul are două vizualizări. Personal arată numai evenimentele membrului respectiv. Organizație le arată proprietarilor și administratorilor evenimentele tuturor membrilor, iar un selector restrânge lista la echipa curentă sau o extinde la toate echipele.

`rdc` adaugă în acest istoric comenzile sale de pe sisteme. Un astfel de eveniment conține numele sistemului și al aplicației, comanda, rezultatul ei și, după un eșec, un text de eroare. Se păstrează trei luni. Pe un [server de conturi găzduit propriu](/ro/docs/on-premise) se păstrează la fel de mult ca celelalte evenimente de acolo.

## Setările contului

Fila Cont din fereastra de setări, de la **/account/settings**, conține datele de conectare. Un rezumat de securitate arată numărul de sesiuni active și ultimul eveniment de securitate, cu un link către Activitate.

- **Profil.** Numele firmei și adresa de e-mail a contului. O schimbare a adresei se verifică prin e-mail.
- **Nume afișat.** O modificare se trimite împreună cu un motiv și intră în vigoare când o aprobă un administrator. O cerere în așteptare sau respinsă afișează nota ei.
- **Parolă.** Schimbați parola actuală sau setați una pentru un cont care se conectează numai cu linkuri de conectare.
- **Autentificare cu doi factori.** Activați o aplicație de autentificare sau dezactivați-o confirmând un cod de verificare.
- **Rapoarte de feedback.** Alegeți dacă rapoartele de eroare din CLI sunt partajate cu administratorii organizației și dacă consola propune trimiterea unui raport de eroare când o problemă Rediacc provoacă un eșec.

## Pagini conexe

- [Securitatea contului și API](/ro/docs/account-security)
- [Gestionarea contului](/ro/docs/account-management)
