---
title: "Diegimas savo serveriuose"
description: "Viena komanda įdiekite Rediacc paskyrų serverį operatoriaus valdomame įrenginyje ir nuolat jį atnaujinkite."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: lt
sourceHash: "1dd0a3795414c4d9"
---

# Diegimas savo serveriuose

Rediacc paskyrų serveris, žiniatinklio portalas ir CLI platinimas gali veikti kliento valdomoje infrastruktūroje. `rdc server install` atlieka visą darbą įrenginyje, pasiekiamame per SSH: įrenginio patikras, Rediacc agento sąranką, DNS, TLS, raktų generavimą, licencijavimą, paleidimą ir savininko paskyrą. Reikia registruotos paskyros (`rdc auth login`). Tada serveris pats tvarko savo licencijas neviršydamas plano ribų.

Kiekviena reikšmė turi savo parinktį. Terminale trūkstamos reikšmės paklausiama. Su `--yes` nieko neklausiama, o trūkstama reikšmė atmetama. Kiekvienas žingsnis įrašomas, todėl paleidus iš naujo tai, kas atlikta, praleidžiama.

## Diegimas

Įrenginys jau turi egzistuoti: serveris duomenų centre arba įrenginys vietiniame tinkle. Debesijos virtualiosios mašinos pirmiausia sukuriamos su `rdc machine provision`.

1. Diekite į sukonfigūruotą įrenginį arba užregistruokite naują pagal adresą:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` ir `--name` nustato SSH prievadą ir registruojamo įrenginio pavadinimą.

2. Sukurkite DNS įrašus, kuriuos išveda diegimas. Jis išvardija serverio domeno ir jo atsarginių kopijų duomenų saugyklos domeno (`--store-domain`) A ir AAAA įrašus ir laukia, kol abu bus randami. Į jokią zoną įrašai nerašomi. `--no-dns-wait` juos išveda ir tęsia, o tai tinka vietinio tinklo vardui.

3. Pasirinkite TLS būdą su `--tls`:

   | Būdas | Ko reikia |
   |---|---|
   | `letsencrypt` | Iš interneto pasiekiamo 443 prievado. Let's Encrypt gauna adresą, nurodytą su `--cert-email`, bet pranešimų apie galiojimo pabaigą nesiunčia. |
   | `cloudflare` | `--cf-token`, DNS-01 patikrai |
   | `byo` | `--tls-cert` ir `--tls-key` PEM sertifikatui, apimančiam abu domenus. `--tls-ca` nurodo CA, naudojamą būklės patikroje. |

4. Išsaugokite atkūrimo paketą. Terminale diegimas baigiasi jį vieną kartą išvesdamas: pasirašymo raktai ir objektų duomenų saugyklos prisijungimo duomenys. Jis niekada neįrašomas į žurnalus ir nėra `--output json` dalis. Bet kada įrašykite jį iš naujo:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` įrašo failą su tik savininkui skirtomis teisėmis. Be jos paketas išvedamas į stdout. `--bws-project <id>` taip pat nukopijuoja raktus į Bitwarden Secrets Manager projektą. Be jos raktai iš įrenginio išeina tik atkūrimo pakete.

Numatytasis serverio atvaizdas yra `ghcr.io/rediacc/server:latest`. `--image` pasirenka kitą nuorodą, `--image-file` nusiunčia `docker save` tar failą, o `--local-image` įrašo `--image` atvaizdą iš vietinio Docker ir jį nusiunčia. Su paskutiniais dviem įrenginiui nereikia prieigos prie registro.

## Būsenos tikrinimas

```bash
rdc server status accounts.example.com
```

Būsena parodo būklę, lygį, sertifikatą ir atvaizdą. `--machine` ir `--repo` nurodo tikslą, kai įrenginyje nėra domeno diegimo įrašo.

## Prieigos raktai ir konfigūracijų duomenų saugykla


[Konfigūracijų duomenų saugyklai](/lt/docs/config-storage) reikia prieigos raktų, o naršyklė susieja prieigos raktą su portalo domenu. Serveris abi reikšmes paima iš savo viešo adreso, todėl diegiant su `--domain` papildomo nustatymo nereikia. Du kintamieji serverio faile `secrets.env` jas pakeičia:

