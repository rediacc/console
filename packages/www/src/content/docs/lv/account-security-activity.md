---
title: "Aktivitāte, sesijas un iestatījumi"
description: "Pārskatiet pierakstīšanās sesijas un konta notikumus un pārvaldiet profilu, paroli un divu faktoru iestatījumus."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: lv
sourceHash: "26539a11dfb215b1"
---

# Aktivitāte, sesijas un iestatījumi

Personisko drošību aptver divas portāla lapas: Aktivitāte rāda, kurš, ko un no kurienes darīja, bet konta iestatījumos ir pierakstīšanās dati.

## Aktivitāte un sesijas

Lapā Aktivitāte, adresē **/account/activity**, ir uzskaitītas visas pierakstītās sesijas ar to IP adresi un ierīci.

- **Atsaukt** beidz vienu sesiju.
- **Atsaukt pārējās sesijas** beidz visas, izņemot pašreizējo.

Zem sesijām ir notikumu vēsture ar filtru pēc veida, katra notikuma avotu un izpildītāju, kā arī **Skatīt informāciju**, kur redzams pilns ieraksts.

Vēsturei ir divi tvērumi. Personiski rāda tikai paša dalībnieka notikumus. Organizācija īpašniekiem un administratoriem rāda visu dalībnieku notikumus, un tvēruma izvēlne to sašaurina līdz pašreizējai komandai vai visām komandām.

`rdc` šai vēsturei pievieno savas komandas ierīcēs. Šāds notikums satur ierīces un lietotnes nosaukumu, komandu, tās rezultātu un pēc kļūmes arī kļūdas tekstu. To glabā trīs mēnešus. [Pašu uzturētā kontu serverī](/lv/docs/on-premise) to glabā tikpat ilgi kā pārējos notikumus tur.

## Konta iestatījumi

Iestatījumu dialoga cilnē Konts, adresē **/account/settings**, ir pierakstīšanās dati. Drošības kopsavilkums rāda aktīvo sesiju skaitu un jaunāko drošības notikumu ar saiti uz Aktivitāti.

- **Profils.** Uzņēmuma nosaukums un konta e-pasts. E-pasta adreses maiņa jāapstiprina e-pasta vēstulē.
- **Rādāmais nosaukums.** Izmaiņu iesniedz ar iemeslu, un tā stājas spēkā, kad to apstiprina administrators. Gaidošam vai noraidītam pieprasījumam ir redzama tā piezīme.
- **Parole.** Nomainiet pašreizējo paroli vai iestatiet to kontam, kurā pierakstās tikai ar e-pasta saitēm.
- **Divu faktoru autentifikācija.** Ieslēdziet autentifikatora lietotni vai izslēdziet to, apstiprinot verifikācijas kodu.
- **Atsauksmju ziņojumi.** Izvēlieties, vai CLI kļūmju ziņojumus kopīgot ar organizācijas administratoriem un vai konsolei piedāvāt nosūtīt kļūdas ziņojumu, kad kļūmi izraisa Rediacc problēma.

## Saistītās lapas

- [Konta drošība un API](/lv/docs/account-security)
- [Konta pārvaldība](/lv/docs/account-management)
