---
title: Tehisintellekt veebiportaalis
description: "AI-vestlus portaalis: mida see oskab, millal küsib enne muutmist ja millal mitte, AI-pakkujad ning kasutus ja krediit."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: et
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Veebiportaalis on kolm AI lehte: assistendi vestlus, pakkujate loend, millest vestlus tõmbab, ning leht, mis teatab mudeli kasutusest ja Rediacc AI krediidisaldost. Vestlus loeb oma AI profiili krüptitud konfiguratsioonist, seega on saatmine keelatud, kui konfiguratsioon on lukus ([Konfiguratsioonisalv](/et/docs/config-storage)).

**Kas vestlus muudab asju ilma küsimata?** Mõnda küll, jah. Mõne sammu eel ta küsib ja teeb teisi muudatusi küsimata, näiteks varukoopia hetktõmmised, forgid ja muudatused forkis. Reeglid on jaotises [Assistendi vestlus](#assistant-chat).

## Assistendi vestlus

Vestlus aadressil **/account/console/ai** on vestlus mudeliga, mis saab organisatsiooni infrastruktuuri lugeda ja sellega töötada samade käskude kaudu nagu [veebikonsool](/et/docs/web-console). See vastab küsimustele, näiteks millised hoidlad töötavad, millal iga varukoopia viimati töötas või kas midagi on halvas seisus, ja tegutseb vastuse põhjal.

1. Ava vestlus ja kirjuta küsimus või juhis. Stop lõpetab vastuse, mis alles voogedastab. [Käsud](#commands-in-the-text-box) lähevad samasse kasti.
2. Ressursi nimetamise vältimiseks ava vestlus masina või hoidla lehelt, mis lisab selle kontekstina.
3. Soovi korral vali mudel ja pingutus. Mõlemad on vaikimisi pakkuja profiilist ja kehtivad järgmisele sõnumile.
4. Kontrolli iga käsku, mida vestlus kinnituse ootel kinni hoiab. Vestlus näitab täielikku käsku ja kinnitus käivitab selle käsu üks kord. Mõni kinnitus vajab pääsuvõtme puudutust. Ohtlik lubamine ei hõlma käske, mida AI pakub ([Kinnitused](/et/docs/config-storage#approvals)).

AI võib eksida. Mõne sammu eel ta küsib ja teised sammud võivad käivituda küsimata: ta loeb logisid ja faile, teeb varukoopia hetktõmmiseid, loob forke ning teeb forkis muudatusi, mida saab tagasi võtta. Forkis lubatud shelli käsk võib seal faile kustutada. Enne alustamist olgu sul olemas testitud varukoopia.

Muudetud sõnum säilitab varasema versiooni ning versiooninooled liiguvad harude vahel. Vestlused on loetletud viimase kasutuse järgi ning neid saab kinnitada, uuesti avada ja kustutada. Salvestatud vestluse avamine vajab avatud konfiguratsiooni. Vastuse kõrval olevad tokeniloendurid näitavad sisend- ja väljundtokeneid ning krediidimärk näitab saldot, kui pakkuja on Rediacc AI.

## Käsud tekstikastis

Vestluse tekstikast võtab peale sõnade vastu ka käske. Käsk käivitub otse ja ühelt mudelilt ei küsita. See toimib ka seal, kus AI pakkujat pole seadistatud.

1. Trüki `rdc` ja tühik. Kast muutub soovitustega käsureaks. Või trüki `/`, et avada menüü sellest, mida vestlus oskab, näiteks käsud, retseptid, tööd, uus vestlus ja abi. Edasi trükkides leitakse ka sobiv käsk.
2. Rea käivitamiseks vajuta Enter. Kinnitust vajav käsk küsib enne, nagu kõikjal konsoolis. Rida, millel midagi puudub, ei käivitu, ja **Täida vormina** avab selle vormi kohapeal.
3. Kleebi mitu rida, millest igaüks algab sõnaga `rdc`, ja saad ühe loendi. See näitab iga sammu ja seda, mis on ees, enne kui esimene käivitub, ning esimene nurjunud samm peatab ülejäänud.
4. Vajuta tühjas kastis ülesnoolt, et viimane käsk tagasi tuua.

Tuntud käsku ilma `rdc` sõnata ainult pakutakse käsuna. Enter saadab selle assistendile sõnadena. **Küsi hoopis assistendilt** teeb sama reaga, mis algab sõnaga `rdc`.

**Kas assistent loeb neid käske?** Järgmise sõnumiga jah: käsk ja kuni 4000 märki selle väljundist lähevad AI pakkujale. Iga käsk ütleb seda ja üks vajutus varjab selle assistendi eest. **Varja minu käsud assistendi eest** vestluse seadete menüüs teeb seda ühe inimese kõigi käskudega. Omanikud ja administraatorid saavad seda teha kõigi liikmete jaoks AI pakkujate lehel.

Käsud, mis käivituvad siis, kui ükski vestlus pole avatud, on jaotises **Minu käsud**. Assistent ei loe neid kunagi.

**Mis praegu käib?** Kui mõni käsk töötab, on märkamatult nurjunud või ootab vastust, annab sellest teada väike märk saatmisnupu kõrval. Vajutus sellele või `/runs` tühjas kastis avab kasti kohal lühikese loendi, kust saab iga töö avada. Teistel lehtedel on märk assistendi nupu kõrval. Kõik viimase 30 päeva tööd on jaotises [Tööd](/et/docs/portal-runs).

## Portaali seaded vestluses

Vestlus saab aidata ka portaali endaga. See vastab nuppude ja kaartidega, mille joonistab leht, ning enne klõpsu ei avata ega muudeta midagi.

1. **Leia seade.** Küsi, kus mõni seade asub, näiteks „Kus ma lisan liikme?“. Vastuses on nupp **Näita mulle**, mis avab lehe ja võtab seade hetkeks raami sisse. Kui mõni roll ei saa lehte avada, ütleb vestlus, kes saab.
2. **Saa turvanõuandeid.** Küsi „Mis teeks meid turvalisemaks?“. Omanikud ja administraatorid näevad kuni kolme avatud punkti [turvakontrollnimekirjast](/et/docs/organization-security), igaühe juures nupp selle lehele. Selle loendi koostab brauser ja tehisaru seda ei näe.
3. **Muuda isiklikku seadet.** Palu portaali teist keelt, tumedat või heledat välimust või hüpikteadete sisse- või väljalülitamist. Kaart näitab vana ja uut väärtust. **Muuda** määrab selle ja **Võta tagasi** taastab vana väärtuse.
4. **Muuda reegel rangemaks.** Omanikud ja administraatorid saavad nõuda kõigilt kahefaktorilist autentimist või määrata lühema tegevusetuse aja. Kaart ütleb kõigepealt, keda reegel puudutab, ja iga muudatus vajab pääsuvõtit. Reeglit saab leebemaks muuta ainult selle enda lehel.

Vestlus ei muuda liikmeid, rolle, pakette, makseid, paroole ega seifi. See nimetab lehe, kus inimene seda teeb. Ära kirjuta vestlusesse paroole, võtmeid ega taastekoode, sest vestlus salvestatakse.

## AI pakkujad

Loend aadressil **/account/console/ai-providers** otsustab, milliseid mudeleid assistent kasutada saab. Pakkuja on profiil: eelseadistus (näiteks Anthropic või kohandatud lõpp-punkt), baas-URL, mudel, maksimaalne väljundi suurus ja valikuline vaikepingutus. Võtmed kirjutatakse krüptitud konfiguratsiooni ja kontoserver salvestab neid ainult krüptitud kujul. AI-vestluse jaoks avab majutatud käsuteenus oma töömälus ainult kasutusel oleva pakkuja võtme ([mida see avab ja kui kauaks](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Isehostitud käsuteenuse puhul ei saa Rediacc neid avada.

1. Vali **Lisa pakkuja**, täida profiil ja salvesta. Edit muudab olemasolevat profiili ja tühi võti säilitab salvestatud.
2. Vali **Testi**. Päris kutse peab kasutama testitööriista ja vastama. Tulemus näitab läbimist või ebaõnnestumist koos põhjuse, HTTP-oleku, latentsuse ja täheldatud võimekustega (voogedastus, tööriistad).
3. Vali **Määra vaikimisi**, et seada profiil, millega assistent algab. **Eemalda** kustutab selle konfiguratsioonist.

Pakkujad on ulatatud konfiguratsioonile. Organisatsiooni pakkujad kehtivad igale meeskonnale, kellel oma pole, ja meeskonna pakkujad on selle meeskonna jaoks eelisjärjekorras. Organisatsiooni pakkujaid haldavad omanikud ja administraatorid ning meeskonna omi meeskonna administraatorid. Mudelipoliitika plokk samal lehel piirab, milliseid mudeleid liikmed kasutada tohivad.

Iga sõnumiga saadab assistent mudelile portaali keele ja kirjutaja rolli. Omanik või administraator saab sisse lülitada selle, et saadetakse ka selle inimese nimi, tema meeskondade nimed ja organisatsiooni nimi. Alguses on see välja lülitatud. Selle sisselülitamiseks on vaja pääsuvõtit. E-posti aadresse ei lisata. Mudel võib neid andmeid vastuses korrata ja vastused salvestatakse koos vestlusega.

## Rediacc AI

Rediacc AI on Enterprise paketile kavas ega ole veel saadaval. Sellega ei vaja organisatsioon oma pakkuja võtit. Rediacc valib mudeli ja päringute eest tasutakse krediitidega. Seda hakatakse pakkuma Enterprise paketiga riikides, mida mudeli pakkuja lubab.

1. Kui see on saadaval, avab omanik või administraator lehe **/account/ai-credits** ja nõustub organisatsiooni nimel Rediacc AI kohta käiva tekstiga. Liikmed saavad teksti lugeda.
2. Nõusoleku saab tagasi võtta samal lehel või e-kirjaga aadressil [contact@rediacc.com](mailto:contact@rediacc.com). Seejärel lülitatakse Rediacc AI organisatsiooni jaoks välja.

Vestlusele vastab Anthropic Ireland, Limited ja Cloudflare, Inc. edastab selle. Nad on Rediacci alltöötlejad ja [andmetöötluslepe](/et/data-processing-agreement) nimetab neid. Teadaolevad saladused maskitakse enne; tundmatuid saladusi ja isikuandmeid ei maskita. Vähem kui kuue märgiga saladusi ei maskita alati. Ära kasuta Rediacc AI-d isikuandmete eriliikidega (näiteks terviseandmetega) ega kutsesaladuse alla kuuluva teabega. [Privaatsuspoliitika](/et/privacy-policy) ütleb, kui kaua teksti ja kirjeid säilitatakse.

## AI kasutus ja krediidid

Leht aadressil **/account/ai-credits**, mis on näha konto seadete vahekaardil AI, teatab mudeli kasutusest ja Rediacc AI krediidisaldost.

1. Vali periood. See seab akna igale tabelile.
2. Loe kasutust päeva, mudeli ja liikme järgi: kutsed, ebaõnnestunud kutsed ning sisend-, väljund- ja vahemällu salvestatud tokenid. Omanikud ja administraatorid näevad iga liiget ning liikmed ainult oma kasutust.
3. Vali **Ekspordi CSV**, et periood alla laadida.

Pakettidel, mis sisaldavad Rediacc AI-d, näitavad krediidipartiid, mis anti, millal igaüks aegub ja selle olek (aktiivne, aegunud või tagasi makstud). Madal saldo märgitakse ja krediite lisatakse toe kaudu. Leht ütleb seda, kui Rediacc AI on organisatsioonile välja lülitatud või kõigile peatatud. Kasutus organisatsiooni enda pakkuja võtmetel ilmub siin samuti.

## Seotud

- [Agentne tegevus](/et/docs/agentic-operations)
- [Veebikonsool](/et/docs/web-console)
- [Konfiguratsioonisalv](/et/docs/config-storage)
