---
title: "Vastavuse ülevaade"
description: "Kuidas Rediacci isehostitud arhitektuur vastab peamistele vastavusraamistikele ja kus vastutus jääb kliendile."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: et
sourceHash: "3ac5b816ec5cb564"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

Rediacc töötab kliendi enda masinatel. Hoidla andmed jäävad nendesse masinatesse hargnemiste ja juurutuste ajal ning klient on nende nii vastutav kui volitatud töötleja. Selle puhul, mida [majutatud käsuteenus](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja AI-vestlus loevad, kui klient neid kasutab, on volitatud töötleja Rediacc. Majutatud varukoopiaid hoitakse krüptituna ja võtmed on kliendi käes. Selle jaotise lehed vastendavad Rediacci tehnilisi võimekusi konkreetsetele regulatsioonidele, koos linkidega ametlikule tekstile.

Need lehed kirjeldavad, kuidas arhitektuur nõuet toetab. Ükski neist pole õigusnõu ega sertifikaat. Poliitikad, protseduurid, koolitus ja kolmanda osapoole auditid jäävad kliendi tööks.

## Raamistikud

| Raamistik | Ulatus | Leht |
|-----------|-------|------|
| GDPR | EL-i andmekaitse | [GDPR](/et/docs/legal-gdpr) |
| SOC 2 | Usaldusteenuste kriteeriumid | [SOC 2](/et/docs/legal-soc2) |
| HIPAA | USA terviseandmed | [HIPAA](/et/docs/legal-hipaa) |
| CCPA | California privaatsusõigused | [CCPA](/et/docs/legal-ccpa) |
| ISO 27001 | Infoturbe kontrollid | [ISO 27001](/et/docs/legal-iso27001) |
| PCI DSS | Maksekaardi andmed | [PCI DSS](/et/docs/legal-pci-dss) |
| NIS2 ja DORA | EL-i küberturvalisus ja finantsvastupidavus | [NIS2 ja DORA](/et/docs/legal-nis2-dora) |
| Andmete asukoha seadused | PIPL, LGPD, KVKK, PIPA ja teised | [Andmesuveräänsus](/et/docs/legal-data-sovereignty) |

## Ühised alused

Iga raamistiku leht vastendub tagasi samadele võimekustele.

- **Krüptimine puhkeolekus.** Iga hoidla on puhkeolekus krüptitud oma võtmega. Hoidla mandaate hoitakse kliendi konfiguratsioonis.
- **Eraldatus.** Iga hoidla töötab oma Dockeri deemonis oma võrguga, seega erinevate hoidlate konteinerid omavahel ei suhtle.
- **Kohalikud hargnemised.** `rdc repo fork` teeb sekunditega koopia samas masinas, ilma võrguedastuseta.
- **Krüptitud varukoopia.** `rdc repo push` ja `rdc repo pull` liigutavad krüptitud köiteid SSH kaudu. Vaata [Varunduse sihtkohad](/et/docs/backup-destinations).
- **Auditilogi.** Autentimine, API tokenid, konfiguratsioonisalve toimingud, litsentsimine ja CLI masinatoimingud salvestatakse. Organisatsiooni administraatorid loevad neid portaali tegevuslehelt; eksport antakse taotluse korral toe kaudu.
- **Valikuline konfiguratsioonisalv.** Konfiguratsioonid krüptitakse kliendis enne üleslaadimist ja server hoiab ainult šifritesti. Vaata [Konfiguratsioonisalv](/et/docs/config-storage).
- **Intsidenditõendid.** Tasulised paketid lisavad intsidendikellad. Hoidlapõhised võrguvoo kirjed on kavas ega ole Rediacci majutatud kontodel veel saadaval. Vaata [Intsidentidele reageerimine](/et/docs/incident-response).

## Mis ei ole kaetud

Kontoteenust (portaal, litsentsimine, auditilogi, konfiguratsioonisalv) käitab Rediacc Cloudflare'is, mis on USA ettevõte, ja see töötleb konto andmeid, näiteks liikmete e-poste ja auditisündmusi. Valitud regioon otsustab, kus need andmed asuvad: vaata [Andmeregioonid](/et/docs/data-regions).

## Tingimustega nõustumine

Kasutustingimuste leht aadressil **/account/terms** salvestab, et liige nõustus kehtivate kasutustingimustega. See ilmub, kui jõustub uus versioon. Konto, mis on juba nõustunud, näeb nõustutud versiooni koos juhtelemendiga **Jätka**.

- **Nõustun ja jätkan** salvestab kehtiva versiooniga nõustumise ja naaseb soovitud lehele.
- **Vaata** avab avaldatud kasutustingimused ja privaatsuspoliitika, uuendusteatest ja konto seadete kaardilt Legal. Kaart loetleb ka iga avaldatud versiooni ja liikme nõustumise kuupäeva.

## Seotud

- [Arhitektuur](/et/docs/architecture)
- [Repositooriumid](/et/docs/repositories)
- [Konto turvalisus ja API ülevaade](/et/docs/account-security)
