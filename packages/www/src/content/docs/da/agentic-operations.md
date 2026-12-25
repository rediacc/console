---
title: Agentisk drift
description: Fund, teamets babysitter, automatiserede chats, stak-labels og Del feedback i Rediaccs webportal.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: da
sourceHash: "65ce84b8bfcd76de"
---

Agentisk drift gør problemer på et teams maskiner til arbejde, som teamet kan se og handle på. Hvert problem, som kontrollerne finder, for eksempel en stoppet container eller en forsinket sikkerhedskopi, åbner én fælles chat. Et sikkerhedsvarsel åbner i stedet en sag, og dens chat starter, når et medlem vælger **Ret med AI**. De kontroller, der finder problemer, er deterministiske og kalder ingen model. En model kører først efter et klik fra en person.

## Fund

Hvert problem er et fund med en kilde (advisory, health, backup, forensics eller feedback), en kode, en alvorlighed (info, warning, error eller critical) og et emne. Et fund er open, fixing, fixed, snoozed eller dismissed. Når et fund forsvinder, markeres dets chat som løst, og chatten bevares.

Hver kode svarer til en rettelsesklasse, der begrænser agentens selvstændighed:

- **Auto-safe.** Reparationer med lav risiko, for eksempel genstart af en container eller oprydning i ubrugte images. De kører, når et teammedlem er til stede, og inden for et [uovervåget tidsrum](/da/docs/agentic-operations-unattended).
- **Auto-with-backup.** Kører først efter et vellykket snapshot, og efter at en person har svaret på spørgsmålskortet.
- **Operator-only.** Chatten viser den præcise kommando og kører den aldrig.

Rettelser af sikkerhedsvarsler er aldrig automatiske ([Sikkerhedsvarsler](/da/docs/security-advisories)).

Serveren gemmer kun koder, alvorlighedsgrader, tilstande og hashede emner. Navne på repositories og containere samt loglinjer bliver i chattens krypterede indhold, som kun kan læses, når konfigurationen er låst op. En fejlet sikkerhedskopi modtages som en årsagskode, og fritekstdetaljerne krypteres på maskinen.

## Slå teamets babysitter til

1. En teamadministrator åbner teamets indstillinger.
2. Vælg kontrolintervallet: fra (standard), 15 minutter, 30 minutter, 1 time eller 4 timer.

Kontrollerne kører i browseren hos ét teammedlem, som har konsollen åben og låst op, og intet kører uden et sådant medlem. Med et interval på 1 time åbner en container, der stoppede kl. 09.10, en chat senest kl. 10.10. Kun én oplåst session kører kontroller ad gangen.

## Automatiserede chats

Hvert nyt eller ændret åbent fund åbner eller opdaterer én chat, som begynder med deterministisk tekst, for eksempel containeren, exitkoden og de sidste loglinjer. Automatiserede chats deles med teamet og står i afsnittet **Automatiseret** i chathistorikken, over Fastgjort.

Et svar er det samtykkeklik, der starter modellen hos den AI-udbyder, der er i brug. For en rettelse af typen auto-safe markerer **Ret** fundet som under behandling for hele teamet og åbner fundets chat. Assistenten spørger medlemmet før nogle trin, og andre trin kan køre uden et spørgsmål ([Assistentchat](/da/docs/ai-console#assistant-chat)).

## Stak-labels

Stak-labels navngiver de komponenter, et repository kører, for eksempel nginx, postgres eller php. De sender sikkerhedsadvarsler til det rigtige team. De gemmes ukrypteret og kommer fra en fast liste over komponenter.

1. Vælg **Foreslå labels** på et repository. En kort agentsamtale læser compose-filerne, images og kørende processer. En label kræver en kørende proces, et image-lag eller en installeret pakke som dokumentation, og hver label har en linje derfra.
2. Godkend, rediger eller afvis hver label. Intet gemmes før da.
3. Eller tilføj og fjern komponenter fra listen manuelt uden agenten.

## Del feedback

**Del feedback** ligger i skrivefeltets plusmenu. Efter et nedbrud i executoren, en mislykket tur eller en sidefejl viser chatten også et kort, der tilbyder det, og der sker intet modelkald, før der klikkes på kortet. Agenten stiller nogle få spørgsmål og udarbejder derefter en rapport, hvor følsomme oplysninger er fjernet. Intet sendes, før udkastet er godkendt.

En linje under chatfeltet lyder ”Rediacc bruger AI og kan tage fejl.” og linker til denne side.

## Relateret

- [Uovervåget tidsrum og maskinnøgle](/da/docs/agentic-operations-unattended)
- [Sikkerhedsvarsler](/da/docs/security-advisories)
- [AI i webportalen](/da/docs/ai-console)
