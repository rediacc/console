---
title: "Cilji varnostnih kopij"
description: "Varnostne kopije vsake strategije pošiljajte v več shramb, obnovite iz shrambe z najboljšim posnetkom stanja in preberite po eno vrstico stanja za vsak cilj."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: sl
sourceHash: "b01b885de3164b32"
---

# Cilji varnostnih kopij

Strategija varnostnega kopiranja lahko piše v več shramb. Vsak cilj je ločena obnovitvena točka z lastnim posnetkom stanja in lastno vrstico stanja, zato okvara ene shrambe nikoli ne vpliva na drugo. Vse shrambe pripadajo enemu uporabniškemu računu.

## Shrambe

Vsaka naročnina ima shrambo z imenom `home`, v katero piše cilj, ki ne navede nobene shrambe. Registrirati je mogoče še dve vrsti.

- `hosted-r2`: druga gostovana regija. Registracija zahteva id in regijo.
- `customer-s3`: shramba S3 v storitvi S3, RustFS ali kateri koli storitvi, združljivi s S3. Registracija zahteva ID, končno točko HTTPS, ime shrambe, regijo za podpisovanje (privzeto `us-east-1`) in en par ključev za dostop.

Stroj nikoli nima ključev shrambe S3 stranke, ampak samo kratkotrajne naslove URL za eno shrambo.

Registracija je klic API uporabniškega računa, ne ukaz `rdc`: `POST /backups/stores` registrira, `GET /backups/stores` izpiše, `DELETE /backups/stores/<id>` pa odstrani iz uporabe. Spremembe zahtevajo žeton API z obsegom `backup:manage`, ki ga ustvari trenutni lastnik ali skrbnik organizacije, za izpis pa je potreben `backup:read`. Vsaka sprememba se zabeleži v revizijski dnevnik in noben izpis ne pokaže skrivnosti.

Strežnik shrambo preveri, preden jo sprejme. Shrambe, ki ne uveljavljajo kontrolnih vsot, so zavrnjene, končna točka mora uporabljati HTTPS na vratih 443 in ne sme biti v notranjem omrežju, shramba, ki zavrne brisanje, pa se registrira z izklopljenim čiščenjem. Ponovna registracija obstoječega ID-ja zamenja njegove poverilnice. Shrambe ni mogoče odstraniti iz uporabe, dokler jo navaja omogočen cilj, shrambe `home` pa sploh ne.

Paket omejuje število shramb, vključno s `home`: 1 z brezplačno licenco, 2 v paketu Free, 3 v paketu Professional, 5 v paketu Business in 10 v paketu Enterprise.

## Določite shrambo cilja

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` zahteva `--destination`, privzeta vrednost pa je `home`. Dva omogočena cilja iste strategije ne moreta navajati iste shrambe, neregistrirana shramba pa je zavrnjena s seznamom registriranih id.

Vsak načrtovani zagon naredi po en posnetek stanja za vsak omogočen cilj, v vrstnem redu, v katerem so navedeni. Neuspel cilj ne preskoči naslednjega, zagon pa se kljub temu konča z neničelno izhodno kodo. Z `--replicate-from <storeId>` postane cilj replika, ki jo strežnik uporabniških računov polni iz druge shrambe, zato stroj vanjo ne nalaga ničesar.

## Obnovitev iz shrambe

`backup restore`, `backup browse --at` in `backup download --store` sprejmejo `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Brez `--from` strežnik uporabniških računov razvrsti shrambe, ki hranijo to linijo repozitorija, na prvo mesto pa postavi tisto, katere najnovejši posnetek stanja je prestal zadnje preverjanje. Ukaz začne pri njej in gre naprej, kadar je za napako kriva shramba: napaka strežnika, zavrnjen dostop ali neodzivna končna točka. Manjkajoč, potečen ali poškodovan posnetek stanja je povsod videti enako, zato se namesto tega prikaže ta napaka. Z `--from` se bere samo ta shramba. Če razvrstitve ni mogoče prebrati, se uporabi `home`.

## Stanje po ciljih

`rdc backup status` izpiše po eno vrstico za vsak cilj: shrambo, njen zadnji zagon in rezultat, najnovejši posnetek stanja, rezultat zadnjega preverjanja in ali je čiščenje omogočeno. Najnovejši posnetek stanja je lahko od katerega koli repozitorija na stroju, zato še dva stolpca navajata posamezne repozitorije: `stopped` našteje tiste, katerih lastna varnostna kopija zamuja, `noBackup` pa tiste brez lastne varnostne kopije. Če se je varnostno kopiranje ustavilo, se ukaz konča z izhodno kodo 1. Če varnostna kopija manjka, se to ne zgodi, ker lahko urnik kakšen repozitorij namenoma izpusti. Shramba, o kateri uporabniški račun ne more poročati, je prikazana z `-`, preverjanje zamujenih zagonov pa poteka za vsako shrambo posebej.

## Kvota in čiščenje

Gostovane shrambe se štejejo v kvoto paketa po fizičnih edinstvenih shranjenih bajtih, ki jih pokaže `rdc backup usage`. Bajti shrambe S3 stranke se ne štejejo, metapodatki, ki se hranijo zanjo, pa se obračunavajo enako kot pri gostovani shrambi.

Shramba z izklopljenim čiščenjem ohrani vse objekte. Potečeni posnetki stanja niso več na voljo za obnovitev, shramba S3 pa raste, dokler isti ID ni znova registriran s ključi, ki smejo brisati.

## Povezane strani

- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Hramba varnostnih kopij in prostor](/sl/docs/backup-restore-retention)
- [Načrtovane varnostne kopije](/sl/docs/backup-restore-schedules)
