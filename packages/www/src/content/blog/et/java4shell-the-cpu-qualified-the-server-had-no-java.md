---
title: "Java4Shell: protsessor sobis, serveris polnud Javat. Kontrolli avatust enne paikamist."
description: "CVE-2026-114938 vajab AVX-512 VBMI protsessorit ja mõjutatud JDK-d. Iga eeltingimuse kontrollimine muutis südaöise hädaolukorra ainult lugemist nõudvaks kontrolliks, kus polnud midagi paigata ega forkida."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - java
  - docker
  - case-study
featured: true
language: et
audience: "Meeskonnad, kes käitavad konteinereid oma serverites ja sorteerivad kriitilisi CVE-sid ajasurve all"
readerProblem: "Kriitiline turvateade, mille esimene eeltingimus klapib, näeb välja nagu hädaolukord, ja kõige öösel paikamine kannab omaette riski."
benefit: "Kontrolli enne millegi muutmist iga eeltingimust, nii et meeskond paikab seda, mis on avatud, ja jätab ülejäänu rahule."
proofSource:
  - packages/www/src/content/blog/en/java4shell-the-cpu-qualified-the-server-had-no-java.md
  - packages/www/src/content/docs/en/security-advisories.md
sourceHash: "8669c8d4cf9a06e1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Lühidalt.** Kui saabub kriitiline CVE, kipub vastuse otsustama esimene eeltingimus, mis klapib, ja meeskond leiab end keset ööd paikamast. Java4Shelli puhul sobis meie serveri protsessor, aga kõigi 43 töötava konteineri kontroll ei leidnud ühtegi Javat, seega oli õige vastus jätta tootmine muutmata.
>
> - Protsessori kontroll ütles **avatud**.
> - Käituskeskkonna kontroll leidis **43 konteinerist 0 Java käituskeskkonda**, mida kinnitas kontrollkatse, mis leidis just selle, mida pidi.
> - Kuna serveris polnud midagi haavatavat, polnud **midagi paigata ega midagi forkida**.

## Probleem

17. novembril avaldasid teadlased **Java4Shelli** (CVE-2026-114938) ning Oracle ja OpenJDK väljastasid parandused samal päeval. Viga on kuhjamälu piiridest väljas kirjutamine OpenJDK JIT-kompileeritud Base64 dekooderis. Kontota kaugründaja saab selle muuta mälurikkumiseks ja sobivas rakenduses koodi käivitamiseks.

Sorteerimiseks olulised üksikasjad:

- **Mõjutatud:** OpenJDK 17.0.6 ja uuemad, 21, 25 ja 27, enne parandusega järke. Standardne Java 8 ja Java 11 ei ole mõjutatud.
- **Parandatud:** 17.0.21.1, 21.0.13.1, 25.0.5.1 ja 27.0.1.1. Käituskeskkond, mis teatab `17.0.21` ilma `.1`-ta, on endiselt haavatav.
- **Eeltingimused:** x86-64 protsessor AVX-512 VBMI-ga, JIT, mis on dekoodri juba kompileerinud, ja rakenduse tee, mis dekodeerib Base64 usaldamatust sisendist. ARM ei ole mõjutatud.
- **Skoor:** 9,2 CVSS 4.0 järgi. Kontseptsioonitõend on avalik.
- **Leevendus:** käivita JVM võtmega `-XX:-UseBASE64Intrinsics`.

Riistvaraline eeltingimus on kõige lihtsam kontrollida ja kõige ahvatlevam sinna pidama jääda. Kui protsessor sobib, on esimene tung „paigata täna öösel kogu Java", ja kiirustades tehtud öine uuendus on omaette risk.

## Mis muutub

- **Iga eeltingimus kontrollitakse.** Ahel katkeb esimese lüli juures, mis ei klapi, mitte esimese juures, mis klapib.
- **Tühi tulemus saab kontrolli.** Kontrolli, mis ei leia midagi, usaldatakse alles siis, kui sama kontroll leiab midagi, mida ta peab leidma.
- **Tootmine muutub ainult siis, kui midagi on avatud.** Kui haavatav komponent puudub, jääb töö ainult lugemiseks. Fork on turvasamm enne muudatust; kui muudatust pole, pole ka midagi forkida.

## Kuidas see välja näeb

![The three preconditions: the CPU qualifies, the JDK check fails, so the input path is never reached](/img/blog-java4shell-preconditions.svg)

### 1. Kas protsessor sobib?

```bash
rdc term connect my-server -c "lscpu | grep -o -w -E 'avx512f|avx512bw|avx512vbmi|bmi2' | sort -u"
# avx512bw avx512f avx512vbmi bmi2
```

Kõik neli lippu. Ainult selle kontrolli põhjal näis server avatud.

