---
title: "Conformitatea cu PCI DSS"
description: "Cum corespund criptarea, izolarea pe depozit și jurnalul de audit din Rediacc cerințelor PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: ro
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 se aplică oricărei organizații care stochează, prelucrează sau transmite date ale deținătorilor de carduri. Referință: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc este un instrument de infrastructură, nu un serviciu certificat PCI. Izolarea depozitelor și criptarea pot restrânge sistemele care păstrează date ale deținătorilor de carduri. Delimitarea domeniului, dovezile și evaluarea rămân în sarcina organizației, împreună cu evaluatorul ei.

## Corespondența cu cerințele

| Cerință | Ce oferă Rediacc |
|-------------|--------------------|
| Req 1, controale de securitate a rețelei | Fiecare depozit rulează în propriul daemon Docker și în propria rețea, iar containerele din depozite diferite nu comunică între ele. |
| Req 2, configurații securizate | Hook-urile de ciclu de viață din Rediaccfile fac configurația reproductibilă. Datele de autentificare pentru criptare sunt aleatorii. |
| Req 3, protejarea datelor de cont stocate | Fiecare depozit este criptat în repaus cu propria cheie. |
| Req 4, protejarea datelor în tranzit | Operațiunile la distanță rulează prin SSH, iar backupurile transferă volume criptate. |
| Req 6, dezvoltare securizată | Un fork oferă un mediu de testare fără conexiune la producție. Forkul conține totuși date de producție, așa că anonimizați-le sau tratați-l ca făcând parte din domeniul de aplicare. |
| Req 7, restricționarea accesului | Accesul la un depozit nu dă acces la altul. Autentificare cu cheie SSH. |
| Req 8, identificare și autentificare | Chei SSH, tokenuri API cu domeniu de acces limitat și legate de IP, autentificare cu doi factori opțională. |
| Req 9, acces fizic | Clientul controlează sistemele. Volumele criptate nu pot fi citite fără datele de autentificare. |
| Req 10, jurnalizare și monitorizare | Jurnalul de audit înregistrează autentificarea, tokenurile API, spațiul de configurații, licențierea și operațiunile pe sisteme, poate fi filtrat după utilizator, echipă, tip și dată și poate fi exportat în JSON. |
| Req 12.8, furnizori terți | Rediacc nu prelucrează datele din depozite, cu excepția backupurilor găzduite, pe care le stochează criptat, și a ceea ce citesc [serviciul de comenzi găzduit](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) și chatul AI atunci când organizația le folosește. |

## Segmentarea rețelei

Izolarea este activă implicit pentru fiecare depozit, nu este un set de reguli de firewall pe care trebuie să îl întrețineți. Un depozit care procesează plăți are propriul daemon Docker și propria rețea, separate de celelalte aplicații de pe același sistem.

Evaluatorul decide dacă această segmentare îndeplinește Req 1 pentru un anumit mediu cu date ale deținătorilor de carduri. Controalele la nivelul gazdei, firewallul propriu al sistemului și accesul la sistem sunt în afara granițelor depozitului.

## Domeniul de aplicare

Găzduirea proprie poate reduce domeniul de aplicare astfel:

- Niciun furnizor de cloud nu se află în fluxul datelor deținătorilor de carduri prin Rediacc.
- Datele de autentificare pentru criptare sunt păstrate în configurația clientului.
- Clientul gestionează securitatea fizică.

Serviciul de conturi Rediacc gestionează date de cont și de licențiere, nu conținutul depozitelor. Nu puneți date ale deținătorilor de carduri în intrările din spațiul de configurații, în numele depozitelor sau în etichete.

## Pagini conexe

- [Prezentare generală a conformității](/ro/docs/legal-overview)
- [Arhitectură](/ro/docs/architecture)
- [Securitatea contului](/ro/docs/account-security)
