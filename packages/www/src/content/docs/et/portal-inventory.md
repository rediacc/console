---
title: Portaali inventar
description: Inventari avaleht koos varunduse salvestusruumi, masinakohtade ja tehisintellekti krediidi kasutusribaga ning ühe olekukaardiga iga masina kohta.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: et
sourceHash: "73778dfdcc7a63a1"
sourceCommit: "179579d10a0f5e61d32cf703b58c6ba864638a9a"
---

# Portaali inventar

Inventar on portaali avaleht aadressil **/account/dashboard**. See vastab ühe pilguga kahele küsimusele: kui suur osa paketist on kasutusel ja kas iga masin on korras.

## Kasutusriba

Kaartide kohal olev riba koosneb kolmest paanist selles järjekorras:

- **Varunduse salvestusruum** näitab kasutatud majutatud varundusruumi paketi kvoodi suhtes. Kui masinad teatavad viimase 24 tunni ebaõnnestunud varundustest, lisab paan nende arvu ja selle, mitu masinat vastas.
- **Masinakohad** näitavad kasutusel olevaid kohti tellimuse kogusumma suhtes. Masin hoiab kohta, kui sellele litsentsi väljastatakse või seda uuendatakse, ning 5 tundi pärast seda. Teine rida loendab selle kuu (UTC) erinevaid masinaid kuulimiidi suhtes ja muutub limiidi lähedal merevaigukollaseks.
- **Tehisintellekti krediit** näitab allesjäänud krediiti või teksti `Kasutusel on teie enda pakkuja`, kui organisatsioon kasutab oma mudelipakkujat.

Iga paan täitub siis, kui selle vastus saabub, nii et aeglane vastus ei blokeeri kunagi teisi.

## Masinakaardid

Riba all saab iga avatud konfiguratsiooni masin oma kaardi. Võrgus oleva masina kaart näitab:

- Näitajaid **Andmehoidla**, **Mälu** ja **Konteinerid**.
- Operatsioonisüsteemi, vCPU-de arvu ja tööaega.
- Hoidlaid oleku järgi rühmitatuna: töötavad, ühendatud või peatatud.
- **Varukoopiad**: varundatud ja kontrollitud hoidlate arv, viimase käivituse vanus ning hoiatus, kui töötaval hoidlal pole varukoopiat.
- Kiipe sertifikaatide ja nende lähima aegumise, viimase salvestusruumi kontrolli (scrub) ning kehtivate litsentside kohta.

Masin, mis ei vasta, kuvatakse kaardina „Võrgust väljas“ koos vihjega kontrollida, et masin on sisse lülitatud ja kättesaadav. Kaardi värskendusnupp loeb uuesti ainult selle masina. **Vaata masinat** avab masina enda lehe.

Kaardid vajavad avatud konfiguratsiooni. Kuni see on lukus, näitab leht kaartide asemel lukusteate. Kui pakett veebikonsooli ei sisalda, näitab leht lingi paketile, ja kui avatud konfiguratsioonis pole ühtegi masinat, annab leht sellest teada.

## Taotle juurde

Iga kasutuspaan sisaldab organisatsiooni administraatoritele nuppu **Taotle juurde**. See avab dialoogi, kus küsitakse soovitud kogust ja soovi korral märkust. Esitamisel taotlus registreeritakse ning paan näitab nupu asemel ootel olevat kogust. Iga liigi kohta jääb korraga avatuks ainult üks taotlus.
