---
title: System som stöds och gränser för kontrollpunkter
description: Operativsystem som stöds, krav på kärnan och begränsningar för kontrollpunkter och återställning.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: sv
sourceHash: "1915c8ae616f4a08"
---

# System som stöds och gränser för kontrollpunkter

Fjärrmaskiner måste köra ett av de CI-testade systemen nedan och en kärna i version **6.1 eller senare**. Installationen avvisar äldre kärnor med ett tydligt fel. Listan stämmer med [Systemkrav](/sv/docs/requirements).

## Operativsystem som stöds

| OS | Lägsta version | Standardkärna |
|---|---|---|
| Ubuntu | 24.04 LTS (rekommenderas) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Kärna 6.1 ger förbättringar för lagring som är viktiga för stora datalager, och den krävs för nätverksisoleringen som skiljer repositoryn åt. Rocky Linux 10 och RHEL 10 stöds inte, eftersom deras standardkärna levereras utan en lagringsmodul som Rediacc behöver. Oracle Linux 10 fungerar eftersom dess Unbreakable Enterprise Kernel innehåller den.

Alla fem systemen har de kärnfunktioner som Rediacc behöver, bland annat cgroups v2. Landlock krävs: Rediacc nekar skal och överföringar med repositorynycklar när sandlådekontrollen inte rapporterar att det finns. Fyra system har Landlock aktiverat som standard. På Oracle Linux 10 måste det läggas till i startlistan `lsm=`. Se [Systemkrav](/sv/docs/requirements).

## Gränser för kontrollpunkter och återställning

Livemigrering med CRIU har följande begränsningar:

- **Opt-in.** Bara containrar med etiketten `rediacc.checkpoint=true` får en kontrollpunkt. Databaser och tillståndslösa tjänster startar om från början vid återställning.
- **Kärna.** Linux 6.1 eller senare på båda maskinerna.
- **Värdnätverk.** Det går inte att skapa en kontrollpunkt för containrar med anpassade nätverkskonfigurationer.
- **Minne.** Kontrollpunkten är lika stor som processens minne i RAM. En process som cachar 4 GB ger en kontrollpunkt på 4 GB.
- **TCP-anslutningar.** Aktiva anslutningar bevaras inte. Den återställda processen ser stängda socketar och måste ansluta på nytt.
- **Fork i drift på samma maskin.** `rdc repo fork <name> --tag <tag> --checkpoint` följt av `rdc repo up` fungerar medan originalet körs. Återställda processer styrs om från originalets adresser till forkens egna, och den första återanvändningen av en återställd TCP-anslutning misslyckas ändå.

## Relaterat

- [Systemkrav](/sv/docs/requirements)
- [Gränser och kvoter](/sv/docs/limits)
