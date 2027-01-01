---
title: "Răspunsul la incidente de securitate"
description: "Cum gestionează Rediacc propriile incidente de securitate: notificările etapizate către clienți, câmpurile din art. 33 alin. (3) din GDPR, raportarea conform CRA și ce primesc clienții."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: ro
sourceHash: "5872c4e2491707fc"
---

Această pagină descrie ce se întâmplă când Rediacc însuși are un incident de securitate, cum ar fi compromiterea propriilor sisteme sau o vulnerabilitate exploatată activ în produsele sale. Incidentele din depozitele unui client se investighează și se raportează de către client, iar Rediacc pune la dispoziție instrumentele pentru dovezi ([Răspunsul la incidente](/ro/docs/incident-response)). Rapoartele de vulnerabilități din exterior urmează [politica de divulgare](/ro/docs/security-disclosure-policy).

## Etape

Fiecare incident are un termen care începe să curgă din momentul în care Rediacc află de el. Informațiile sunt comunicate în etape, deoarece imaginea completă este rareori cunoscută din prima zi, iar art. 33 alin. (4) din GDPR permite informarea în etape.

| Etapă | Termen | Conținut |
|---|---|---|
| Avertizare timpurie | În termen de 24 de ore | Ce se știe până acum și dacă se suspectează acte rău intenționate |
| Notificare | În termen de 72 de ore | Natura incidentului, o evaluare inițială și măsurile luate |
| Raport final | În termen de o lună de la notificare; pentru o vulnerabilitate exploatată activ, în 14 zile de când este disponibilă o măsură corectivă sau de atenuare | O descriere detaliată, cauza principală și măsurile aplicate și în curs |

## Câmpurile din art. 33 alin. (3)

Fiecare etapă conține cele patru elemente din art. 33 alin. (3) din GDPR:

1. Natura încălcării, cu categoriile și numărul aproximativ de persoane vizate și de înregistrări.
2. Numele și datele de contact ale punctului de contact.
3. Consecințele probabile.
4. Măsurile luate sau propuse, inclusiv măsuri de atenuare a efectelor negative.

O valoare încă necunoscută este marcată ca atare, cu data până la care va fi cunoscută.

## Ce primesc clienții

Când un incident afectează o organizație:

- Fiecare etapă ajunge ca notificare în portal și ca e-mail către proprietari, administratori și persoana de contact pentru securitate. Preferințele de notificare nu se aplică, deoarece acestea sunt comunicări de securitate.
- Un banner din portal trimite la pagina incidentului, care arată fiecare etapă publicată.
- Fiecare etapă oferă un pachet STIX 2.1 cu indicatorii de compromitere pentru instrumentele de securitate.

O organizație care nu este afectată nu primește nimic. Proprietarii și administratorii stabilesc în portal persoana de contact pentru securitate.

## Raportarea către autorități

- **GDPR.** Când Rediacc este persoana împuternicită de operator, notificarea etapizată informează operatorul fără întârzieri nejustificate (art. 33 alin. (2)), iar operatorul decide dacă își notifică autoritatea. Când Rediacc este operator, notifică autoritatea de supraveghere competentă în termen de 72 de ore, dacă este posibil (art. 33 alin. (1)).
- **Cyber Resilience Act.** De la 11 septembrie 2026, art. 14 din Regulamentul (UE) 2024/2847 obligă un producător să raporteze o vulnerabilitate exploatată activ sau un incident grav către CSIRT-ul desemnat și ENISA prin platforma unică de raportare, în aceleași etape de 24 de ore, 72 de ore și finală. O singură evidență a incidentului alimentează atât notificarea către clienți, cât și raportarea.

## Raportarea unui incident suspectat

Oricine suspectează un incident care afectează Rediacc, inclusiv un client care observă un comportament neașteptat într-o componentă Rediacc, poate scrie la [security@rediacc.com](mailto:security@rediacc.com).

## Pagini conexe

- [Politica de divulgare a vulnerabilităților](/ro/docs/security-disclosure-policy)
- [Răspunsul la incidente](/ro/docs/incident-response)
- [Rapoarte de incident](/ro/docs/incident-reports)
