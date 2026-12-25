---
title: Veebikonsool
description: Käivita kogu rdc CLI brauserist vormide, ressursivalijate, kinnituste ja käivituste ajalooga
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: et
sourceHash: "ce58fbd1a08359b1"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Veebikonsool

Veebikonsool on brauseri kasutajaliides `rdc` CLI kohal aadressil `/account/console`. See genereeritakse CLI lepingust, seega on igal käsul valideerimise ja ressursivalijatega vorm ning uued käsud ilmuvad automaatselt. Igal käsul, mida saab [käivitada proksi kaudu](/et/docs/proxy-and-executor#what-can-run-through-a-proxy), on ka nupp Run.

Konsool on tasuline funktsioon, peidetud tasuta paketil, ja rollipõhine, nii et organisatsiooni administraator kontrollib, kes seda näeb.

## Konfiguratsiooni avamine

Konsool loeb masinaid, hoidlaid ja muid ressursse krüptitud [konfiguratsioonisalvest](/et/docs/config-storage) ning dekrüptib need brauseris.

- **Lukustatud** korral saab sirvida käsukataloogi ja kõiki vorme.
- **Avatud** korral käsud töötavad ja valijad täituvad konfiguratsioonist. Ava avamisvõtme või taastekoodiga.

Üks avamine teenindab kõiki avatud vahelehti ja uuesti laadimine jääb avatuks. Saladused ilmuvad maskeeritult ja üks väärtus korraga paljastatakse 2 minutiks. Konfiguratsioon lukustub nõudmisel, väljalogimisel või pärast liikme valitud jõudeaega (5 minutit kuni 4 tundi, vaikimisi 30 minutit), mida organisatsioon piirab. Kui meeskonnal on mitu konfiguratsiooni, avab konsool meeskonna vaikekonfiguratsiooni. Vaata [Konfiguratsioonid meeskonna kohta](/et/docs/config-storage#configs-per-team).

## Käsu käivitamine

1. Leia käsk kataloogist või käsupaletiga (Cmd-K või Ctrl-K).
2. Täida vorm. Valijad loetlevad masinaid, hoidlaid, andmehoidlaid, salvestusi, klastreid, pilveteenuse pakkujaid ja varundusstrateegiaid ning käsitsi trükitud väärtus aktsepteeritakse samuti.
3. Klõpsa **Käivita**. Käsk ja nende konfiguratsiooni osade võtmed, mille teenus selle jaoks avab, liiguvad krüptituna käsuteenusele ja väljund voogedastatakse tagasi. Vaata, [mida majutatud käsuteenus avab ja kui kauaks](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Kopeeri vormil näidatud samaväärne CLI käsurida terminali või skripti.

Valijad filtreerivad sõltuvalt: masina valimine kitsendab hoidlavalijat selle masinaga ja viiteehitaja koostab `name:tag@machine`. Mõned valijad käivitavad käsu otse, näiteks masinas olevad konteinerid.

Paljud käsud, mis muudavad konfiguratsiooni, näiteks `config set` või `machine add`, töötavad samuti käsuteenusel. Teenus tagastab muudatuse ning brauser kontrollib ja salvestab selle. Käsud, mis seal töötada ei saa, näiteks `config edit`, lähevad konsooli konfiguratsiooniredaktorisse, kus muudatus krüptitakse ja saadetakse. Millised käsud kaugelt töötavad, vaata [Proxy ja käitaja](/et/docs/proxy-and-executor).

## Kinnitused

Ohtlik käsk muudab või kustutab andmeid masinas või hoidlas ja vajab kinnitust.

- **Ohutu režiim (vaikimisi).** Konsool näitab täielikku käsku ja küsib ühte kinnitusvõtme puudutust, mis kehtib selle käsu jaoks üks kord.
- **Ohtlik lubamine.** Kui organisatsioon selle lubab, lülitab liige selle sisse 15 minutiks kuni 8 tunniks. Bänner näitab lõppaega ja see lõpeb varem, kui konfiguratsioon lukustub.
- **Ei ole hõlmatud.** Grand-hoidlad ja terve hoidla kustutamised küsivad ka siis, kui Ohtlik lubamine on sisse lülitatud, ning Ohtlik lubamine ei hõlma käske, mida AI pakub. Tehisintellekt küsib sinult enne mõnda sammu, teised sammud võivad käivituda ilma küsimata.

Vaikimisi kinnitab ka avamise pääsuvõti. Vaata [Avamisvõtmed ja kinnitusvõtmed](/et/docs/config-storage#unlock-keys-and-approval-keys).

## Masina lisamine

Käsuteenus ühendub ainult masinatega, millel on salvestatud hostiidentiteet. Uue masina puhul näitab konsool sõrmejälge ja administraator kinnitab selle ühe korra. Muutunud hostivõtmest keeldutakse, kuni administraator uue kinnitab.

## Navigeerimine

- **Ressursilehed** loetlevad masinaid, hoidlaid ja töid, käsud on lisatud toimingutena.
- **Käivituste ajalugu** säilitab varasemad käivitused seansi kohta, et väljundit üle vaadata ja samade parameetritega uuesti käivitada.

## Seotud

- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Proxy ja käitaja](/et/docs/proxy-and-executor)
- [Turvamudel](/et/docs/security-model)
