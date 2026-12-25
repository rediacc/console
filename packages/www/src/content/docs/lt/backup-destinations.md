---
title: "Atsarginių kopijų paskirties vietos"
description: "Kiekvieną atsarginių kopijų strategiją nukreipkite į kelias duomenų saugyklas, atkurkite iš tos, kurioje yra geriausia momentinė kopija, ir matykite po vieną būsenos eilutę kiekvienai paskirties vietai."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: lt
sourceHash: "b01b885de3164b32"
---

# Atsarginių kopijų paskirties vietos

Atsarginių kopijų strategija gali rašyti į daugiau nei vieną duomenų saugyklą. Kiekviena paskirties vieta yra atskiras atkūrimo taškas su savo momentine kopija ir būsenos eilute, todėl vienos duomenų saugyklos triktis nepakenkia kitai. Visos duomenų saugyklos priklauso vienai paskyrai.

## Duomenų saugyklos

Kiekviena prenumerata turi duomenų saugyklą pavadinimu `home`, į kurią rašo paskirties vieta, kuriai duomenų saugykla nenurodyta. Galima užregistruoti dar dviejų rūšių duomenų saugyklas.

- `hosted-r2`: antras Rediacc debesijos regionas. Registruojant nurodomas ID ir regionas.
- `customer-s3`: talpykla (bucket) S3, RustFS ar bet kurioje su S3 suderinamoje paslaugoje. Registruojant nurodomas ID, HTTPS galinis adresas, talpykla, pasirašymo regionas (numatytasis `us-east-1`) ir viena S3 raktų pora (access key).

Įrenginys niekada nelaiko kliento talpyklos raktų, tik trumpalaikius vienos duomenų saugyklos URL.

Registracija yra paskyros API kvietimas, o ne `rdc` komanda: `POST /backups/stores` registruoja, `GET /backups/stores` išvardija, o `DELETE /backups/stores/<id>` nutraukia naudojimą. Pakeitimams reikia API žetono su sritimi `backup:manage`, kurį sukūrė dabartinis organizacijos savininkas arba administratorius, o sąrašui reikia `backup:read`. Kiekvienas pakeitimas įrašomas į auditą, ir nė viename sąraše slaptos reikšmės nerodomos.

Prieš priimdamas duomenų saugyklą, serveris ją patikrina. Duomenų saugyklos, kurios neužtikrina kontrolinių sumų tikrinimo, atmetamos, galinis adresas turi naudoti HTTPS per 443 prievadą ir negali būti vidiniame tinkle, o duomenų saugykla, kuri atsisako trinti, registruojama su išjungtu išvalymu. Registruojant jau esantį ID, pakeičiami jo prisijungimo duomenys. Duomenų saugyklos naudojimo negalima nutraukti, kol ją nurodo įjungta paskirties vieta, o `home` naudojimo nutraukti negalima.

Planas riboja duomenų saugyklų skaičių, įskaitant `home`: 1 su nemokama licencija, 2 plane Free, 3 plane Professional, 5 plane Business ir 10 plane Enterprise.

## Nurodykite paskirties vietos duomenų saugyklą

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` reikalauja `--destination`, o numatytoji reikšmė yra `home`. Dvi įjungtos vienos strategijos paskirties vietos negali nurodyti tos pačios duomenų saugyklos, o neregistruota duomenų saugykla atmetama pateikiant registruotų ID sąrašą.

Kiekvienas suplanuotas paleidimas padaro po vieną momentinę kopiją kiekvienai įjungtai paskirties vietai, jų aprašymo tvarka. Nepavykus vienai paskirties vietai, kita nepraleidžiama, o paleidimas vis tiek baigiasi nenuliniu kodu. `--replicate-from <storeId>` paverčia paskirties vietą replika, kurią paskyrų serveris pildo iš kitos duomenų saugyklos, todėl įrenginys į ją nieko neįkelia.

## Atkūrimas iš duomenų saugyklos

`backup restore`, `backup browse --at` ir `backup download --store` priima `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Be `--from` paskyrų serveris surikiuoja duomenų saugyklas, kuriose yra ši saugyklos linija: pirma ta, kurios naujausia momentinė kopija praėjo paskutinę patikrą. Komanda pradeda nuo jos ir pereina prie kitos, kai klaidos priežastis yra pati duomenų saugykla: serverio klaida, atmestas leidimas arba neatsakantis galinis adresas. Trūkstama, pasibaigusio galiojimo ar sugadinta momentinė kopija visur atrodo vienodai, todėl rodoma ta klaida. Su `--from` skaitoma tik ta duomenų saugykla. Jei rikiavimo perskaityti nepavyksta, naudojama `home`.

## Kiekvienos paskirties vietos būsena

`rdc backup status` išveda po vieną eilutę kiekvienai paskirties vietai: duomenų saugyklą, paskutinį paleidimą ir jo rezultatą, naujausią momentinę kopiją, paskutinės patikros rezultatą ir ar išvalymas įjungtas. Naujausia momentinė kopija gali būti bet kurios įrenginio saugyklos, todėl dar du stulpeliai įvardija atskiras saugyklas: `stopped` išvardija tas, kurių pačių atsarginė kopija vėluoja, o `noBackup` tas, kurios savo atsarginės kopijos neturi. Dėl sustojusio atsarginių kopijų darymo komanda baigiasi išėjimo kodu 1. Dėl trūkstamos kopijos taip nenutinka, nes tvarkaraštis gali sąmoningai neapimti kurios nors saugyklos. Duomenų saugykla, apie kurią paskyra negali pranešti, rodoma kaip `-`, o praleisto paleidimo patikra vykdoma kiekvienai duomenų saugyklai atskirai.

## Kvota ir išvalymas

Rediacc debesijos duomenų saugyklos įskaičiuojamos į plano kvotą pagal fiziškai unikalius saugomus baitus, kuriuos rodo `rdc backup usage`. Kliento talpyklos baitai neskaičiuojami, bet jai saugomi metaduomenys apskaitomi taip pat, kaip debesijos duomenų saugyklos.

Duomenų saugykla su išjungtu išvalymu išlaiko visus objektus. Pasibaigusio galiojimo momentinės kopijos nebesiūlomos atkurti, o talpykla auga, kol tas pats ID užregistruojamas iš naujo su raktais, leidžiančiais trinti.

## Susiję puslapiai

- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Atsarginių kopijų saugojimo trukmė ir vieta](/lt/docs/backup-restore-retention)
- [Atsarginės kopijos pagal tvarkaraštį](/lt/docs/backup-restore-schedules)