### 2. Kas on üldse Javat, mida paigata?

Teine lüli on mõjutatud JDK. Iga hoidla konteineritelt küsiti, üks hoidla korraga, käsuga `rdc term connect <repo>`:

```bash
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -c 'command -v java && java -version 2>&1 | head -1
    find / -xdev -name libjvm.so 2>/dev/null | head -2'
done
```

`libjvm.so` otsing tabab JVM-id, mis on pakitud rakenduse kausta ja ei ole `PATH`-is, sest nii tarnivad mõned tooted oma JDK-d. Tulemus oli kõigis 43 töötavas konteineris tühi. Ka hostis polnud Javat ja peatatud hoidlates polnud Java tõmmiseid.

### 3. Tõesta tühi tulemus

Sama tsükkel käivitati uuesti, otsides `python3`, mis teadaolevalt mõnes konteineris oli. See leidis Pythoni kõikjal, kus pidi. Kontroll töötab; serveris lihtsalt polnud Javat.

### 4. Meeskondadele, kes Javat käitavad: kinnitatud ja ujuvad sildid

![Pinned versus floating: the pinned Elasticsearch image kept a 2023 JDK, the floating tags were rebuilt with the fix](/img/blog-java4shell-pinned-vs-floating.svg)

Avalikud tõmmised näitavad, miks silt on oluline. Kolm päeva pärast parandust olid ujuvate põhiversioonisiltidega tõmmised (`cassandra:5.0`, `neo4j:5-community`, `solr:9-slim`) parandatud JDK-dega uuesti ehitatud. Täpselt kinnitatud silt nagu `elasticsearch:8.11.0` kannab endiselt JDK 21.0.1, millega see 2023. aasta novembris ehitati, ja ükski selle sildi uuesti ehitamine seda ei muuda.

Täpsed kinnitused jäävad õigeks rakenduste puhul, mida meeskond teadlikult uuendab, sest need teevad töötava versiooni nähtavaks. Reegel vajab aga teist poolt: iga kinnitus vajab häiret, mis annab märku, kui see maha jääb.

Kuni kinnitatud toote jaoks parandatud väljalase puudub, on JVM-lipp ametlik leevendus. Elasticsearchi puhul on see üks sõna rohkem `ES_JAVA_OPTS`-is:

```yaml
environment:
  - "ES_JAVA_OPTS=-Xms${ES_HEAP_SIZE} -Xmx${ES_HEAP_SIZE} -XX:-UseBASE64Intrinsics"
```

![What the flag changes: the JIT keeps the plain Java decoder instead of the AVX-512 intrinsic](/img/blog-java4shell-intrinsic-flag.svg)

Lipp compose-failis on väide, kuni töötav JVM seda kinnitab. Nende valikutega käivitatud sõlm loetles lipu oma JVM-argumentide seas:

```bash
curl -s localhost:9200/_nodes/jvm | jq '.nodes[].jvm.input_arguments | map(select(test("BASE64")))'
# ["-XX:-UseBASE64Intrinsics"]
```

## Tõendid

Mõõdetud meie enda tootmisserveris 20. novembril:

| Kontroll | Tulemus |
|---|---|
| Vea jaoks vajalikud protsessori lipud | 4 / 4 olemas |
| Kontrollitud töötavad konteinerid | 43 |
| Leitud Java käituskeskkonnad | 0 |
| Kontrollkatse `python3` jaoks | Leiti, kus oodatud |
| Tootmises tehtud muudatused | Puuduvad |

Tööd juhtis AI agent (Claude Code) `rdc` kaudu, ligipääsuga, mille operaator andis enne seansi algust. Iga samm serveris oli lugemine.

## Piirid

- **Selles serveris polnud Javat; teistes on.** Tulemus kehtib kontrollitud serveri kohta. Java töökoormustega meeskond vajab paika või leevenduslippu.
- **Kontroll näeb ainult seda, mida otsib.** Ülaltoodud kontrollid katavad `java` `PATH`-is ja kaasapakitud `libjvm.so` failid. Teise nimega käituskeskkond vajab oma otsingut.
- **Leevendus on ajutine.** Eemalda lipp, kui tarnija parandatud väljalase on juurutatud.
- **Alternatiiv `-XX:UseAVX=2` on laiem.** See lülitab välja kõik AVX-512 kiirendused ja ARM-i JVM keeldub sellega käivitumast, mistõttu kitsam lipp on parem vaikevalik.

## Järgmine samm

Rediacc teeb sellist avatuse kontrolli meeskonna ja hoidla kaupa; [turvateadete juhend](/et/docs/security-advisories) näitab, kuidas juhtum liigub turvateatest otsuseni.