| Kintamasis | Reikšmė |
|---|---|
| `WEBAUTHN_ORIGIN` | Adresas, kuriuo žmonės atveria portalą, pavyzdžiui, `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Domenas, su kuriuo susiejami prieigos raktai: to adreso serverio vardas arba aukštesnis jo domenas |

Serveris nepasileidžia, jei pakeista reikšmė negali veikti, o žurnale nurodoma, kurią reikšmę taisyti. IP adresu arba per paprastą HTTP naršyklės prieigos raktų nesiūlo. Tada serveris veikia be konfigūracijų duomenų saugyklos ir žurnale nurodo kodėl.

Vėliau pakeitus domeną, esami prieigos raktai nebetinka naudoti. Nariai vėl prisijungia prie konfigūracijų duomenų saugyklos su savo atkūrimo rinkiniu ir prideda naują prieigos raktą.

## Atnaujinimas

| Dalis | Komanda |
|---|---|
| CLI | `rdc update` |
| Rediacc agentas įrenginyje | `rdc machine setup <machine>` |
| Serverio atvaizdas ir šablonas | `rdc server upgrade <domain>` |

`rdc server upgrade` atšakoja saugyklą kaip grįžimo tašką, įdeda naują atvaizdą, iš naujo pritaiko šabloną, kai įtaisytasis naujesnis, ir paleidžia iš naujo. Ji priima `--image`, `--image-file` ir `--local-image` kaip ir diegimas.

## Nuotolinis MCP galinis adresas


Serveris taip pat teikia [nuotolinį MCP galinį adresą](/lt/docs/ai-agents-mcp-remote) po `/mcp`, todėl agentas jungiasi prie `/mcp/g/<grantId>` paties serverio domene, o ne adresu `mcp.<region>.rediacc.cloud`. Čia veikia ta pati apdorojimo programa kaip debesijoje, su serverio duomenų baze ir tomis pačiomis ribomis: 60 kvietimų per minutę ir 5 vienu metu vykdomi kvietimai vienam leidimui.

Įrankių kvietimai vykdomi organizacijos valdomame demone, paleistame su `rdc serve --mode daemon` ir `REDIACC_TOKEN`, nustatytu į žetoną su sritimis `proxy:exec` ir `audit:write`, kurį sukūrė savininkas arba administratorius (žr. [Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor)). Serveris jį pasiekia per savo `EXECUTOR_URL` nustatymą arba per organizacijoje įrašytą vykdytojo URL, kai viena diegtis aptarnauja kelias organizacijas. URL turi būti HTTPS arba HTTP tik į vietinį (loopback) adresą, o įrašytas CA sertifikatas prisega demono sertifikatą. Organizacija be tinkamo demono gauna `EXECUTOR_NOT_MAPPED` arba `EXECUTOR_ENDPOINT_REFUSED`, o ne kitos organizacijos demoną. Komandai reikalinga licencija išduodama ją iškvietusio asmens vardu.

Skirtumai nuo debesijos:

- Užklausų kelyje nėra Cloudflare. Paslaptys, kurias debesija laiko kaip Worker paslaptis, yra aplinkos kintamieji arba konfigūracija serverio kompiuteryje, todėl prieiga prie to kompiuterio pakeičia Worker paslapčių ribą.
- Du užklausų pasirašymo raktai yra atsitiktiniai kiekvienam procesui. Paleidimo iš naujo metu vykstančio prisijungimo ar patvirtinimo paprašoma iš naujo.
- OAuth klientams, kurie registruojasi per metaduomenų dokumentą, reikia, kad serveris jį parsisiųstų, todėl kompiuteris be interneto prieigos jų užregistruoti negali. Agento „bearer“ žetonas vis tiek veikia.

## Susiję puslapiai

- [Licencijavimas savo serveriuose](/lt/docs/on-premise-licensing): delegavimo sertifikatai ir pratęsimas
- [Diegimas savo serveriuose: be interneto ir CLI](/lt/docs/on-premise-offline): diegimas izoliuotame tinkle ir CLI iš serverio
- [Licencijų grandinė ir delegavimas](/lt/docs/license-chain)
- [Laidų kanalai](/lt/docs/release-channels)
