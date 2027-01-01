---
title: Detaljer om kørsler i portalen
description: Siden for én kørsel med status, hvem der kørte den, varighed, trin og output samt knapperne Kør igen og Kør nu.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: da
sourceHash: "774576272a299b44"
---

# Detaljer om kørsler i portalen

Hver gemt kørsel har en side på **/account/console/runs/:runId**, som nås fra linket **Detaljer om kørslen** på en række i [Kørsler](/da/docs/portal-runs). Titlen lyder ”kommando på maskine” med kørslens id i lille skrift nedenunder.

## Låst konfiguration

Outputtet fra en kørsel er krypteret med organisationens konfigurationsnøgle. Mens konfigurationen er låst, viser siden kun en lås og **Lås op for at se denne kørsel** med dialogen til oplåsning. Intet om kørslen læses eller vises, før konfigurationen er låst op, for selv kommandoen og statussen ville afsløre, hvad der er kørt.

## Fakta

Når der er låst op, viser siden:

- **Status** som tekst og mærkat.
- **Kørt af**, den indloggede bruger eller en kollega fra teamet.
- **Startet** i browserens lokale tid.
- **Varighed**, eller **I gang**, mens kørslen stadig er i gang.
- **Fejlkode** ved en mislykket kørsel.

Under fakta står kortet for kørslen. Chatten og siden for en kommando viser en kørsel med det samme kort.

## Resultat og output

Kortet har to faner:

- **Kørsel** viser trinnene, med tiden for hvert trin, der har rapporteret den, og resultatet. En mislykket kørsel fortæller hvorfor, og hvad den har efterladt.
- **Output** viser teksten, som den blev udskrevet, højst de sidste 8 KB. **Kopiér** lægger den i udklipsholderen, og knappen hedder **Kopiér (delvist)**, når outputtet var længere.

Det gemte output fra en kommando, som assistenten har kørt, åbnes med et enkelt tryk på **Vis outputtet**, da det kan indeholde værdier, der var skjult for assistenten. En kørsel, der intet udskrev, viser **Der blev ikke registreret noget output.** Output, som den aktuelle nøgle ikke kan åbne, viser **Outputtet kunne ikke åbnes.**

## Et job, der fortsætter

En frakoblet kørsel, der stadig er i gang, følger sit job på maskinen, og trinnene vises i kortet, efterhånden som de kommer. En afsluttet kørsel spørger aldrig executoren, så en maskine, der ikke længere kender jobbet, kan ikke gøre et gemt svar til en fejl.

## Kør igen og Kør nu

**Kør igen** skriver den gemte kommandolinje i assistentens tekstfelt og kører intet, så alle normale kontroller stadig gælder, når der trykkes på Enter. Valgmuligheder, som maskeringen af hemmeligheder har fjernet, efterlades tomme og nævnes under **Indtast igen**, og valgmuligheder, som denne version ikke længere har, fjernes og nævnes. Knappen venter, indtil kørslen har svaret, og den er deaktiveret med begrundelse, når kommandoen ikke længere findes.

**Kør nu** vises kun for den, der startede kørslen, og kun for en kommando, der ikke er destruktiv og ikke havde noget maskeret argument. Ét klik sender de gemte argumenter og åbner den nye kørsels side. En kørsel, som assistenten har startet, tilbyder i stedet **Åbn samtalen**.

## Kørsler, der ikke er tilgængelige

En kørsel, der er slettet efter 30 dage, aldrig har eksisteret eller hører til et team, som den, der ser siden, ikke kan se, får én neutral side: **Denne kørsel er ikke tilgængelig. Kørsler gemmes i 30 dage.** med linket **Tilbage til Kørsler**. Svaret er det samme i alle tilfælde, så det afslører intet om andre teams' kørsler. En læsning, der fejler af en anden grund, viser en sætning og **Genindlæs**, som kun læser igen.
