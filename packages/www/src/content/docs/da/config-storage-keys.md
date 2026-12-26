---
title: "Nøgler og gendannelse i konfigurationslageret"
description: "Oplåsningsnøgler, godkendelsesnøgler, gendannelsessættet, medlemmer og skift af organisationsnøglen"
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: da
sourceHash: "4b0fbbc67679a59f"
---

# Nøgler og gendannelse

Hvert medlem åbner konfigurationen med sine egne oplåsningsnøgler og godkender farlige kommandoer med en godkendelsesnøgle. Denne side handler om nøgletyperne, gendannelsessættet, administration af medlemmer og skift af organisationsnøglen. Opsætningen er beskrevet i [Konfigurationslager](/da/docs/config-storage).

## Nøgletyper

| Rolle | Hvilke adgangsnøgler | Hvad den gør |
|---|---|---|
| **Oplåsningsnøgle** | En adgangsnøgle, der frembringer en PRF-hemmelighed | Åbner konfigurationen |
| **Godkendelsesnøgle** | En hvilken som helst adgangsnøgle | Signerer godkendelser af farlige kommandoer |
| **Gendannelseskode** | `RC1-`-koden fra gendannelsessættet | Åbner konfigurationen, når der ikke er en oplåsningsnøgle ved hånden |

En organisation kan slå **Kræv adgangsnøgler** til på siden Boks. Så låser medlemmerne op med en adgangsnøgle, og gendannelseskoden er den eneste anden vej. Oplåsningsnøgler tilføjes og fjernes på siden Boks, uden at noget krypteres igen.

## Kompatibilitet for adgangsnøgler

| Udbyder | Oplåsningsnøgle | Godkendelsesnøgle |
|---|:---:|:---:|
| YubiKey og andre FIDO2-sikkerhedsnøgler | Ja | Ja |
| iCloud-nøglering (macOS 15+, iOS 18+) | Ja | Ja |
| Google Password Manager | Ja | Ja |
| 1Password, Dashlane | Ja | Ja |
| Bitwarden-udvidelsen | Nej | Ja |
| Windows Hello | Nej | Ja |

En computer uden en lokal PRF-godkender kan bruge en telefon: browseren viser en QR-kode, og telefonen godkender anmodningen. Hybrid PRF kræver iOS 18.4+ eller en aktuel Android.

## Gendannelsessæt

Hvert medlem får ved tilmeldingen et sæt med lagerets navn, kontoens e-mail, koden, en QR-kode med koden og trinene til gendannelse. Før tilmeldingen fortsætter, skal medlemmet indtaste kodens sidste 4 tegn eller scanne dens QR-kode som bevis på, at sættet er gemt. Når gendannelseskoden bliver brugt, får alle medlemmer af lageret besked, og medlemmet kan derefter beholde koden eller udskifte den.

## Sikring mod at blive låst ude

Serveren nægter at slette en oplåsningsnøgle, fjerne et medlem eller acceptere, at et medlem forlader lageret, hvis det ville efterlade færre end to nøgleindehavere og ingen gendannelseskode. Maskinhemmeligheder og agenttilladelser tæller ikke som nøgleindehavere. Mister den sidste nøgleindehaver alle oplåsningsnøgler og sættet, kan lageret ikke gendannes.

## Medlemmer

Administrer medlemmer på siden **Boksmedlemmer** i portalen.

1. **Tilføj.** Det nye medlem opretter et nøglepar i browseren, og en administrator forsegler organisationsnøglen til det i sin oplåste browser.
2. **Bekræft.** Før nøglen deles, læser medlemmet koden op fra sin egen skærm, under et opkald eller ansigt til ansigt, og administratoren indtaster den. Derefter læser administratoren bokskoden op, og medlemmet indtaster den, før nøglen åbnes. Portalen viser begge koder på siden med oplåsningsmetoder.
3. **Fjern.** Medlemmets nøgler og tokens slettes med det samme. Tofaktorgodkendelse og fornyet godkendelse er påkrævet.

## Skift organisationsnøglen

Brug siden Boks, eller kør:

```bash
rdc vault rotate-key
```

- Den nye nøgle går til hvert medlem, hvis kode administratoren har indtastet. Hver af dem indtaster bokskoden, som administratoren læser op, ved næste oplåsning. Alle andre inviteres igen.
- En administrator, der låser op med en adgangsnøgle, gemmer først et nyt gendannelsessæt. Det gamle virker, indtil skiftet er gennemført.
- Alle konfigurationer, deres historik og deres politik krypteres igen.
- Fjernede medlemmer får intet.
- Maskinhemmeligheder og agenttilladelser ophører og skal udstedes igen.

En organisation kan i stedet vælge **Inviter igen efter nøgleskift**: den nye nøgle går kun til administratoren, og alle andre medlemmer kommer med igen gennem en invitation.

## Relateret

- [Konfigurationslager](/da/docs/config-storage)
- [Sikkerheden i konfigurationslageret](/da/docs/config-storage-security)
- [Sikkerhedsmodel](/da/docs/security-model)
