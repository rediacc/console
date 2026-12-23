---
title: "GDPR-i vastavus"
description: "Kuidas Rediacci isehostitud arhitektuur vastab GDPR-i nõuetele andmekaitse ja privaatsuse kohta."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: et
sourceHash: "549b31c0d446ca2d"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Isikuandmete kaitse üldmäärus (GDPR) reguleerib, kuidas EL-i isikute isikuandmeid kogutakse, töödeldakse ja salvestatakse. Täistekst: [määrus (EL) 2016/679](https://gdpr-info.eu/).

Rediacc on isehostitud, seega jäävad hoidla andmed kliendi masinatesse ja klient otsustab, mida need sisaldavad. See leht vastendab asjakohased artiklid toote käitumisega. Õiguslik vastutus jääb vastutavale töötlejale.

## Artiklite vastendus

| Artikkel | Nõue | Rediacci võimekus |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), põhimõtted | Minimeerimine, terviklikkus, konfidentsiaalsus | Hargnemised tehakse samas masinas ilma võrguedastuseta. Iga hoidla on puhkeolekus krüptitud oma võtmega. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), kustutamine | Kustuta isikuandmed taotluse korral | `rdc repo delete` eemaldab hoidla ja selle andmed masinast. Varukoopiate kohta vaata allpool jaotist Kustutamine. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), kavandatult | Privaatsus vaikimisi | Krüptimine on alati sees. Hoidlad on üksteisest eraldatud. Konfiguratsioonisalv on kliendis krüptitud. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), volitatud töötleja | Kolmanda osapoole töötlemine | Hargnemised ja kloonid jäävad kliendi masinatesse. Varukoopiad lähevad kliendi valitud sihtkohtadesse; Rediacci majutatud hoidla töötab Cloudflare'is, mis on USA ettevõte, ja saab need krüptitult. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), kirjed | Töötlemistoimingute kirjed | Auditilogi katab autentimise, API tokenid, konfiguratsioonisalve toimingud, litsentsimise ja masinatoimingud, JSON-ekspordiga portaali tegevuslehelt. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), turvalisus | Asjakohased tehnilised meetmed | Krüptimine puhkeolekus, hoidlapõhine eraldatus, ainult SSH-masinaligipääs, ulatatud API tokenid ja valikuline kaheastmeline autentimine. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), rikkumisest teatamine | Teavitamine 72 tunni jooksul | Intsidendikellad loevad 72 tundi teadlikuks saamisest ja etapiviisilised aruanded vastendavad oma väljad art. 33(3) külge. |

## Kustutamine

`rdc repo delete` eemaldab hoidla köite masinast. Kaks asja elavad sellest üle, kui neid ei käsitleta:

- **Pilvevarukoopiad** aeguvad oma ajakava järgi. Lisa `--purge-backups`, et need kohe kustutada.
- **Arhiveeritud konfiguratsioonikirjed.** Kustutatud hargnemise konfiguratsioonikirje jääb taastatavaks, kuni see puhastatakse käsuga `rdc repo admin archive purge <name>`, mis kustutab ka selle kettavõtme.

Koopiad teistes masinates, varukoopiad teistes sihtkohtades ja eksportid jäävad kliendil eemaldada.

## Rikkumisest teatamine

Tasulistel plaanidel salvestab intsidentidele reageerimine valitud hoidlate võrguvoo andmeid, annab uurimise ajajoone ning käivitab 24-tunni, 72-tunni ja ühe kuu kellad, kui intsident deklareeritakse. Voogkirjed näitavad mahtu ja sihtkohta, mitte sisu. See, kas rikkumine kuulub teatamisele ja mida esitatakse, jääb vastutava töötleja hinnangule. Vaata [Intsidendiaruanded](/et/docs/incident-reports).

## Mitte-tootmiskoopiad

Tootmise hargnemine kannab tootmisandmeid. Rediaccfile'i konks `up()` saab pärast hargnemist käivitada puhastusskripte, näiteks eemaldada andmebaasidest isikuandmed ja seanssidest tokenid, nii et arenduskoopiad hoiavad struktuuri ilma identiteetideta. Rediacc ei käivita selliseid skripte automaatselt; need on kliendi enda.

## Vastutav töötleja ja volitatud töötleja

Hoidla andmete puhul on klient nii vastutav kui volitatud töötleja. Rediacc käitab kontoteenust, mis töötleb konto andmeid, näiteks liikmete e-poste, litsentsikirjeid ja auditisündmusi, ning hoiab konfiguratsioone ja majutatud varukoopiaid, mis on krüptitud kliendi käes olevate võtmetega. Teenus töötab Cloudflare'is, mis on USA ettevõte, välja arvatud juhul, kui klient käitab seda oma serveris. Regiooni valik on püsiv: vaata [Andmeregioonid](/et/docs/data-regions).

## Seotud

- [Vastavuse ülevaade](/et/docs/legal-overview)
- [Andmesuveräänsus](/et/docs/legal-data-sovereignty)
- [Konfiguratsioonisalv](/et/docs/config-storage)
