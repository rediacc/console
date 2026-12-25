---
title: Exekverarens åtkomst och maskinpass
description: Hur människor och kommandotjänsten når maskiner, och hur du begränsar de adresser som SSH-nycklar får ansluta från
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: sv
sourceHash: "2db6e84fc71217bb"
---

# Exekverarens åtkomst och maskinpass

Människor och kommandotjänsten når maskiner med kortlivade pass, och en organisation kan begränsa vilka nätverksadresser varje SSH-nyckel får ansluta från. Körningsmodellen beskrivs i [Proxy och exekverare](/sv/docs/proxy-and-executor).

## Maskinpass

Ett maskinpass är ett SSH-certifikat som gäller i ungefär 8 timmar och är signerat av en utfärdare som organisationens administratörer innehar. Maskinerna litar på utfärdaren, inte på enskilda nycklar. En borttagen medlem förlorar åtkomsten till maskinerna när passet går ut, eller direkt genom nödavstängningen.

## Registrera en värdidentitet

Kommandotjänsten ansluter bara till maskiner med en registrerad värdnyckel. En ändrad värdnyckel avvisas tills en administratör bekräftar den nya.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` visar skanningen utan att registrera den. Webbkonsolen erbjuder samma steg och visar fingeravtrycket för bekräftelse.

## Begränsa källadresser

Konfigurationens avsnitt `access` innehåller tillåtna IPv4- och IPv6-intervall för SSH-nycklar, som sätts för hela konfigurationen, per nyckel eller per maskin. En maskin godtar då en nyckel bara från de adresser som dess exekverare ansluter från.

1. Registrera en nyckel med intervallen för exekveraren hos Rediacc:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   De två intervallen är observerade utgående intervall för exekveraren hos Rediacc, inte en publicerad lista, så de kan ändras.

2. Tilldela nyckeln till en maskin:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` och `--clear-ranges` justerar intervallen för den maskinen.

3. Förhandsgranska och skriv sedan åtkomstraderna till maskinen:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Läs de rader som gäller med `rdc machine access show <machine>`.

`machine setup` skriver åtkomstraderna på nytt, så en ominstallerad maskin får tillbaka sina begränsningar.

## Avvisade överföringar

| Fel | Betydelse | Åtgärd |
|---|---|---|
| `ACCESS_LOCKOUT` | Överföringen skulle stänga ute den pågående SSH-sessionen, eftersom dess adress ligger utanför intervallen för den nyckel som används. Ingenting skrivs. | Lägg till den aktuella adressen i intervallen, eller överför från en tillåten adress |
| `ACCESS_FILE_CHANGED` | Filen ändrades på maskinen under tiden. Ingenting tillämpades. | Försök överföra igen |

## Relaterat

- [Proxy och exekverare](/sv/docs/proxy-and-executor)
- [Säkerhetsmodell](/sv/docs/security-model)
- [Webbkonsolen](/sv/docs/web-console)
