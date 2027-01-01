---
title: Executorens adgang og maskinpas
description: Sådan når personer og kommandotjenesten maskinerne, og sådan begrænser du de adresser, SSH-nøgler må forbinde fra
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: da
sourceHash: "2db6e84fc71217bb"
---

# Executorens adgang og maskinpas

Personer og kommandotjenesten når maskinerne med kortvarige pas, og en organisation kan begrænse, hvilke netværksadresser hver SSH-nøgle må forbinde fra. Udførelsesmodellen er beskrevet i [Proxy og executor](/da/docs/proxy-and-executor).

## Maskinpas

Et maskinpas er et SSH-certifikat, der gælder i cirka 8 timer og er signeret af en certifikatmyndighed, som organisationens administratorer råder over. Maskinerne stoler på certifikatmyndigheden, ikke på de enkelte nøgler. Et fjernet medlem mister adgangen til maskinerne, når passet udløber, eller straks, hvis nødafbrydelsen bruges.

## Registrer en værts identitet

Kommandotjenesten forbinder kun til maskiner med en registreret værtsnøgle. En ændret værtsnøgle afvises, indtil en administrator bekræfter den nye.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` viser scanningen uden at registrere den. Webkonsollen har det samme trin og viser fingeraftrykket til bekræftelse.

## Begræns kildeadresser

Konfigurationens sektion `access` indeholder de tilladte IPv4- og IPv6-intervaller for SSH-nøgler, angivet for hele konfigurationen, pr. nøgle eller pr. maskine. En maskine accepterer så kun en nøgle fra de adresser, dens executor forbinder fra.

1. Registrer en nøgle med den hostede executors intervaller:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   De to intervaller er observerede udgående intervaller for den hostede executor, ikke en offentliggjort liste, så de kan ændre sig.

2. Tildel nøglen til en maskine:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` og `--clear-ranges` justerer intervallerne for den maskine.

3. Se en forhåndsvisning, og skriv derefter adgangslinjerne til maskinen:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Læs de gældende linjer med `rdc machine access show <machine>`.

`machine setup` anvender adgangslinjerne igen, så en genopbygget maskine får sine begrænsninger tilbage.

## Afviste overførsler

| Fejl | Betydning | Gør dette |
|---|---|---|
| `ACCESS_LOCKOUT` | Overførslen ville låse den aktuelle SSH-session ude, fordi dens adresse ligger uden for intervallerne for den nøgle, der bruges. Intet skrives. | Føj den aktuelle adresse til intervallerne, eller kør overførslen fra en tilladt adresse |
| `ACCESS_FILE_CHANGED` | Filen er ændret på maskinen i mellemtiden. Intet blev anvendt. | Prøv overførslen igen |

## Relateret

- [Proxy og executor](/da/docs/proxy-and-executor)
- [Sikkerhedsmodel](/da/docs/security-model)
- [Webkonsol](/da/docs/web-console)
