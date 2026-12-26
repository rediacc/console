---
title: Käitaja ligipääs ja masinapääsmed
description: Kuidas inimesed ja käsuteenus masinatele ligi pääsevad ning kuidas piirata aadresse, kust SSH-võtmed tohivad ühenduda
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: et
sourceHash: "2db6e84fc71217bb"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Käitaja ligipääs ja masinapääsmed

Inimesed ja käsuteenus pääsevad masinatele ligi lühiajaliste pääsmetega ning organisatsioon saab piirata võrguaadresse, kust iga SSH-võti tohib ühenduda. Täitmismudeli kohta vaata [Proxy ja käitaja](/et/docs/proxy-and-executor).

## Masinapääsmed

Masinapääse on SSH-sertifikaat, mis kehtib umbes 8 tundi ja mille allkirjastab autoriteet, mida organisatsiooni administraatorid hoiavad. Masinad usaldavad autoriteeti, mitte üksikuid võtmeid. Eemaldatud liige kaotab masinale ligipääsu pääsme aegumisel või kohe hädakatkestuse kaudu.

## Hostiidentiteedi salvestamine

Käsuteenus ühendub ainult masinatega, millel on salvestatud hostivõti. Muutunud hostivõtmest keeldutakse, kuni administraator uue kinnitab.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` näitab skannimist seda salvestamata. Veebikonsool pakub sama sammu ja näitab kinnitamiseks sõrmejälge.

## Lähteaadresside piiramine

Seadistuse jaotis `access` hoiab SSH-võtmete lubatud IPv4 ja IPv6 vahemikke, mis seatakse kogu seadistusele, võtme või masina kaupa. Masin aktsepteerib siis võtit ainult aadressidelt, kust tema käitaja ühendub.

1. Registreeri võti hostitud käitaja vahemikega:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Need kaks vahemikku on hostitud käitaja vaadeldud väljuvad vahemikud, mitte avaldatud loend, seega võivad need muutuda.

2. Määra võti masinale:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` ja `--clear-ranges` kohandavad selle masina vahemikke.

3. Vaata eelvaates ja seejärel kirjuta pääsurealised masinasse:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Loe kehtivaid ridu käsuga `rdc machine access show <machine>`.

`machine setup` rakendab pääsurealised uuesti, nii et uuesti ehitatud masin saab oma piirangud tagasi.

## Tagasi lükatud pushid

| Viga | Tähendus | Tegevus |
|---|---|---|
| `ACCESS_LOCKOUT` | Push lukustaks välja praeguse SSH-seansi, sest selle aadress on kasutatava võtme vahemikest väljas. Midagi ei kirjutata. | Lisa praegune aadress vahemikesse või tee push lubatud aadressilt |
| `ACCESS_FILE_CHANGED` | Fail muutus vahepeal masinas. Midagi ei rakendatud. | Korda pushi |

## Seotud

- [Proxy ja käitaja](/et/docs/proxy-and-executor)
- [Turvamudel](/et/docs/security-model)
- [Veebikonsool](/et/docs/web-console)
