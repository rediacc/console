---
title: Tehisintellekt veebiportaalis
description: Konsooli assistendi vestlus, tehisintellekti pakkujate loend ning tehisintellekti kasutuse ja krediidi leht Rediacci veebiportaalis.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 13
language: et
sourceHash: "ec4ebd23e579d14a"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Tehisintellekt veebiportaalis

Veebiportaalis on kolm tehisintellekti lehte: assistendi vestlus, pakkujate loend, millele vestlus tugineb, ning leht, mis näitab mudelite kasutust ja Rediacc AI krediidijääki. Iga allpool olev jaotis ütleb, milleks leht on ja millised on selle peamised toimingud.

## Assistendi vestlus

Assistendi vestlus aadressil **/account/console/ai** on vestlus mudeliga, mis oskab organisatsiooni infrastruktuuri lugeda ja käitada samade käskudega, mida pakub [veebikonsool](/et/docs/web-console). See sobib küsimusteks, näiteks millised hoidlad töötavad, millal tehti iga varukoopia viimati või kas midagi on korrast ära, ning vastuse põhjal tegutsemiseks.

Peamised toimingud:

- **Küsi või anna korraldus.** Sõnumiväli saadab sõnumi ja Peata katkestab vastuse, mis alles voogedastub. Tühja vestluse alustusettepanekud katavad masinad, hoidlad, varukoopiad ja tervise.
- **Lisa kontekst.** Masina või hoidla lehelt avatud vestlusele saab selle ressursi lisada, nii et küsimuses pole nimesid vaja.
- **Vali mudel ja pingutus.** Mõlema valija vaikeväärtus tuleb pakkuja profiilist ja kehtib järgmisele sõnumile.
- **Käskude kinnitamine.** Iga assistendi pakutud käsk, mis muudab või kustutab andmeid, küsib oma kinnitust: vestlus näitab kogu käsku ja üks puudutus kinnitusvõtmega käivitab täpselt selle käsu ühe korra. See kehtib igas režiimis, ka Dangerously allow puhul, nii et assistent ei käivita ohtlikku käsku kunagi ilma inimese puudutuseta. Vt [Kinnitused](/et/docs/config-storage#approvals).
- **Muuda ja hargne.** Muudetud sõnum säilitab varasema versiooni ja versiooninooled liiguvad harude vahel.
- **Halda ajalugu.** Vestlused on järjestatud viimase kasutuse järgi ning neid saab kinnitada, uuesti avada ja kustutada. Salvestatud vestluse avamiseks peab konfiguratsioon olema lukustamata.

Vestlus loeb oma tehisintellekti profiili krüpteeritud konfiguratsioonist, seega on saatmine keelatud, kuni konfiguratsioon on lukus. Lukustuse avamise kohta vaata [Konfiguratsioonisalv](/et/docs/config-storage). Vastuse kõrval olevad märgendiloendurid näitavad sisend- ja väljundmärgendeid ning krediidimärk näitab jääki, kui pakkuja on Rediacc AI.

## Tehisintellekti pakkujad

Pakkujate loend aadressil **/account/console/ai-providers** määrab, milliseid mudeleid assistent kasutada saab. Iga pakkuja on profiil: eelseadistus (näiteks Anthropic või oma lõpp-punkt), baas-URL, mudel, väljundi maksimaalne maht ja valikuline vaikepingutus. Võtmed kirjutatakse krüpteeritud konfiguratsiooni ning neid ei saadeta kunagi Rediaccile.

Peamised toimingud:

- **Lisa pakkuja** avab profiilivormi ja Muuda muudab olemasolevat profiili. Tühjaks jäetud võti jätab salvestatud võtme alles.
- **Testi** teeb päris kutse, kus mudel peab kutsuma testtööriista ja vastama. Tulemus näitab õnnestumist või ebaõnnestumist koos põhjusega, HTTP olekut, viivitust ja täheldatud võimekusi (voogedastus, tööriistad).
- **Määra vaikimisi** märgib profiili, millega assistent alustab.
- **Eemalda** kustutab profiili konfiguratsioonist.

Pakkujad kuuluvad konfiguratsiooni juurde. Organisatsiooni pakkujad kehtivad igale tiimile, kellel oma pakkujat pole, ja tiimi pakkujatel on selle tiimi jaoks eelis. Omanikud ja administraatorid haldavad organisatsiooni pakkujaid, tiimi administraatorid oma tiimi omi. Organisatsioon saab samal lehel mudelipoliitika plokis ka piirata, milliseid mudeleid selle liikmed kasutada tohivad.

## Tehisintellekti kasutus ja krediit

Leht aadressil **/account/ai-credits**, mis on konto sätetes nähtav tehisintellekti vahekaardina, näitab, milleks mudeleid kasutati ja kui suur on Rediacc AI krediidijääk. See aitab kontrollida kulu ja leida ootamatut kulutajat.

Peamised toimingud:

- **Vali periood.** Perioodivalija määrab kõigi tabelite ajaakna.
- **Loe kasutust.** Kasutus on jaotatud päeva, mudeli ja liikme kaupa, koos kutsete, ebaõnnestunud kutsete ning sisend-, väljund- ja vahemällu salvestatud märgenditega. Omanik või administraator näeb kõiki liikmeid kõigi pakkujate juures, liige näeb ainult isiklikku kasutust.
- **Ekspordi CSV** laadib alla perioodi kasutuse.
- **Loe krediidijääki.** Pakettides, mis sisaldavad Rediacc AI-d, näitavad jääk ja krediidipartiid, mis anti, millal iga partii aegub ja mis olekus see on (aktiivne, aegunud või tagasi makstud). Madal jääk märgitakse ning krediiti lisatakse klienditoe kaudu. Kui Rediacc AI on organisatsioonile välja lülitatud või kõigile peatatud, ütleb leht seda.

Siin kajastub ka kasutus organisatsiooni enda pakkujavõtmetega, olenemata sellest, kas pakett sisaldab Rediacc AI krediiti.
