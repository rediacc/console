---
title: Registrering och synkronisering i konfigurationslagringen
description: "Anslut CLI:t till konfigurationslagringen, även på en server utan webbläsare (med en maskinhemlighet), läs offline och återställ versioner."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: sv
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Registrering och synkronisering

`rdc vault enable` ansluter CLI:ts aktiva konfiguration till det krypterade lagret. När den är ansluten synkroniseras konfigurationen vid varje kommando, läsning fungerar offline och gamla versioner kan återställas.

## Anslut CLI:t

1. Logga in med `rdc auth login`.
2. Kör `rdc vault enable`. CLI:t skriver ut en länk och en **parkopplingskod** som `7KQ2-M9XD-P4RT`.
3. Öppna länken i en webbläsare som är inloggad på samma konto och skriv in parkopplingskoden från terminalen.
4. Lås upp med en upplåsningsnyckel.
5. CLI:t sparar sin enhetsnyckel i operativsystemets nyckelring och meddelar att det lyckades.

Begäran går ut efter 10 minuter, och Ctrl+C avbryter den. CLI:t och webbläsaren pratar aldrig direkt med varandra, så detta fungerar på en server utan webbläsare, i WSL med webbläsaren i Windows eller med en telefon. En utbytt länk klarar inte jämförelsen av parkopplingskoden, och ingenting lämnas ut.

När lagret är tomt fylls det vid aktiveringen från den lokala konfigurationen, som sedan hämtas tillbaka för att visa att hela vägen fungerar. När serverkopian fortfarande är tom, till exempel efter den första konfigureringen i portalen, erbjuder CLI:t att ladda upp den lokala konfigurationen till den. När lagret redan har innehåll stämmer aktiveringen av mot det och avbryter vid en verklig avvikelse, om inte `--force` anges. `--config-id <id>` ansluter till en befintlig konfiguration.

## Maskiner utan skärm

En server eller CI-runner utan webbläsare registrerar sig med en maskinhemlighet.

1. Skapa hemligheten på sidan **Maskinhemligheter** medan lagret är upplåst. `RM1-`-hemligheten visas en gång tillsammans med sitt id och gäller det team som är valt i portalen.
2. Skapa en API-token med behörigheten `config:enroll` för samma team. En token från ett annat team kan inte registrera hemligheten.
3. Registrera:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Hemligheten läses från `REDIACC_MACHINE_SECRET`, annars från stdin, annars via en dold inmatning, och är aldrig ett argument på kommandoraden. En maskinhemlighet agerar som medlemmen som skapade den. Om den återkallas stoppas nya registreringar, och dess tokens slutar gälla.

## Läsning och skrivning offline

- **Läsning fungerar offline** från en krypterad cache, med en varning om inaktuella data som anger den cachade versionen och tidpunkten.
- **Skrivning kräver servern** och nekas annars. Ett kommando som lyckades betyder att ändringen finns på servern.
- **Samtidiga redigeringar** från två maskiner slås ihop genom pull, omspelning och push, så en redigering som görs samtidigt någon annanstans skrivs inte över.
- **En lokal konfiguration** utan blocket `remote` fungerar helt offline.

## Förseglad lokal cache

En konfiguration med fjärranslutning förseglas på disk som standard. Varje hemlighet i cachefilen sparas som chiffertext under en slumpmässig nyckel i operativsystemets nyckelring (Secret Service, Keychain, DPAPI eller Linuxkärnans nyckelring). Publika fält som namn på maskiner och repositoryn går att läsa, så att lista dem kräver ingen nyckel.

- **Förseglingen sker vid nästa skrivning.** En befintlig konfiguration med fjärranslutning förseglas nästa gång den sparas, även när cachen uppdateras, och `.bak`-kopian skrivs över med det förseglade innehållet. En lokal konfiguration förseglas inte så här.
- **Valfritt huvudlösenord.** `rdc config master-password set` lägger till ett lösenord utöver nyckelringens nyckel, och `change` och `remove` hanterar det. Lösenordet läses från en fråga eller från `--password-file`, aldrig från en flagga med värde.
- **Välja bort.** `rdc config seal off` håller en konfiguration oförseglad, `rdc config seal on` förseglar den igen och `rdc config seal status` visar läget.
- **Om nyckeln i nyckelringen går förlorad**, till exempel efter en omstart som tömmer Linuxkärnans nyckelring, hämtar CLI:t konfigurationen från lagret igen, förseglar den under en ny nyckel och skriver ut ett meddelande. Offline går det fortfarande att lista, men den som vill läsa en hemlighet uppmanas att köra `rdc vault refresh`. Den sparade API-tokenen kan inte läsas efter att nyckeln har gått förlorad, så kör `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` stänger av förseglingen.** Nyckeln skulle ligga i klartext bredvid konfigurationen, så skrivningarna fortsätter oförseglade med ett meddelande, och `rdc config seal on` misslyckas.
- **Att stänga av lagret** med `rdc vault disable` eller `--local` tar bort förseglingen av konfigurationen och posten i nyckelringen.

## Vad som synkroniseras

Allt i en konfiguration synkroniseras, utom de här fälten som bara gäller enheten: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` och `account.e2ePublicKey`.

## Versioner och återställning

Servern sparar de senaste 50 versionerna av varje konfiguration.

```bash
rdc vault versions
rdc vault restore <version>
```

En återställning publicerar det gamla innehållet som en ny version ovanpå den aktuella, och varje enhet får den vid nästa pull. `rdc vault status` visar anslutningen och `rdc vault disable` kopplar från.

## Relaterat

- [Konfigurationslagring](/sv/docs/config-storage)
- [Nycklar och återställning](/sv/docs/config-storage-keys)
- [Konfigurationens struktur](/sv/docs/architecture-config)
