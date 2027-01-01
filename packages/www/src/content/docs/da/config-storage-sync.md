---
title: Tilmelding til og synkronisering med konfigurationslageret
description: "Forbind CLI'en til konfigurationslageret, også på en server uden browser (med en maskinhemmelighed), læs offline og gendan versioner."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: da
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Tilmelding og synkronisering

`rdc vault enable` forbinder den aktive CLI-konfiguration til det krypterede lager. Når den er forbundet, synkroniseres konfigurationen ved hver kommando, læsning virker offline, og gamle versioner kan gendannes.

## Forbind CLI'en

1. Log ind med `rdc auth login`.
2. Kør `rdc vault enable`. CLI'en udskriver et link og en **parringskode** som `7KQ2-M9XD-P4RT`.
3. Åbn linket i en browser, der er logget ind på samme konto, og indtast parringskoden fra terminalen.
4. Lås op med en oplåsningsnøgle.
5. CLI'en gemmer sin enhedsnøgle i operativsystemets nøglering og melder, at det lykkedes.

Anmodningen udløber efter 10 minutter, og Ctrl+C annullerer den. CLI'en og browseren taler aldrig direkte sammen, så det virker på en server uden browser, i WSL med browseren på Windows eller med en telefon. Et link, der er blevet byttet ud, består ikke sammenligningen af parringskoden, og intet frigives.

Når lageret er tomt, fylder kommandoen det med den lokale konfiguration og henter den tilbage igen som bevis på, at det virker begge veje. Når serverkopien stadig er tom, f.eks. efter den første opsætning i portalen, tilbyder CLI'en at uploade den lokale konfiguration til den. Når lageret allerede har indhold, afstemmer kommandoen konfigurationen med det og afbryder ved en reel uoverensstemmelse, medmindre `--force` er angivet. `--config-id <id>` knytter sig til en eksisterende konfiguration.

## Maskiner uden skærm

En server eller en CI-runner uden browser tilmeldes med en maskinhemmelighed.

1. Opret hemmeligheden på siden **Maskinhemmeligheder**, mens lageret er låst op. Hemmeligheden, der begynder med `RM1-`, vises én gang sammen med sit id og gælder for det team, der er valgt i portalen.
2. Opret et API-token med rettigheden `config:enroll` for det samme team. Et token fra et andet team kan ikke tilmelde hemmeligheden.
3. Tilmeld:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Hemmeligheden hentes fra `REDIACC_MACHINE_SECRET`, ellers fra standardinput, ellers fra en skjult prompt, og den er aldrig et argument på kommandolinjen. En maskinhemmelighed handler på vegne af det medlem, der oprettede den. Når den tilbagekaldes, stopper nye tilmeldinger, og dens tokens ophører.

## Læsning og skrivning offline

- **Læsning virker offline** fra en krypteret cache, med en advarsel om forældede data, der nævner den gemte version og tidspunktet.
- **Skrivning kræver serveren** og afvises, hvis serveren ikke kan nås. En kommando, der lykkedes, betyder, at ændringen ligger på serveren.
- **Samtidige redigeringer** fra to maskiner flettes ved at hente, afspille og sende igen, så en redigering, der sker et andet sted på samme tid, ikke overskrives.
- **En lokal konfiguration** uden en `remote`-blok virker helt offline.

## Forseglet lokal cache

En konfiguration med fjernlager slået til er som standard forseglet på disken. Hver hemmelighed i cachefilen gemmes som krypteret tekst under en tilfældig nøgle, der ligger i operativsystemets nøglering (Secret Service, Keychain, DPAPI eller Linux-kernens nøglering). Offentlige felter som navne på maskiner og repositories kan stadig læses, så det kræver ingen nøgle at vise dem.

- **Forseglingen sker ved næste skrivning.** En eksisterende konfiguration med fjernlager forsegles, næste gang den gemmes, også ved en opdatering af cachen, og dens `.bak`-kopi overskrives med de forseglede byte. En lokal konfiguration forsegles ikke på denne måde.
- **Valgfri hovedadgangskode.** `rdc config master-password set` føjer en adgangskode oven på nøglen i nøgleringen, og `change` og `remove` administrerer den. Adgangskoden læses fra en prompt eller fra `--password-file`, aldrig fra et flag med en værdi.
- **Fravalg.** `rdc config seal off` holder en konfiguration uforseglet, `rdc config seal on` forsegler den igen, og `rdc config seal status` viser tilstanden.
- **Hvis nøglen i nøgleringen går tabt**, for eksempel efter en genstart, der tømmer Linux-kernens nøglering, henter CLI'en konfigurationen fra lageret igen, forsegler den under en ny nøgle og skriver én meddelelse. Offline kan du stadig få vist lister, og læsning af en hemmelighed beder om `rdc vault refresh`. Det gemte API-token kan ikke læses, efter at en nøgle er gået tabt, så kør `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` slår forseglingen fra.** Nøglen ville ligge i klartekst ved siden af konfigurationen, så skrivninger fortsætter uforseglet med en meddelelse, og `rdc config seal on` mislykkes.
- **Når lageret slås fra** med `rdc vault disable` eller `--local`, fjernes forseglingen af konfigurationen, og posten i nøgleringen slettes.

## Hvad der synkroniseres

Alt i en konfiguration synkroniseres, undtagen disse felter, der kun hører til enheden: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` og `account.e2ePublicKey`.

## Versioner og gendannelse

Serveren beholder de seneste 50 versioner af hver konfiguration.

```bash
rdc vault versions
rdc vault restore <version>
```

En gendannelse udgiver det gamle indhold som en ny version oven på den aktuelle, og hver enhed modtager det ved sin næste hentning. `rdc vault status` viser forbindelsen, og `rdc vault disable` afbryder den.

## Relateret

- [Konfigurationslager](/da/docs/config-storage)
- [Nøgler og gendannelse](/da/docs/config-storage-keys)
- [Konfigurationens opbygning](/da/docs/architecture-config)
