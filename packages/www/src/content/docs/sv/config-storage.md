---
title: Konfigurationslagring
description: Krypterad synkronisering av CLI-konfigurationer mellan enheter och teammedlemmar, med upplåsningsnycklar, godkännanden och konfigurationer per team
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: sv
sourceHash: "3e4b39aca00657ee"
---

# Konfigurationslagring

Konfigurationslagringen håller en organisations CLI-konfigurationer synkroniserade mellan enheter och teammedlemmar. Konfigurationerna krypteras på enheten före uppladdning, så servern lagrar bara chiffertext och har aldrig någon nyckel som öppnar dem. Sidan [Säkerhet](/sv/docs/config-storage-security) anger vad det skyddar mot och vad det inte skyddar mot.

## Så fungerar det

- **Organisationsnyckel.** En nyckel krypterar alla teams konfigurationer, om inte [isolering mellan team](#team-isolation) är på. Varje medlem har en förseglad kopia.
- **Sätt att låsa upp.** En upplåsningsnyckel, det vill säga en passkey som öppnar valvet, eller återställningskoden. Det räcker med ett av dem för att öppna konfigurationen.
- **Godkännandenycklar.** Vilken passkey som helst. Den signerar farliga kommandon och öppnar aldrig konfigurationen.

Upplåsningen sker per enhet. Efter en upplåsning behöver det dagliga arbetet i CLI:t inget tryck på en passkey.

## Ställ in

Förutsättningar: tvåfaktorsautentisering på kontot, en leverantör av passkeys med stöd för PRF (eller en telefon via QR) och Chrome 133+, Edge 133+, Firefox 130+ eller Safari 17+.

1. Öppna **Valv** i portalens inställningar och klicka på **Ställ in valvet**.
2. Registrera en upplåsningsnyckel och klicka på **Skapa konfigurationslager**.
3. Spara **återställningskitet**. Konfigureringen blir inte klar utan det.
4. Lägg till en separat godkännandenyckel på en annan enhet, så att godkännanden fortfarande fungerar om en enhet går förlorad.
5. Anslut CLI:t:

```bash
rdc vault enable
```

Kommandot skriver ut en länk och en parkopplingskod. Öppna länken i en webbläsare som är inloggad på samma konto, bekräfta koden och lås upp. Detaljer finns i [Registrering och synkronisering](/sv/docs/config-storage-sync).

## Upplåsningsnycklar och godkännandenycklar

Som standard gör en passkey båda jobben om den kan låsa upp. En medlem eller hela organisationen kan kräva en separat godkännandenyckel. Vilka passkeys som fungerar och återställningskitet beskrivs i [Nycklar och återställning](/sv/docs/config-storage-keys).

## Godkännanden

Ett farligt kommando ändrar eller tar bort data på en maskin eller i ett repository.

- **Säkert läge (standard).** Varje farligt kommando kräver ett tryck med godkännandenyckeln, giltigt för det kommandot en gång.
- **Tillåt farliga åtgärder.** Avstängt som standard. En ägare eller administratör aktiverar det för organisationen, och sedan slår en medlem på det i 15 minuter till 8 timmar. En banner visas tills det upphör.
- **Omfattas inte.** Grand-repositoryn och borttagningar av hela repositoryn frågar även när Tillåt farliga åtgärder är på, och Tillåt farliga åtgärder omfattar inte kommandon som en AI föreslår. AI:n frågar medlemmen före vissa steg, och andra steg kan köras utan fråga.

## Konfigurationer per team

En organisationsinställning avgör hur många konfigurationer ett team får ha. En ägare eller administratör ändrar den på sidan Valvet efter att ha bekräftat sin identitet.

| Inställning | Beteende |
|---|---|
| **En** (standard) | Varje team har en enda konfiguration. |
| **Flera** | Ett team kan ha mer än en. |

- Organisationer som redan hade flera konfigurationer för ett team börjar på **Flera**. Det går inte att byta tillbaka till **En** så länge något team har mer än en.
- Teamets första konfiguration är dess **standardkonfiguration**, och konsolen öppnar den. Om standardkonfigurationen tas bort blir teamets äldsta kvarvarande konfiguration standard.
- Med **En** erbjuder `rdc vault enable` för ett team som redan har en konfiguration att ansluta till den. Utan en terminal avslutas kommandot med ett fel som anger konfigurationens id. Kör det igen med `--config-id <id>` för att ansluta.

## Namnge konfigurationer

En konfiguration kan ha ett namn, till exempel `prod-eu`. Namnet krypteras i webbläsaren eller CLI:t före uppladdning, så servern lagrar bara chiffertext och läser det aldrig. Namn är unika inom ett team, jämförs utan hänsyn till stora och små bokstäver eller extra mellanslag och är 1 till 64 tecken långa. En konfiguration utan namn visar sitt korta id.

```bash
rdc vault enable --name prod-eu
```

- **Befintligt namn.** CLI:t ansluter till konfigurationen med det namnet i teamet, utan fråga.
- **Nytt namn.** CLI:t skapar en konfiguration med det namnet.
- **Upptaget namn.** Kommandot avslutas och anger den befintliga konfigurationens id. Välj ett annat namn, eller ange `--config-id <id>` för att ansluta.
- **Standard.** Utan `--name` används den lokala konfigurationens namn.

I portalen ger du en namnlös konfiguration ett namn med **Namnge**, och du kan byta namnet senare. Vid ett nyckelbyte krypteras alla namn om.

## Ändringar från andra medlemmar

När en annan medlem skickar upp en ändring får portalen veta om den nya versionen inom fem minuter, eller direkt när den får fokus, och alla som läser ser vem som skrev den.

- **Avisering.** En upplåst portal läser in den nyare versionen av sig själv och visar en avisering som `v43 by <name>, 2 min ago: machines/x changed`, med de två första ändrade sökvägarna och antalet övriga. En egen ändring, gjord på en annan dator eller med CLI, visas som `v43 by you, outside this tab`. När namnet inte är känt står det `a member of the organization`.
- **Låst.** En låst portal läser inte in något och visar `Config changed (v43 by <name>). Unlock to load.`, en gång per version, med samma ord vid en egen ändring.
- **Sammanslagning i redigeraren.** Redigeraren för konfigurationer skriver aldrig över osparade ändringar. Den visar en banner om att det finns en nyare version och slår ihop versionerna när du sparar: ändringar i olika fält kombineras, och ett fält som har ändrats på båda sidor listas så att du för varje rad kan behålla din ändring eller ta den andra versionen. Det går inte att spara förrän alla rader är valda och resultatet klarar schemakontrollen.
- **CLI.** `rdc vault status` visar den cachade versionen och serverns version, med vem som skrev den och när. Offline skriver det ut `serverVersion: unknown`. En uppladdning som fortfarande är i konflikt efter tre försök anger serverns version och författare och hänvisar till `rdc vault refresh`.

## Isolering mellan team

Som standard delar alla teams konfigurationer en organisationsnyckel, och servern avgör vem som läser vilket team. Med isolering mellan team påslagen har varje team ett eget konfigurationslager och en egen nyckel, så en medlem i ett team har ingen nyckel till ett annat teams konfigurationer.

Det går inte att låta en organisation gå över till ett lager per team i den här versionen. En organisation som har gått över tidigare behåller sina teamlager och kan gå tillbaka.

### Vad medlemmarna ser

- **Portal.** Nästa upplåsning öppnar lagren för medlemmens team. När medlemmen öppnar ett lager för första gången frågar portalen efter lagrets valvkod, som en ägare eller administratör läser upp i ett samtal eller personligen.
- **CLI.** Det första kommandot efter ändringen meddelar att konfigurationen har flyttats. Om enheten redan har åtkomst till teamets lager räcker det att köra kommandot igen. Annars visar meddelandet det `rdc vault enable`-kommando som ska köras.

### Slå av

Bara en ägare kan göra detta, på `/account/config-storage/isolation` i portalen med **Slå av teamisolering**. Webbläsaren flyttar tillbaka alla sparade versioner till organisationens lager och tar bort teamens lager. Ägaren skriver först in koden för varje medlem som bara hade ett teamlager. Sidan visar sedan länken som de medlemmarna öppnar organisationens lager med.

Teamkonfigurationerna är skrivskyddade tills flytten är klar. Om fliken stängs, öppna sidan igen: den fortsätter med de team som återstår.

### Vad den inte skyddar mot

- **Tidigare kopior.** Den som hade organisationsnyckeln före ändringen kan fortfarande öppna kopior som gjordes före den, till exempel en offlinecache eller en säkerhetskopia. Isoleringen skyddar det som skrivs efteråt.
- **Konfigurationen på organisationsnivå.** Den är inte isolerad, så en hemlighet som ett visst team inte får se hör inte hemma där.
- **Ägare och administratörer.** De kan öppna alla teams lager.
- **En fientlig server.** Den levererar portalens kod och skulle därför kunna läsa det som webbläsaren dekrypterar.

[Byt organisationsnyckeln](/sv/docs/config-storage-keys#change-the-organization-key) efter ändringen, så att tidigare medlemmars gamla nyckel inte längre öppnar konfigurationen på organisationsnivå.

## Ännu inte tillgängligt

- Att välja en annan standardkonfiguration från portalen.
- Att låta en organisation gå över till ett konfigurationslager per team.

## Relaterat

- [Nycklar och återställning](/sv/docs/config-storage-keys), passkeys, återställningskit, medlemmar och nyckelbyte
- [Registrering och synkronisering](/sv/docs/config-storage-sync), registrering av skärmlösa maskiner, läsning offline, versioner
- [Säkerhet](/sv/docs/config-storage-security), skydd, begränsningar och felsökning
- [Säkerhetsmodell](/sv/docs/security-model), vem som kan se vad
- [Webbkonsolen](/sv/docs/web-console), upplåsning i webbläsaren
