---
title: "Rezerves kopiju galamērķi"
description: "Sūtiet katru rezerves kopiju stratēģiju uz vairākām krātuvēm, atjaunojiet no krātuves ar labāko momentuzņēmumu un skatiet vienu stāvokļa rindu katram galamērķim."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: lv
sourceHash: "b01b885de3164b32"
---

# Rezerves kopiju galamērķi

Rezerves kopiju stratēģija var rakstīt vairākās krātuvēs. Katrs galamērķis ir atsevišķs atkopšanas punkts ar savu momentuzņēmumu un stāvokļa rindu, tāpēc kļūme vienā krātuvē nekad nesabojā citu. Visas krātuves pieder vienam kontam.

## Krātuves

Katram abonementam ir krātuve ar nosaukumu `home`, kurā raksta galamērķis, kas nenorāda krātuvi. Var reģistrēt vēl divu veidu krātuves.

- `hosted-r2`: otrs mitinātais reģions. Reģistrācijai vajadzīgs ID un reģions.
- `customer-s3`: krātuve (bucket) S3, RustFS vai jebkurā ar S3 saderīgā pakalpojumā. Reģistrācijai vajadzīgs ID, HTTPS galapunkts, spaiņa nosaukums, parakstīšanas reģions (noklusējums `us-east-1`) un viens piekļuves atslēgu pāris.

Ierīce nekad neglabā klienta spaiņa atslēgas, tikai īslaicīgus URL vienai krātuvei.

Reģistrācija ir konta API izsaukums, nevis `rdc` komanda: `POST /backups/stores` reģistrē, `GET /backups/stores` uzskaita un `DELETE /backups/stores/<id>` izbeidz krātuves lietošanu. Izmaiņām vajadzīga API pilnvara ar tvērumu `backup:manage`, ko izveidojis pašreizējs organizācijas īpašnieks vai administrators, un uzskaitīšanai vajadzīgs `backup:read`. Katra izmaiņa tiek ierakstīta audita žurnālā, un neviens saraksts nerāda noslēpumus.

Pirms krātuves pieņemšanas serveris to pārbauda. Krātuves, kas kontrolsummas nepārbauda, tiek noraidītas, galapunktam jāizmanto HTTPS portā 443, un tas nedrīkst būt iekšējā tīklā, bet krātuve, kas noraida dzēšanu, tiek reģistrēta ar izslēgtu tīrīšanu. Reģistrējot esošu ID vēlreiz, tiek nomainīti tā piekļuves dati. Krātuves lietošanu nevar izbeigt, kamēr to norāda kāds ieslēgts galamērķis, un `home` lietošanu nevar izbeigt vispār.

Plāns ierobežo krātuvju skaitu, ieskaitot `home`: 1 ar bezmaksas licenci, 2 plānā Free, 3 plānā Professional, 5 plānā Business un 10 plānā Enterprise.

## Galamērķa krātuves norādīšana

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` jālieto kopā ar `--destination`, un noklusējums ir `home`. Divi ieslēgti vienas stratēģijas galamērķi nevar norādīt vienu un to pašu krātuvi, un nereģistrēta krātuve tiek noraidīta, parādot reģistrēto ID sarakstu.

Katrā ieplānotajā izpildē izveido vienu momentuzņēmumu katram ieslēgtajam galamērķim deklarēšanas secībā. Ja viens galamērķis neizdodas, nākamais netiek izlaists, taču izpilde tik un tā beidzas ar kodu, kas nav nulle. `--replicate-from <storeId>` padara galamērķi par repliku, ko kontu serveris aizpilda no citas krātuves, tāpēc ierīce tajā neko neaugšupielādē.

## Atjaunošana no krātuves

`backup restore`, `backup browse --at` un `backup download --store` pieņem `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Bez `--from` kontu serveris sarindo krātuves, kurās ir šī repozitorija kopiju līnija, un pirmajā vietā liek to, kuras jaunākais momentuzņēmums izturēja pēdējo pārbaudi. Komanda sāk ar to un pāriet tālāk, ja kļūmes cēlonis ir krātuve: servera kļūda, atteikta atļauja vai neatsaucīgs galapunkts. Trūkstošs, novecojis vai bojāts momentuzņēmums visur izskatās vienādi, tāpēc tad tiek parādīta šī kļūda. Ar `--from` tiek lasīta tikai norādītā krātuve. Ja sarindojumu nevar nolasīt, tiek izmantota `home`.

## Stāvoklis pa galamērķiem

`rdc backup status` izdrukā vienu rindu katram galamērķim: krātuvi, tās pēdējo izpildi un rezultātu, jaunāko momentuzņēmumu, pēdējās pārbaudes rezultātu un to, vai tīrīšana ir ieslēgta. Jaunākais momentuzņēmums var būt no jebkura ierīces repozitorija, tāpēc vēl divas kolonnas nosauc atsevišķus repozitorijus: `stopped` uzskaita tos, kuru pašu rezerves kopija kavējas, bet `noBackup` tos, kuriem savas rezerves kopijas nav. Ja rezerves kopēšana ir apstājusies, komanda beidzas ar izejas kodu 1. Ja kopijas trūkst, tā nenotiek, jo grafiks var kādu repozitoriju apzināti neietvert. Krātuvei, par kuru konts nevar sniegt ziņas, tiek rādīts `-`, un izlaisto izpilžu pārbaude notiek katrai krātuvei atsevišķi.

## Kvota un tīrīšana

Mitinātajām krātuvēm plāna kvotā ieskaita fiziski unikālos saglabātos baitus, ko rāda `rdc backup usage`. Klienta paša krātuves baiti netiek skaitīti, taču par to glabātie metadati tiek uzskaitīti tāpat kā mitinātai krātuvei.

Krātuve ar izslēgtu tīrīšanu patur visus objektus. Novecojušie momentuzņēmumi vairs netiek piedāvāti atjaunošanai, un krātuve aug, līdz to pašu ID vēlreiz reģistrē ar atslēgām, kas drīkst dzēst.

## Saistītās lapas

- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Rezerves kopiju glabāšana un krātuve](/lv/docs/backup-restore-retention)
- [Plānotās rezerves kopijas](/lv/docs/backup-restore-schedules)
