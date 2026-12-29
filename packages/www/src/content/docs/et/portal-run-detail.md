---
title: Portaali käivituse üksikasjad
description: Ühe käivituse leht, kus on olek, autor, kestus, sammud ja väljund ning nupud Käivita uuesti ja Käivita kohe.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: et
sourceHash: "774576272a299b44"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Portaali käivituse üksikasjad

Igal salvestatud käivitusel on leht aadressil **/account/console/runs/:runId**, kuhu jõuab [Käivituste](/et/docs/portal-runs) rea lingist **Töö üksikasjad**. Pealkiri on kujul „käsk masinal“ ja selle all on väikeses kirjas käivituse ID.

## Lukustatud konfiguratsioon

Käivituse väljund on krüpteeritud organisatsiooni konfiguratsioonivõtmega. Kuni konfiguratsioon on lukus, näitab leht ainult lukku ja teksti **Selle käivituse nägemiseks avage lukk** koos lukustuse avamise küsimusega. Käivituse kohta ei loeta ega joonistata midagi enne, kui konfiguratsioon on avatud, sest isegi käsk ja olek paljastaksid, mis käivitati.

## Faktid

Pärast avamist loetleb leht:

- **Olek**, tekstina ja märgina.
- **Käivitaja**, sisseloginud kasutaja või meeskonnakaaslane.
- **Algas**, brauseri kohalikus ajas.
- **Kestus**, või **Käimas**, kuni käivitus alles kestab.
- **Veakood**, ebaõnnestunud käivituse puhul.

Faktide all on käivituse kaart. Vestlus ja käsu leht näitavad käivitust sama kaardiga.

## Tulemus ja väljund

Kaardil on kaks vahekaarti:

- **Käivitus** näitab samme koos iga sellise sammu ajaga, mis aja teatas, ning tulemust. Ebaõnnestunud käivitus ütleb, miks see juhtus ja mis sellest maha jäi.
- **Väljund** näitab teksti nii, nagu see trükiti, kuni viimased 8 KB. **Kopeeri** viib selle lõikelauale ja kannab nime **Kopeeri (osaline)**, kui väljund oli pikem.

Abilise käivitatud käsu salvestatud väljund avaneb ühe vajutusega nupule **Näita väljundit**, sest selles võib olla väärtusi, mis olid abilise eest varjatud. Käivitus, mis ei trükkinud midagi, ütleb **Väljundit ei salvestatud.** Väljundi kohta, mida praegune võti ei ava, on kirjas **Väljundit ei õnnestunud avada.**

## Töö, mis jätkub

Lahti ühendatud käivitus, mis alles käib, jälgib oma tööd masinal ja sammud ilmuvad kaardile nende saabudes. Lõppenud käivitus ei küsi kunagi täitjalt, nii et masin, mis tööd enam ei tunne, ei saa salvestatud vastusest viga teha.

## Käivita uuesti ja Käivita kohe

**Käivita uuesti** kirjutab salvestatud käsurea assistendi tekstikasti ega käivita midagi, nii et Enteri vajutamisel kehtivad kõik tavalised kontrollid. Valikud, mille salajaste väärtuste varjamine eemaldas, jäävad tühjaks ja on nimetatud pealkirja **Sisestage uuesti** all, valikud, mida see versioon enam ei tunne, jäetakse välja ja nimetatakse samuti. Nupp ootab, kuni käivitus on vastanud, ning on põhjusega keelatud, kui käsku enam ei ole.

**Käivita kohe** ilmub ainult käivituse autorile ja ainult käsu puhul, mis ei ole hävitav ja milles polnud varjatud argumenti. Üks klõps saadab salvestatud argumendid ja avab uue käivituse lehe. Abilise algatatud käivituse juures pakutakse selle asemel nuppu **Ava vestlus**.

## Kättesaamatud käivitused

Käivitus, mis kustutati 30 päeva pärast, mida pole kunagi olnud või mis kuulub meeskonnale, keda vaataja näha ei tohi, saab ühe neutraalse lehe: **See käivitus pole saadaval. Käivitusi säilitatakse 30 päeva.** koos lingiga **Tagasi tööde juurde**. Vastus on igal juhul sama, seega ei paljasta see midagi teise meeskonna käivituste kohta. Muul põhjusel ebaõnnestunud lugemine näitab lauset ja nuppu **Laadi uuesti**, mis loeb vaid uuesti.
