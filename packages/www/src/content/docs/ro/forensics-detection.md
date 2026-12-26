---
title: "Analiza criminalistică: detectare"
description: "Cum semnalează analiza criminalistică traficul anormal, cum trece un depozit la captură completă și cum îi alertează pe proprietari și administratori."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: ro
sourceHash: "1863590d94209bbb"
---

# Analiza criminalistică: detectare

Captura singură arată ce s-a întâmplat abia când cineva se uită. Detectarea examinează înregistrările pe măsură ce sosesc, astfel că un depozit care începe să trimită date în exterior este semnalat în timp ce se întâmplă. Fiecare depozit este comparat cu propriul istoric, niciodată cu un prag fix pentru toate. În conturile găzduite de Rediacc, detectarea este planificată și încă indisponibilă.

## Declanșatorul la creșteri bruște

La fiecare nivel de captură, un declanșator urmărește octeții trimiși în exterior pe minut. Când un minut depășește de zece ori media mobilă proprie a depozitului și depășește 50 MiB, depozitul trece la captură `full` timp de 24 de ore. Declanșatorul are nevoie mai întâi de 24 de ore de observare. Un minut care declanșează nu intră în medie, deci o exfiltrare nu poate ridica nivelul de referință după care ar trebui depistată următoarea.

Declanșatorul rulează pe sistem, așa că reacționează imediat, chiar și offline.

## Detectoare pe server

Serverul de conturi rulează propriile detectoare asupra înregistrărilor primite, astfel că detectarea rezistă unui sistem compromis. Niciun model de limbaj nu citește înregistrări individuale.

| Detector | Ce caută |
|---|---|
| Repere pe ora din săptămână | Octeți, conexiuni, destinații, nume DNS și procese în afara ritmului obișnuit al depozitului pentru ora respectivă |
| Noutatea fluxului | Un flux diferit de fluxurile văzute anterior |
| Valori aberante pe loturi | Un lot de fluxuri evaluat ca valoare aberantă, cu caracteristicile care au determinat scorul |
| Prima apariție | Un proces care deschide un fișier sensibil pe care nu l-a mai deschis |

Fiecare constatare enumeră motivele care au produs-o, iar explicația ei este construită din aceste motive.

## Alerte

O constatare devine o notificare în portal și un e-mail către proprietari, administratori și persoana de contact pentru securitate. O constatare pe un sistem offline trece depozitul de pe acel sistem la `full` și este livrată când conexiunea revine, cu ora inițială a detectării.

## Actualizările detectoarelor

Parametrii detectoarelor se livrează ca pachete semnate, iar un pachet nesemnat sau mai vechi este refuzat. Instalările izolate de rețea (air-gapped) primesc același pachet semnat cu `rdc server bundle`, cu excepția cazului în care se transmite `--no-models`.

## Pașii următori

1. Deschideți o investigație pe depozit pentru a vedea în cronologie fluxurile semnalate.
2. Declarați un incident pentru a îngheța dovezile ([Răspunsul la incidente](/ro/docs/incident-response)).

## Pagini conexe

- [Analiza criminalistică](/ro/docs/forensics)
- [Răspunsul la incidente](/ro/docs/incident-response)
