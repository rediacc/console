---
title: "Licenskæde og delegering"
description: "Hvordan Rediacc gør det muligt at opdage manipulation med udstedte licenser, og hvordan delegeret signering virker i on-premise-udrulninger."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: da
sourceHash: "b022967ff67ec012"
---

# Licenskæde og delegering

Hver licens, en kontoserver udsteder, registreres i en hovedbog, hvor der kun kan tilføjes poster, og hver post er kryptografisk knyttet til den forrige. Manipulation, genafspilning og deling af licenser kan opdages på selve maskinen. On-premise-udrulninger udvider dette med et delegeringscertifikat, som lader en lokal server signere licenser inden for et abonnements grænser.

## Hvad kæden beskytter mod

- **Oversprungne eller ombyttede poster.** Sekvensnumrene er monotont stigende pr. abonnement.
- **Ændret historik.** Hver post er bundet til alle poster før den, så en ændring af en tidligere licens gør alle efterfølgende ugyldige.
- **Tilbagerulning af serveren.** Rediacc-agenten på hver server husker det højeste sekvensnummer, den har set for hvert repository, så en server, der går tilbage i tiden, afvises.

En maskine afviser en licens, der ikke består alle disse tjek, og melder årsagen. En fornyet validering af den allerede installerede licens accepteres, så repositories starter normalt hver gang.

## Hvad en maskine kontrollerer

| Tjek | En fejl betyder |
|---|---|
| Signaturen er gyldig | Licensen er forfalsket eller ændret |
| Sekvensnummeret er ikke lavere end det senest sete | Serveren har rullet kæden tilbage |
| Et gentaget sekvensnummer har samme kædehash | En forgrenet kæde har genbrugt et nummer |
| Kædehashen svarer til licensens indhold | En post i kæden er ændret |

Kun handlinger, der validerer på det fulde niveau, læser eller flytter den registrerede kædetilstand frem. At starte et repository flytter den aldrig. Se [Hvad hver handling kræver](/da/docs/subscription-licensing-operations).

## Sådan udstedes og fornyes en licens

Arbejdsstationen anmoder om en licens, mens den er logget ind, og serveren signerer den med det næste sekvensnummer. Fornyelsen kører fra maskinen, som ikke har nogen adgangsoplysninger til kontoen: den installerede licens er selv beviset for retten til fornyelse. En fornyelse bevarer repositoryets identitet og får nye gyldighedsperioder. En fornyelse afvises aldrig på grund af antallet af maskiner, mens en ny licens kan blive det. Se [Fornyelse af licenser på maskiner](/da/docs/subscription-licensing-renewal).

En fornyelse kan afvises med en af disse koder. En afvisning lader den installerede licens være urørt.

| Kode | Betydning |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Signaturen eller kædehashen svarer ikke til serverens registrering |
| `INVALID_LICENSE_PAYLOAD` | Licensen er forkert udformet |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Det vedhæftede delegeringscertifikat fejlede, er udløbet eller er tilbagekaldt |
| `LICENSE_IDENTITY_MISMATCH` | Maskinen er ikke den licenserede, og respitten på 40 dage er udløbet |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Abonnementet kræver opmærksomhed |
| `MACHINE_REMOVED` | Maskinen er fjernet fra kontoen. Se [Hvorfor en fornyelse afvises](/da/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Repositoryet hører til et andet abonnement |
| `LICENSE_RENEWAL_FAILED` | Enhver anden fejl |

## Delegering til on-premise
<!-- proof: delegated-key, one-active -->

En on-premise-server signerer licenser med sin egen nøgle, autoriseret af et delegeringscertifikat fra den overordnede kontoserver. Rediacc-agenten verificerer begge niveauer: certifikatet mod Rediacc og derefter licensen mod certifikatet. En maskine afviser en licens, der overskrider planen, repository-størrelsen eller det samlede antal udstedelser i certifikatet, eller som bruges, efter at certifikatet er udløbet. On-premise-serveren tæller selv maskiner og månedlige udstedelser. Hvert abonnement har ét aktivt certifikat, og kunderne administrerer det i portalen på **/account/delegation-certs**.

Gyldighed, planens standardværdier, håndhævelsen af kun ét aktivt certifikat og arbejdsgangen i portalen er beskrevet i [Delegeringscertifikater](/da/docs/license-chain-delegation). Fornyelse offline, opdagelse af forgrenede kæder og revision er beskrevet i [Fornyelse og revision uden netadgang](/da/docs/license-chain-air-gapped).

## Relateret

- [Delegeringscertifikater](/da/docs/license-chain-delegation)
- [Fornyelse og revision uden netadgang](/da/docs/license-chain-air-gapped)
- [On-premise-installation](/da/docs/on-premise)
- [Abonnement og licenser](/da/docs/subscription-licensing)
- [Udgivelseskanaler](/da/docs/release-channels)
