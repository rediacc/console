---
title: Kontohaldus ülevaade
description: 'Organisatsioonid, meeskonnad, liikmed ja tellimused Rediaccis ühes kohas.'
category: Guides
tags:
  - account
subcategory: account
order: 12
language: et
sourceHash: "ef3c0da300d67d52"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

### Organisatsioonid

Konto registreerimisel loob Rediacc teile automaatselt organisatsiooni. See org on kõige peamine konteiner, mis teil siin on: masinad, repositooriumid, tellimused ja inimesed, keda kutsute. Teist org-i ei saa kogemata luua. Ühe konto kohta on täpselt üks org ja kõik meeskonnad ning ressursid ripuvad sellest.

![Registreerimisvoog](/img/account-registration-flow.svg)

Igal organisatsioonil on:
- Unikaalne nimi (vaikimisi teie e-posti aadress)
- Tellimisplaan (uued kontod alustavad 14-päevase tasuta prooviperioodiga Professionali või Businessi plaanil; vaata allpool jaotist Tellimused ja plaanid)
- Vaikemeeskond (kõik liikmed liituvad automaatselt)

### Liikmed ja rollid

Organisatsioonid toetavad kolme rolli:

![Rollide hierarhia](/img/account-role-hierarchy.svg)

| Roll | Võimalused |
|------|------------|
| **Omanik** | Täielik kontroll: arveldamine, omandiõiguse üleandmine, kõigi liikmete ja meeskondade haldamine |
| **Admin** | Liikmete kutsumine ja eemaldamine, meeskondade loomine ja haldamine, API-tokenite tühistamine |
| **Liige** | Organisatsiooni andmete vaatamine, API-tokenite loomine, määratud meeskondadele juurdepääs |

Liikmete kutsumine:
```bash
# Portaalis: Organization > Members > Invite
# Või API kaudu
```

Kui liige eemaldatakse, tühistatakse tema API-tokenid ja konfiguratsioonihoidla tokenid automaatselt.

### Meeskonnad

Meeskonnad võimaldavad ressursse organisatsioonis piirata. Iga org algab vaikemeeskonnaga.

![Meeskonna struktuur](/img/account-team-structure.svg)

Meeskonna rollid:
- **Meeskonna admin**: Saab meeskonnasiseselt liikmeid lisada ja eemaldada
- **Liige**: Saab ligi meeskonnale piiratud ressurssidele

Organisatsiooni omanikud ja adminid pääsevad automaatselt ligi kõigile meeskondadele ilma otsese liikmesuseta.

### Tellimused ja plaanid

Rediacc pakub nelja plaani:

| Plaan | Masinad | Repo-litsentsid/kuu | Delegeerimissert vaikimisi / max | Funktsioonid |
|-------|---------|---------------------|----------------------------------|--------------|
| COMMUNITY | 1 | 100 | 15p / 30p | Põhiline |
| PROFESSIONAL | 1 | 2 000+ | 60p / 120p | Loagrupid, auditilogi, kohandatud bränding, prioriteettugi |
| BUSINESS | 1 | 5 000+ | 90p / 180p | Ceph, täiustatud analüütika, järjekorra prioriteet, täiustatud järjekord |
| ENTERPRISE | Kohandatud | 15 000+ | 120p / 365p | Pühendatud kontohaldur |

![Tellimise voog](/img/account-subscription-flow.svg)

Professional ja Business on iseteenindusplaanid ning kumbki sisaldab ühte masinat; mitme masinaga Enterprise müüakse meie partnerite kaudu. Uued kasutajad alustavad 14-päevase tasuta prooviperioodiga Professionali või Businessi plaanil, kusjuures krediitkaart võetakse registreerimisel ja esimene arve esitatakse alles prooviperioodi lõppedes. Tühistamine prooviperioodi ajal, tasulise plaani hilisem tühistamine või makse ebaõnnestumine langetab konto tasuta Community plaanile (üks masin, 10 GB repositooriumi kohta, 100 seadistust kuus). Kõik plaanid algavad 3-päevase puhverperioodiga. Masinakohti jälgitakse meeskonna kaupa ja need vabastatakse automaatselt pärast 5-tunnist tegevusetust. Vaadake üksikasju jaotisest [Tellimus ja litsentsid](/et/docs/subscription-licensing).

### Arveldamine

Ainult organisatsiooni **omanik** saab arveldamist hallata:
- Stripe'i kassaseansi loomine plaani alustamiseks või uuendamiseks
- Stripe'i arvelduportaalile juurdepääs makseviiside muutmiseks
- Plaani tühistamine või muutmine arvelduportaalist; tühistamine langetab konto tagasi tasuta Community plaanile

### Andmeregioon

Teie konto on salvestatud andmeregiooni, mille valisite registreerimisel (EL, USA või Aasia-Vaikse ookeani piirkond). See valik on püsiv. Portaali regiooni märgis näitab, millises regioonis teie andmed asuvad. Vaadake üksikasju jaotisest [Andmeregioonid](/et/docs/data-regions).

### Edge-kanal

