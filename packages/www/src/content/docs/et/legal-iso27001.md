---
title: "ISO 27001 vastavus"
description: "Kuidas Rediacc vastab ISO 27001 lisa A kontrollidele varade haldamise, krüptograafia, varundamise, logimise ja võrguturvalisuse osas."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: et
sourceHash: "b908cd695dff320c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

ISO/IEC 27001:2022 on infoturbe juhtimissüsteemide (ISMS) rahvusvaheline standard. Viide: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc on üks ISMS-i tehniliste kontrollide komponent. See ei kata kõiki kontrolle ja see ei sertifitseeri organisatsiooni. Tabel vastendab kontrollid, mida see toetab.

## Lisa A vastendus

2022. aasta väljaanne rühmitab lisa A organisatsioonilisteks, inim-, füüsilisteks ja tehnoloogilisteks kontrollideks. Allolevad sildid nimetavad kontrolli teemat.

| Kontrolli teema | Rediacci võimekus |
|---------------|--------------------|
| Varade inventar | Igal hoidlal on unikaalne GUID. `rdc machine status <machine> --repositories` loetleb masina hoidlad. |
| Krüptograafia | Iga hoidla on puhkeolekus krüptitud oma võtmega. Kaugtoimingud töötavad SSH kaudu. Konfiguratsioonisalv on kliendis krüptitud. |
| Ligipääsukontroll | SSH-võtmed, IP-ga seotud ja meeskonnale ulatatud API tokenid, valikuline kaheastmeline autentimine. |
| Varundamine | `rdc repo push` ja `rdc repo pull` krüptitud sihtkohtadesse. `rdc repo admin validate` kontrollib terviklikkust. Vaata [Varunduse sihtkohad](/et/docs/backup-destinations). |
| Logimine ja jälgimine | Auditilogi salvestab autentimise, API tokenid, konfiguratsioonisalve, litsentsimise ja masinatoimingud. `rdc machine status` näitab masina tervist. |
| Võrguturvalisus | Üks Dockeri deemon ja võrk hoidla kohta, seega hoidlad omavahel ei suhtle. |
| Turvaline arendus | Hargnemised annavad testkeskkonnad tootmisega võrdsel tasemel. Hargnemine hoiab endiselt tootmisandmeid, kui neid pole puhastatud. |

## Varade haldamine

Iga hoidla on eraldi vara:

- Sellel on GUID, mis määratakse loomisel.
- `rdc machine status <machine> --repositories` näitab hoidlaid masina kohta.
- Hargnemissuhted salvestavad, kust kloonitud keskkond pärineb.

## Muudatuste haldamine

Hargnemise töövoog sobib muudatusprotsessi:

1. **Hargne.** `rdc repo fork` kopeerib tootmishoidla.
2. **Testi.** Rakenda ja valideeri muudatus hargnemisel.
3. **Edenda.** `rdc repo promote` vahetab hargnemise tootmisse.
4. **Audit.** Auditilogi salvestab iga toimingu ajatempli ja tegutseva identiteediga.

Auditilogi näitab, mida tehti, mitte seda, kas muudatus kiideti heaks. Heakskiit jääb organisatsiooni enda protsessi.

## Jälgimine

- Auditilogi eksport toetab perioodilisi turvaülevaateid.
- `rdc machine status <machine> --system` näitab masina tervist.
- `rdc repo admin validate` kontrollib hoidla terviklikkust pärast ootamatut seiskamist või varukoopiat.

## Seotud

- [Vastavuse ülevaade](/et/docs/legal-overview)
- [Arhitektuur](/et/docs/architecture)
- [Repositooriumid](/et/docs/repositories)
