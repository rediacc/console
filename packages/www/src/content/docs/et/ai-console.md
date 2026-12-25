---
title: Tehisintellekt veebiportaalis
description: Konsooli assistendi vestlus, AI pakkujate loend ning AI kasutuse ja krediitide leht Rediacci veebiportaalis.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: et
sourceHash: "07363a9a4d1aebb3"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Veebiportaalis on kolm AI lehte: assistendi vestlus, pakkujate loend, millest vestlus tõmbab, ning leht, mis teatab mudeli kasutusest ja Rediacci AI krediidisaldost. Vestlus loeb oma AI profiili krüptitud konfiguratsioonist, seega on saatmine keelatud, kuni konfiguratsioon on lukustatud ([Konfiguratsioonisalv](/et/docs/config-storage)).

## Assistendi vestlus

Vestlus aadressil **/account/console/ai** on vestlus mudeliga, mis saab organisatsiooni infrastruktuuri lugeda ja sellega töötada samade käskude kaudu nagu [veebikonsool](/et/docs/web-console). See vastab küsimustele, näiteks millised hoidlad töötavad, millal iga varukoopia viimati töötas või kas midagi on halvas seisus, ja tegutseb vastuse põhjal.

1. Ava vestlus ja kirjuta küsimus või juhis. Stop lõpetab vastuse, mis alles voogedastab.
2. Ressursi nimetamise vältimiseks ava vestlus masina või hoidla lehelt, mis lisab selle kontekstina.
3. Soovi korral vali mudel ja pingutus. Mõlemad on vaikimisi pakkuja profiilist ja kehtivad järgmisele sõnumile.
4. Kontrolli iga käsku, mida vestlus kinnituse ootel kinni hoiab. Vestlus näitab täielikku käsku ja kinnitus käivitab selle käsu üks kord. Mõni kinnitus vajab passkey puudutust. Dangerously allow ei hõlma käske, mida AI pakub ([Kinnitused](/et/docs/config-storage#approvals)).

AI võib eksida. Mõne sammu eel ta küsib ja teised sammud võivad käivituda küsimata: ta loeb logisid ja faile, teeb varukoopia hetktõmmiseid, loob forke ning teeb forkis muudatusi, mida saab tagasi võtta. Forkis lubatud shelli käsk võib seal faile kustutada. Enne alustamist olgu sul olemas testitud varukoopia.

Muudetud sõnum säilitab varasema versiooni ning versiooninooled liiguvad harude vahel. Vestlused on loetletud viimase kasutuse järgi ning neid saab kinnitada, uuesti avada ja kustutada. Salvestatud vestluse avamine vajab avatud konfiguratsiooni. Vastuse kõrval olevad tokeniloendurid näitavad sisend- ja väljundtokeneid ning krediidimärk näitab saldot, kui pakkuja on Rediacci AI.

## AI pakkujad

Loend aadressil **/account/console/ai-providers** otsustab, milliseid mudeleid assistent kasutada saab. Pakkuja on profiil: eelseadistus (näiteks Anthropic või kohandatud lõpp-punkt), baas-URL, mudel, maksimaalne väljundi suurus ja valikuline vaikepingutus. Võtmed kirjutatakse krüptitud konfiguratsiooni. Kui kasutad meie majutatud käsuteenust, avab see need oma töömälus, et pöörduda sinu pakkuja poole; meie kontoserver salvestab neid ainult krüptitud kujul. Kui käitad oma teenust, jäävad need sinu serveritesse.

1. Vali **Add provider**, täida profiil ja salvesta. Edit muudab olemasolevat profiili ja tühi võti säilitab salvestatud.
2. Vali **Test**. Päris kutse peab kasutama testitööriista ja vastama. Tulemus näitab läbimist või ebaõnnestumist koos põhjuse, HTTP-oleku, latentsuse ja täheldatud võimekustega (voogedastus, tööriistad).
3. Vali **Make default**, et seada profiil, millega assistent algab. **Remove** kustutab selle konfiguratsioonist.

Pakkujad on ulatatud konfiguratsioonile. Organisatsiooni pakkujad kehtivad igale meeskonnale, kellel oma pole, ja meeskonna pakkujad on selle meeskonna jaoks eelisjärjekorras. Organisatsiooni pakkujaid haldavad omanikud ja administraatorid ning meeskonna omi meeskonna administraatorid. Mudelipoliitika plokk samal lehel piirab, milliseid mudeleid liikmed kasutada tohivad.

## AI kasutus ja krediidid

Leht aadressil **/account/ai-credits**, mis on näha konto seadete vahekaardil AI, teatab mudeli kasutusest ja Rediacci AI krediidisaldost.

1. Vali periood. See seab akna igale tabelile.
2. Loe kasutust päeva, mudeli ja liikme järgi: kutsed, ebaõnnestunud kutsed ning sisend-, väljund- ja vahemällu salvestatud tokenid. Omanikud ja administraatorid näevad iga liiget ning liikmed ainult oma kasutust.
3. Vali **Export CSV**, et periood alla laadida.

Plaanidel, mis sisaldavad Rediacci AI-d, näitavad krediidipartiid, mis anti, millal igaüks aegub ja selle olek (aktiivne, aegunud või tagasi makstud). Madal saldo märgitakse ja krediite lisatakse toe kaudu. Leht ütleb seda, kui Rediacci AI on organisatsioonile välja lülitatud või kõigile peatatud. Kasutus organisatsiooni enda pakkuja võtmetel ilmub siin samuti.

## Seotud

- [Agentne tegevus](/et/docs/agentic-operations)
- [Veebikonsool](/et/docs/web-console)
- [Konfiguratsioonisalv](/et/docs/config-storage)