Kui teie konto on Edge-kanalil, näete portaali külgribal märgist "Edge". Edge-kontodel on 2-kordne Community piirang, kuid juurdepääs tasuliste plaanideni puudub. Vaadake Edge'i ja Stable'i erinevusi jaotisest [Väljalaskekanalid](/et/docs/release-channels).

### Delegeerimissertifikaadid

Delegeerimissertifikaat annab kohapealsele paigaldusele loa allkirjastada litsentse oma võtmega tellimuse piirides, nii et masinad võrgus, mis Rediacci kontoserverini ei ulatu, saavad ikka kehtivad litsentsid. Neid vajavad organisatsioonid, kes kasutavad kohapealseid või võrgust eraldatud paigaldusi, ning mitte need, kelle masinad kontoserverini ulatuvad.

Kohapealsete ja õhulõhe juurutuste jaoks saate oma delegeerimissertifikaate hallata kliendiportaalis aadressil **/account/delegation-certs**. Leht on nähtav kõigile klientidele sõltumata plaani tasemest; ainult plaanispetsiifilised vaikimisi kehtivusajad erinevad.

#### Rollipiirangud

| Toiming | Org-omanik | Org-admin | Liige |
|---------|-----------|-----------|-------|
| Sertide loend / vaatamine / allalaadimine | ✓ | ✓ | ✓ |
| Uue serdi loomine | ✓ | ✓ | ✗ |
| Serdi tühistamine | ✓ | ✓ | ✗ |
| Automaatse uuendamise tokeni väljastamine | ✓ | ✓ | ✗ |
| Õhulõhe uuendamise päringu töötlemine | ✓ | ✓ | ✗ |

Liikmed näevad loendi ja saavad olemasolevaid serte alla laadida (kasulik masinate pargi vahel serdi levitamiseks), kuid ainult omanikud ja adminid saavad neid väljastada või tühistada.

#### Ühe aktiivse serdi nõue

Tellimusel võib korraga olla ainult **üks aktiivne delegeerimissert**. Iga kohapealne install rakendab kuu- ja masinakvoote oma lokaalse pearaamatu alusel; mitu aktiivset serti kordistaksid tegelikku kvooti ilma võimaluseta ühtlustada.

Kui proovite luua teist serti, kui üks on juba aktiivne, kuvab portaal dialoogi kahe valikuga:

- **Uuenda (soovitatav)** - pikendab olemasolevat ahelat. Kõik varem väljastatud repo-litsentsid jäävad uuendatud serdiga tööle. Kasutage seda, kui pöördete kehtivuse aeguva serdi sama kohapealse installi puhul.
- **Tühista ja loo uus** - hülgab olemasoleva ahela ja alustab nullist. Varem väljastatud repo-litsentsid muutuvad kontrollimiseks kõlbmatuks pärast VANA serdi validUntil möödumist. Kasutage ainult siis, kui olete migreerunud uuele kohapealsele installile erineva allkirjavõtmega, või taastumiseks ohustatud võtme puhul.

Kui vajate eraldi keskkondi (tootmine + lavastus + DR + mitme piirkonna), ostke üks tellimus installi kohta.

#### Automaatse uuendamise alglaadimine

Kohapealse automaatse uuendamise lubamiseks klõpsake delegeerimissertide lehel **Hangi automaatse uuendamise token**. See väljastab `delegation:renew`-ulatusega API-tokeni (igavene, aegumata) ja näitab väärtusi, mida tuleb kopeerida oma kohapealsesse `.env`-faili:

```
UPSTREAM_URL=https://www.rediacc.com
UPSTREAM_API_KEY=rdt_<token>
```

Token annab loa **ainult** delegeerimissertide uuendamiseks. See ei saa lugeda ega muuta ühtegi muud ressurssi. See on ainus viis `delegation:renew`-tokeni väljastamiseks; tavaline `/portal/api-tokens` voog ei sisalda seda ulatust.

#### Õhulõhe uuendamine

Kui teie kohapealne install ei oma väljaminevat HTTPS-juurdepääsu, kasutage võrguühenduseta manifesti voogu:

1. Kohapealsel halduslehel klõpsake **Laadi alla uuenduspäring**. Kohapealne genereerib allkirjastatud manifesti, mis sisaldab teie lokaalse ahela pead.
2. Kandke manifest ülesvoolu (USB, krüpteeritud e-post, suvaline kanal).
3. Ülesvoolu portaalis klõpsake **Laadi üles uuenduspäring** ja valige manifest. Ülesvool kontrollib manifesti allkirja, väljastab uue serdi ja tagastab selle allalaaditava `.json`-ina.
4. Kandke uus sert tagasi kohapealsele installile ja laadige see üles kohapealse halduslehe kaudu.

Ülesvool lükkab tagasi üle 7 päeva vanused manifestid. Vaadake täielikku samm-sammult seadistust jaotisest [Kohapealne install](/et/docs/on-premise) ja krüptograafilist disaini jaotisest [Litsentsiahel ja delegeerimine](/et/docs/license-chain).

#### Kiiruspiirang

Serdi loomine on piiratud **10 katsega per libisev 24h** tellimuse kohta, kaasa arvatud ebaõnnestunud katsed (kollisiooni späm, vale sisend). Piiri ületamisel kuvab portaal väärtuse `Retry-After`, mis näitab, millal saate uuesti proovida.
