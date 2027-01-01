---
title: "Säkerhetsmodell: godkännanden, nyckelbyte och återställning"
description: "Varför vissa kommandon kräver ett tryck på passkeyn, hur du tillåter dem i upp till 8 timmar, vad ett nyckelbyte gör och vad som går att återställa."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: sv
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Säkerhetsmodell: godkännanden, nyckelbyte och återställning

Den här sidan tar upp de passkeys som låser upp och godkänner, godkännandelägena för farliga kommandon, nyckelbytet och återställningen. Den bredare modellen finns i [Säkerhetsmodell](/sv/docs/security-model).

## Roller för passkeys

| Roll | Passkey | Syfte |
|---|---|---|
| Upplåsningsnyckel | En passkey med PRF: en säkerhetsnyckel, en telefon, iCloud Keychain, Google Password Manager, 1Password | Öppnar konfigurationen |
| Godkännandenyckel | Vilken passkey som helst, även Bitwarden | Signerar godkännanden och öppnar aldrig konfigurationen |

Som standard gör en passkey båda om den kan låsa upp. En medlem eller organisationen kan kräva en separat godkännandenyckel. Varje medlem sparar återställningskoden. En separat godkännandenyckel på en annan enhet rekommenderas.

## Godkännanden

- **Säkert läge (standard).** Ett tryck per farligt kommando. Varje godkännande signerar exakt det kommandot och är giltigt en gång.
- **Tillåt farliga åtgärder.** Organisationen aktiverar det (avstängt som standard). En medlem slår på det i 15 minuter till 8 timmar. Under den tiden körs farliga kommandon utan ett tryck, bortsett från undantagen nedan. En banner visas medan det är på, och det upphör när konfigurationen låses.
- **Omfattas inte.** Grand-repositoryn och borttagningar av hela repositoryn frågar även när Tillåt farliga åtgärder är på, och Tillåt farliga åtgärder omfattar inte kommandon som en AI föreslår. AI:n frågar medlemmen före vissa steg, och andra steg kan köras utan fråga.
- **Schemalagda rutiner.** Säkerhetskontroller, säkerhetskopieringar och hälsokontroller tillämpar bara de typer av åtgärder som en administratör har förhandsgodkänt, på de godkända maskinerna och repositoryna. Allt annat väntar på en person.

## Vilka kommandon ber om en passkey

I webbkonsolen ber de här kommandona om en passkey. Alla andra kommandon körs utan. En förhandsvisning (`--dry-run`, eller ett kommando som bara förhandsvisar tills `--apply` anges) ändrar ingenting och kräver ingen passkey.

| Område | Kommandon |
|---|---|
| Repositoryn | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Säkerhetskopior | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Maskiner | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Kluster och datalager | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfiguration och valv | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Övrigt | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Vissa kommandon ber om den bara i särskilda fall:

- **På ett ursprungligt repository, inte på en kopia:** `repo merge` och `repo pull`.
- **Med ett alternativ som köper en maskin:** `repo push --provision` och `repo migrate --provision`.
- **Med ett alternativ som kasserar data:** `ops up --discard-snapshots` och `ops up --discard-disks`.
- **Med ett alternativ som låter ett maskinkommando göra mer:** `machine repair --with-backup`, `machine repair --window-override` och `machine restart-services --include-docker`.
- **Med ett lösenord för den första inloggningen på en maskin:** `machine add --password`.

Listan visar hur ett kommando bekräftas, och inte att alla kommandon kan köras i webbkonsolen.

### rdc i en terminal

En organisation kan låta `rdc` be om en passkey även i en terminal. Reglaget är **Be om en passkey i terminalen** på sidan Organisationens säkerhet. För organisationer som har skapats sedan version 5.0.0 är det på från början, och för äldre är det av från början. En ägare eller administratör slår på det efter att ha bekräftat sin identitet, och stänger av det med en passkey.

Medan reglaget är på:

- `rdc` ber om en passkey för samma kommandon som webbkonsolen, och även när ett kommando visar en hemlighet (`--reveal`) eller kopplar en konfiguration med en maskinhemlighet (`vault enable --machine-secret`).
- `rdc` skriver ut en länk och en matchningskod. Öppna länken i en webbläsare eller på en telefon, jämför koden och bekräfta med en passkey. Sedan fortsätter kommandot.
- Bara en konfiguration från valvet ber om en passkey. En konfiguration som bara är en fil på en dator gör det aldrig.
- Ett skript, ett schema och en dator som är kopplad med en maskinhemlighet kan inte köra de här kommandona, eftersom ingen finns där och kan svara. `rdc` stoppar direkt med ett fel. Det enda sättet för dem är att stänga av reglaget för hela organisationen.
- En person utan passkey får ett fel direkt. Personen lägger till en passkey på sidan Valvet och kör kommandot igen. Den som är organisationens enda ägare och inte har någon passkey gör först samma sak, även för att stänga av reglaget.

Reglaget skyddar mot misstag. Det stoppar inte någon som har en stulen enhet: `rdc` före version 5.0.0 frågar inte, och en ändrad version kan utelämna frågan. Skydda enheter med diskkryptering och skärmlås, och ta bort en förlorad enhet direkt.

## Nyckelbyte

Ett byte av organisationsnyckeln har fyra effekter:

1. Varje nuvarande medlem vars kod administratören har jämfört får den nya nyckeln.
2. Alla konfigurationer och deras historik krypteras om med den nya nyckeln.
3. Serverns egen hemlighet ersätts.
4. Borttagna medlemmar får ingenting.

Två koder jämförs i ett samtal eller på plats: administratören skriver in varje medlems kod, och varje medlem skriver in valvkoden innan den nya nyckeln används. Servern visar ingen av koderna. En organisation kan i stället bjuda in alla medlemmar på nytt efter ett nyckelbyte.

## Vad som går att återställa

![Vägar för upplåsning och återställning](/img/security-unlock-recovery.svg)

| Situation | Återställning |
|---|---|
| Förlorad upplåsningsnyckel, separat godkännandenyckel till hands | Lås upp med återställningskitet, ta bort den förlorade nyckeln med godkännandenyckeln och lägg sedan till en ny upplåsningsnyckel |
| Förlorad upplåsningsnyckel, ingen godkännandenyckel | Lås upp med återställningskitet och anmäl nyckeln som förlorad på sidan **Nyckelplatser**. Den kan tas bort efter 3 till 7 dagar, lägg sedan till en ny upplåsningsnyckel |
| Förlorat kit | Skapa det på nytt med en fungerande upplåsningsnyckel. Den gamla utskriften slutar fungera |
| Allt förlorat | En ägare eller administratör lägger till medlemmen igen |
| Den sista nyckelinnehavaren förlorar allt | Går inte att återställa, och därför efterfrågas återställningskitet och en andra nyckelinnehavare |
| Medlem borttagen | Medlemmens nycklar och tokens försvinner direkt |

Servern nekar att en upplåsningsnyckel tas bort, att en medlem tas bort eller att en medlem lämnar, om det därefter skulle finnas färre än två nyckelinnehavare och ingen återställningskod.

## Relaterat

- [Säkerhetsmodell](/sv/docs/security-model)
- [Säkerhetsmeddelanden](/sv/docs/security-advisories#approvals)
- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
