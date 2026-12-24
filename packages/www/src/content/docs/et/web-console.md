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
sourceHash: "e8f995153b58eca2"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Veebikonsool

Veebikonsool on brauseri kasutajaliides `rdc` CLI kohal aadressil `/account/console`. See genereeritakse CLI lepingust, seega on igal käsul vorm, valideerimine, ressursivalijad ja nupp Run ning uued käsud ilmuvad automaatselt.

Konsool on tasuline funktsioon, peidetud tasuta paketil, ja rollipõhine, nii et organisatsiooni administraator kontrollib, kes seda näeb.

## Konfiguratsiooni avamine

Konsool loeb masinaid, hoidlaid ja muid ressursse krüptitud [konfiguratsioonisalvest](/et/docs/config-storage) ning dekrüptib need ainult brauseris.

- **Lukustatud** korral saab sirvida käsukataloogi ja kõiki vorme.
- **Avatud** korral käsud töötavad ja valijad täituvad konfiguratsioonist. Ava PRF-passkey või taastekoodiga.

Üks avamine teenindab kõiki avatud vahelehti ja uuesti laadimine jääb avatuks. Saladused ilmuvad maskeeritult ja üks väärtus korraga paljastatakse 2 minutiks. Konfiguratsioon lukustub nõudmisel, väljalogimisel või pärast liikme valitud jõudeaega (5 minutit kuni 4 tundi, vaikimisi 30), mida organisatsioon piirab. Kui meeskonnal on mitu konfiguratsiooni, avab konsool meeskonna vaikekonfiguratsiooni. Vaata [Konfiguratsioonid meeskonna kohta](/et/docs/config-storage#configs-per-team).

## Käsu käivitamine

1. Leia käsk kataloogist või käsupaletiga (Cmd-K või Ctrl-K).
2. Täida vorm. Valijad loetlevad masinaid, hoidlaid, andmehoidlaid, salvestusi, klastreid, pilveteenuse pakkujaid ja varundusstrateegiaid ning käsitsi trükitud väärtus aktsepteeritakse samuti.
3. Klõpsa **Run**. Käsk ja ainult vajalikud saladused liiguvad krüptituna käsuteenusele ja väljund voogedastatakse tagasi.
4. Kopeeri vormil näidatud samaväärne CLI käsurida terminali või skripti.

Valijad filtreerivad sõltuvalt: masina valimine kitsendab hoidlavalijat selle masinaga ja viiteehitaja koostab `name:tag@machine`. Mõned valijad käivitavad käsu otse, näiteks masinas olevad konteinerid.

Käsud, mis ainult redigeerivad konfiguratsiooni, näiteks masinakirje loomine, ei käivitu kaugelt. Konsool saadab need oma konfiguratsiooniredaktorisse, kus muudatus krüptitakse ja saadetakse nagu iga konfiguratsioonimuudatus. Millised käsud kaugelt töötavad, vaata [Proxy ja käitaja](/et/docs/proxy-and-executor).

## Kinnitused

Ohtlik käsk muudab või kustutab andmeid masinas või hoidlas ja vajab kinnitust.

- **Ohutu režiim (vaikimisi).** Konsool näitab täielikku käsku ja küsib ühte kinnitusvõtme puudutust, mis kehtib selle käsu jaoks üks kord.
- **Dangerously allow.** Kui organisatsioon selle lubab, lülitab liige selle sisse 15 minutiks kuni 8 tunniks. Bänner näitab lõppaega ja see lõpeb varem, kui konfiguratsioon lukustub.
- **Ei ole hõlmatud.** Grand-hoidlad ja terve hoidla kustutamised küsivad ka siis, kui Dangerously allow on sisse lülitatud, ning Dangerously allow ei hõlma käske, mida AI pakub.

Vaikimisi kinnitab ka avamise passkey. Vaata [Avamisvõtmed ja kinnitusvõtmed](/et/docs/config-storage#unlock-keys-and-approval-keys).

## Masina lisamine

Käsuteenus ühendub ainult masinatega, millel on salvestatud hostiidentiteet. Uue masina puhul kinnitab administraator sõrmejälje, mille konsool ühe korra näitab. Muutunud hostivõtmest keeldutakse, kuni administraator uue kinnitab.

## Navigeerimine

- **Ressursilehed** loetlevad masinaid, hoidlaid ja töid, käsud on lisatud toimingutena.
- **Käivituste ajalugu** säilitab varasemad käivitused seansi kohta, et väljundit üle vaadata ja samade parameetritega uuesti käivitada.

## Seotud

- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Proxy ja käitaja](/et/docs/proxy-and-executor)
- [Turvamudel](/et/docs/security-model)
