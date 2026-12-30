---
title: Portaali inventar
description: "Näe ühe pilguga, kas iga server on korras: üks olekukaart masina kohta ning kui palju on kasutusel varunduse salvestusruumi, masinaid ja AI-krediiti."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: et
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Portaali inventar

Inventar on portaali avaleht aadressil **/account/dashboard**. See vastab ühe pilguga kahele küsimusele: kui suur osa paketist on kasutusel ja kas iga masin on korras.

## Kasutusriba

Kaartide kohal olev riba koosneb kolmest paanist selles järjekorras:

- **Varunduse salvestusruum** näitab kasutatud majutatud varundusruumi paketi kvoodi suhtes. Kui masinad teatavad viimase 24 tunni ebaõnnestunud varundustest, lisab paan nende arvu ja selle, mitu masinat vastas.
- **Masinad** näitab arvestatavaid masinaid paketiga kaetud arvu suhtes ja seda, mitu on uued. Uut masinat arvestatakse 7 päeva pärast.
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

## Masina või hoidla leht

Mõlemad lehed algavad sellest, mis seisus asjad on. Numbrid tulevad masinast endast mõni sekund pärast lehe avamist.

Allpool on tegevused, mida tehakse sageli, näiteks koopia, testitud varukoopia või pilk logisse. See masin või hoidla on juba ette täidetud. Seejärel on masina lehel selle hoidlad ja hoidla lehel selle viimased käivitused. Kõigi käskude loend avaneb ühelt realt veidi allpool.

**Rakenduseta nimed** loetleb hoidlad, mis on seadetes masina juures kirjas, kuid mida masinas pole. **Eemalda nimi** vaatab masina veel kord üle ja küsib enne millegi muutmist kinnitust.

## Taotle juurde

Iga kasutuspaan sisaldab organisatsiooni administraatoritele nuppu **Taotle juurde**. See avab dialoogi, kus küsitakse soovitud kogust ja soovi korral märkust. Esitamisel taotlus registreeritakse ning paan näitab nupu asemel ootel olevat kogust. Iga liigi kohta jääb korraga avatuks ainult üks taotlus.
