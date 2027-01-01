---
title: "GDPR-i vastavus"
description: "Kuidas Rediacci isehostitud arhitektuur vastab GDPR-i nõuetele andmekaitse ja privaatsuse kohta."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: et
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Isikuandmete kaitse üldmäärus (GDPR) reguleerib, kuidas EL-i isikute isikuandmeid kogutakse, töödeldakse ja salvestatakse. Täistekst: [määrus (EL) 2016/679](https://gdpr-info.eu/).

Rediacc on isehostitud, seega jäävad hoidla andmed kliendi masinatesse ja klient otsustab, mida need sisaldavad. See leht vastendab asjakohased artiklid toote käitumisega. Õiguslik vastutus jääb vastutavale töötlejale.

## Artiklite vastendus

| Artikkel | Nõue | Rediacci võimekus |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), põhimõtted | Minimeerimine, terviklikkus, konfidentsiaalsus | Hargnemised tehakse samas masinas ilma võrguedastuseta. Iga hoidla on puhkeolekus krüptitud oma võtmega. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), kustutamine | Kustuta isikuandmed taotluse korral | `rdc repo delete` peatab rakenduse ja selle masin eemaldab ketta kõige varem 7 päeva pärast või kohe, kui inimene lisab `--now`. Vaata allpool jaotist Kustutamine. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), kavandatult | Privaatsus vaikimisi | Krüptimine on alati sees. Hoidlad on üksteisest eraldatud. Konfiguratsioonisalv on kliendis krüptitud. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), volitatud töötleja | Kolmanda osapoole töötlemine | Hargnemised ja kloonid jäävad kliendi masinatesse. Varukoopiad lähevad kliendi valitud sihtkohtadesse; Rediacci majutatud hoidla töötab Cloudflare'is, mis on USA ettevõte, ja saab need krüptitult. Selle puhul, mida majutatud käsuteenus ja AI-vestlus loevad, on volitatud töötleja Rediacc. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), kirjed | Töötlemistoimingute kirjed | Auditilogi katab autentimise, API tokenid, konfiguratsioonisalve toimingud, litsentsimise ja masinatoimingud, JSON-ekspordiga portaali tegevuslehelt. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), turvalisus | Asjakohased tehnilised meetmed | Krüptimine puhkeolekus, hoidlapõhine eraldatus, ainult SSH-masinaligipääs, ulatatud API tokenid ja valikuline kaheastmeline autentimine. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), rikkumisest teatamine | Teavitamine 72 tunni jooksul | Intsidendikellad loevad 72 tundi teadlikuks saamisest ja etapiviisilised aruanded vastendavad oma väljad art. 33(3) külge. |

## Kustutamine

Taotlus puudutab tavaliselt ühte inimest. Kustuta selle inimese kirjed rakenduses endas. Varem tehtud koopiad sisaldavad neid endiselt: hargnemised, varukoopiad ja allpool loetletud kettad.

`rdc repo delete` peatab rakenduse ja selle masin hoiab krüptitud köidet vähemalt 7 päeva, et vea saaks tagasi võtta. Rakenduse hävitamiseks ilma ooteajata käivitab inimene terminalis `rdc repo delete <repo>@<machine> --now`. Sama käsk lõpetab juba kustutatud rakenduse ooteaja. Hargnemise köide eemaldatakse kohe.

Need elavad köitest üle, kui neid ei käsitleta:

- **Pilvevarukoopiad** aeguvad mõni aeg pärast kustutamist, kui selle kinnitas inimene. Pärast kustutamist ilma selle kinnituseta, näiteks kui kustutab skript või tehisaru, jäävad need alles, kuni inimene need käsuga `rdc backup purge` kustutab. Inimene lisab `--now --purge-backups`, et need varem kustutataks: kustutamine algab, kui kontole määratud [kustutamise viivitus](/et/docs/backup-restore-retention#delayed-destruction) lõpeb, vaikimisi 7 päeva pärast. Viivituse 0 korral algab see kohe.
- **Konfiguratsioonikirjed.** Kustutatud rakenduse või hargnemise konfiguratsioonikirje jääb alles koos kettavõtmega, mis avab selle varukoopiad, kuni see puhastatakse, näiteks käsuga `rdc repo admin archive purge <name>`. Pärast lippu `--now` näitab käsk, kuidas hävitada ka võti.
- **Vanad kettad pärast liigutamist.** `rdc repo migrate` jätab vana ketta vanasse masinasse vähemalt 7 päevaks ja lipuga `--keep-source` seni, kuni inimene selle kustutab. `rdc repo deleted list` näitab iga alles hoitavat ketast koos selle eemaldamise varaseima ajaga.
- **Kõrvale tõstetud koopiad.** Koopia, mille push või pull [kõrvale tõstis](/et/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer), jääb alles, kuni inimene selle kustutab.

Koopiad teistes masinates, varukoopiad teistes sihtkohtades ja eksportid jäävad kliendil eemaldada.

## Rikkumisest teatamine

Tasulistel pakettidel käivitab intsidentidele reageerimine 24-tunni ja 72-tunni kellad, kui intsident deklareeritakse. Lõpparuande kuud arvestatakse teavitusest. Valitud hoidlate võrguvoo kirjed on kavas ega ole Rediacci majutatud kontodel veel saadaval. Need näitavad mahtu ja sihtkohta, mitte sisu. See, kas rikkumine kuulub teatamisele ja mida esitatakse, jääb vastutava töötleja hinnangule. Vaata [Intsidendiaruanded](/et/docs/incident-reports).

## Mitte-tootmiskoopiad

Tootmise hargnemine kannab tootmisandmeid. Rediaccfile'i konks `up()` saab pärast hargnemist käivitada puhastusskripte, näiteks eemaldada andmebaasidest isikuandmed ja seanssidest tokenid, nii et arenduskoopiad hoiavad struktuuri ilma identiteetideta. Rediacc ei käivita selliseid skripte automaatselt; need on kliendi enda.

## Vastutav töötleja ja volitatud töötleja

Hoidla andmete puhul on klient nii vastutav kui volitatud töötleja. Selle puhul, mida [majutatud käsuteenus](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja AI-vestlus hoidlatest loevad, on volitatud töötleja Rediacc. Kui organisatsioon on nõustunud Rediacc AI kohta käiva tekstiga, vastab vestlusele Rediacci alltöötlejana Anthropic Ireland, Limited ja Cloudflare, Inc. edastab selle. Rediacc käitab kontoteenust, mis töötleb konto andmeid, näiteks liikmete e-poste, litsentsikirjeid ja auditisündmusi, ning hoiab konfiguratsioone ja majutatud varukoopiaid, mis on krüptitud kliendi käes olevate võtmetega. Teenus töötab Cloudflare'is, mis on USA ettevõte, välja arvatud juhul, kui klient käitab seda oma serveris. Regiooni valik on püsiv: vaata [Andmeregioonid](/et/docs/data-regions).

## Seotud

- [Vastavuse ülevaade](/et/docs/legal-overview)
- [Andmesuveräänsus](/et/docs/legal-data-sovereignty)
- [Konfiguratsioonisalv](/et/docs/config-storage)
