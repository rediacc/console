---
title: "Digitaalne kriminalistika: tõendid kompromiteeritud hoidla seest"
description: "Salvesta hoidla kohta võrguvood ja tundlike failide avamised valitud jäädvustustasemel, hoituna allkirjastatud ahelatud tõenditena, mis kompromiteerimise üle elavad."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: et
sourceHash: "a4fb641949a85020"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Kriminalistika

Kriminalistika vastab kahele küsimusele pärast seda, kui hoidla sees olev tarkvara on kompromiteeritud: millal andmeid võeti ja milliseid. Rediacc ei saa kolmanda osapoole tarkvara auku sulgeda, seega salvestab see tõendeid, mis kompromiteerimise üle elavad. Masinas olev koguja kirjutab kirjed väljapoole hoidlat ja need saadetakse salvestusse, mida kliendi administraatorid muuta ei saa. Rediacci majutatud kontodel on see salvestus kavas ega ole veel saadaval, seega seal kirjeid ei hoita.

Kirjed tõestavad mahtu, sihtkohta ja ajastust, mitte sisu. [Intsidendi töövoog](/et/docs/incident-response) loeb neid ja [intsidendiaruanded](/et/docs/incident-reports) muudavad need regulaatorile allkirjastatud dokumentideks.

## Mida salvestatakse

Jäädvustus on hoidlapõhine.

| Kirje | Sisu |
|---|---|
| Võrguvoog | Aeg, protsess, sihtaadress ja port, protokoll, väljuvad ja sissetulevad baidid, DNS-nimi, ASN ja riik, kui on teada |
| Faili avamine | Aeg, protsess ja tee tundlike teede loendis oleva tee jaoks |
| Südamelöök | Allkirjastatud marker igas partiis, nii et peatunud koguja näib lüngana, mitte vaikusena |

Tundlike teede vaikeloend katab `.env` failid, võtmed, sertifikaadid, paroolibaasid ja andmebaasi tõmmised. Hoidla saab loendit laiendada või asendada. Kasulikku koormust ega failide sisu ei salvestata kunagi.

## Jäädvustustaseme seadmine

Igal hoidlal on üks tase. Kõrgem tase salvestab kõike, mida madalam.

| Tase | Salvestatud |
|---|---|
| `basic` | Kokkuvõte iga 5 minuti järel sihtkoha, pordi ja protokolli kohta |
| `standard` | Voogkirje iga minuti järel, koos protsessi ja DNS-nimega |
| `full` | Standard, pluss failide avamised tundlikel teedel |

```bash
rdc forensics level mail standard
```

Tase on piiratud sellega, mida pakett sisaldab, ja pakett ilma kriminalistika kvoodita ei salvesta midagi. Kriminalistika on ainult tasulistele pakettidele ja uuendus algab ilma ajaloota. Paketi kriminalistika kvoot on veerand selle varukoopiate salvestuskvoodist ([Hinnad](/et/pricing)).

Hoidla, mille väljuv liiklus hüppab kaugelt üle oma normi, lülitub 24 tunniks automaatselt režiimile `full` ([Kriminalistika: tuvastamine](/et/docs/forensics-detection)).

## Kvoot ja säilitus

Kui kvoot on täis, eemaldatakse vanimad kirjed esimesena. Uusimad 7 päeva on lukustatud ja neid ei eemaldata kunagi. Kui ainult lukustatud kirjed ületavad kvooti, lükatakse uued partiid tagasi ja tase langeb režiimile `basic`, kui prognoositav vastuvõtt ei mahuks. Omanikke ja administraatoreid teavitatakse 80 protsendi juures kvoodist, langemisel režiimile `basic` ja tagasilükkamisel.

Deklareeritud intsidendi sees olevaid kirjeid hoitakse 30 päeva pärast intsidendi sulgemist ([Intsidentidele reageerimine](/et/docs/incident-response)).

## Terviklikkus

Kirjed saadetakse partiidena iga 30 sekundi järel. Iga partii allkirjastab masin ja see aheldatakse eelmisega, nii et eemaldatud või muudetud partii rikub ahela. Masin saab kirjeid lisada, kuid ei saa neid üle kirjutada ega kustutada. Partiid ootavad ühenduvuse kaotuse ajal kohapeal. Päevased auditifailid aheldatakse samamoodi.

`rdc forensics verify` ja nupp **Kontrolli tõendeid** uurimislehel arvutavad ahelad uuesti ja loetlevad iga lünga või muudatuse.

## Mida Rediacc lugeda saab

Kontoserver loeb sihtkohti, porte, protsessinimesid, DNS-nimesid, baitide arvu ja tundlike failide teid, sest ajajoon ja tuvastus vajavad neid. Sissetulevad kliendiaadressid salvestatakse kärbituna ja kustutatakse täielikult 30 päeva pärast ning ahel kontrollitakse endiselt. Väljuvad sihtkohad jäävad tervikuna, sest need on tõend.

Kliendid loevad kirjeid uurimise kaudu, mis vajab tasulist paketti, omaniku või administraatori rolli ja hiljutist uuesti autentimist. Iga vaade auditeeritakse. Rediacci tugi näeb kriminalistika andmeid ainult ajaliselt piiratud loa all, mille klient annab. Töötlemistingimused on [andmetöötluslepingus](/et/data-processing-agreement).

## Seotud

- [Kriminalistika: tuvastamine](/et/docs/forensics-detection)
- [Intsidentidele reageerimine](/et/docs/incident-response)
- [Intsidendiaruanded](/et/docs/incident-reports)
