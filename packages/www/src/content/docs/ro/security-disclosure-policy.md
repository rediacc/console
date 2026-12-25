---
title: "Politica de divulgare a vulnerabilităților"
description: "Cum raportați o vulnerabilitate de securitate în Rediacc: domeniul acoperit, protecția pentru raportori, modul de raportare și timpii de răspuns."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: ro
sourceHash: "4ffe6edec047bdfd"
---

Rediacc primește cu interes rapoartele despre vulnerabilități de securitate din produsele și serviciile sale. Această politică arată ce intră în domeniul acoperit, cum se raportează și la ce se poate aștepta cel care raportează. Fișierul de contact în format prelucrabil automat se află la `/.well-known/security.txt` (RFC 9116).

## Domeniu acoperit

Sunt acoperite:

- CLI-ul `rdc` și agentul Rediacc de pe server.
- Serverul de conturi, portalul său web și API-ul său.
- Site-urile Rediacc de sub `rediacc.com` și `rediacc.cloud`.
- Artefactele de lansare: fișiere binare, imagini de container și programe de instalare.

Nu sunt acoperite:

- Constatările care necesită acces fizic la un sistem sau la un dispozitiv pe care raportorul îl controlează deja.
- Blocarea serviciului prin volum, spamul și ingineria socială asupra personalului.
- Rapoartele scanerelor automate fără un impact demonstrat.
- Vulnerabilitățile din software-ul terților pe care Rediacc îl redistribuie nemodificat. Acestea se trimit proiectului de origine, iar o copie este binevenită și la noi.

## Cum raportați

Trimiteți raportul la [security@rediacc.com](mailto:security@rediacc.com), în engleză dacă este posibil, cu:

1. Produsul și versiunea afectate sau adresa URL.
2. Pașii de reproducere sau o demonstrație (proof of concept).
3. Impactul așteptat.
4. Dacă problema este deja publică sau exploatată.
5. O adresă de contact și dacă doriți să fie menționat numele dumneavoastră.

Datele reale ale clienților nu se includ în raport: o dovadă minimă a accesului este suficientă.

## Protecția pentru raportori

Rediacc nu va iniția și nu va sprijini acțiuni în justiție împotriva unui raportor care acționează cu bună-credință, adică un raportor care:

- Testează numai conturi, sisteme și date proprii sau resurse care aparțin Rediacc.
- Se oprește la demonstrarea problemei, fără să citească, să modifice, să copieze sau să șteargă datele altora.
- Nu degradează serviciul pentru alți utilizatori.
- Raportează prompt și păstrează detaliile confidențiale până la data divulgării.

Activitatea desfășurată în aceste limite este considerată autorizată, iar Rediacc va spune acest lucru unui terț care întreabă.

## Timpi de răspuns

| Pas | Țintă |
|---|---|
| Confirmarea primirii | 2 zile lucrătoare |
| Prima evaluare, inclusiv gravitatea | 5 zile lucrătoare |
| Informări despre stare cât timp cazul este deschis | Cel puțin la fiecare 14 zile |
| Remediere sau atenuare, problemă critică | 14 zile de la evaluare |
| Remediere sau atenuare, alte probleme confirmate | 90 de zile de la evaluare |

Un raport care necesită mai mult timp primește o explicație și o dată nouă.

## Divulgare coordonată

Detaliile sunt publicate odată cu remedierea, de regulă în termen de 90 de zile de la prima evaluare. Un raportor care dorește o publicare mai devreme sau mai târziu propune o dată, iar ambele părți convin asupra uneia. O vulnerabilitate deja exploatată în mediul real este tratată ca incident ([Răspunsul la incidente de securitate](/ro/docs/security-incident-response)).

## Recunoaștere

Un raport confirmat este menționat în notele de lansare sau în avizul de securitate sub numele sau pseudonimul ales de raportor. Rediacc nu are un program de recompense plătite (bug bounty).

## Pagini conexe

- [Răspunsul la incidente de securitate](/ro/docs/security-incident-response)
- [Securitatea contului și API](/ro/docs/account-security)
