---
title: "Säkerhetsmodell: konsol, maskiner och webbläsare"
description: "Hur kommandotjänsten, maskinpassen och webbläsaren skyddar hemligheter, och vad ingen konstruktion kan stoppa."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: sv
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Säkerhetsmodell: konsol, maskiner och webbläsare

Den här sidan tar upp vad som skyddar ett kommando som körs från webbkonsolen, hur personer når maskinerna och vad webbläsaren skyddar. Den bredare modellen finns i [Säkerhetsmodell](/sv/docs/security-model).

## Kommandotjänsten

Kommandotjänsten kör kommandon åt [webbkonsolen](/sv/docs/web-console) ([Proxy och exekverare](/sv/docs/proxy-and-executor)).

- Webbläsaren verifierar tjänstens signerade nyckel, som är fäst i webbappen och CLI:t, innan något förseglas till den.
- Det som webbläsaren förseglar är bundet till sessionen, organisationen och målet.
- Sessioner upphör efter 30 minuters inaktivitet och varar högst 8 timmar.
- Alla kommandon och deras utdata färdas förseglade mellan webbläsaren och kommandotjänsten, så kontoservern mellan dem förmedlar bara chiffertext.
- [Nästa avsnitt](#what-the-hosted-command-service-opens-and-for-how-long) anger vad den hostade kommandotjänsten öppnar.
- En maskin utan registrerad värdidentitet avvisas tills en administratör har registrerat den en gång: skanna och bekräfta sedan.

## Vad den hostade kommandotjänsten öppnar, och hur länge

En konfiguration lagras krypterad, i separata delar. Webbläsaren eller `rdc` ger den hostade kommandotjänsten nycklarna till de delar som ett arbete öppnar, förseglade för den tjänsten. Tjänsten öppnar dessa delar i sitt arbetsminne. Så länge de är öppna kan de läsas inne i tjänsten. Den hostade kommandotjänsten får aldrig organisationsnyckeln.

| Arbete | Vad tjänsten öppnar | Till när |
|---|---|---|
| Kommando på en maskin eller ett repository | Den maskinen eller det repositoryt och det som det är beroende av, med inloggningsuppgifterna och hemligheterna för de repositoryn som finns bland dem. Alltid även grunddelarna: kontoposten, standardvärdena, konfigurationens SSH-nyckel, infrastrukturinställningarna och tillståndsdelen (nätverks-id, och den kan innehålla certifikatdata) och listan över kopior som rdc har lämnat kvar på maskiner | Kommandot har avslutats, och det har även varje jobb vars förlopp det följer |
| Kommando som inte anger någon maskin eller något repository, till exempel `repo list` över alla maskiner | Alla maskiner, alla repositoryn med deras hemligheter, datalager, kluster, säkerhetskopieringsplaner, tokens till molnleverantörer och grunddelarna. Inte Cloudflare DNS-token och inte AI-leverantörernas nycklar | Samma |
| Kommando på själva konfigurationen, till exempel `config show` eller `config set` | Hela konfigurationen, även nycklarna till alla AI-leverantörer. Några av dessa kommandon öppnar mindre. `backup store key set` och `backup store key remove` öppnar bara nyckeln till det lager som de anger | Samma |
| AI-chatt | Hela den konfiguration som chatten arbetar med: SSH-nycklar, inloggningsuppgifter och hemligheter för alla repositoryn, tokens till molnleverantörer och Cloudflare DNS-token. Förteckningen över borttagna repositoryn stannar i webbläsaren. Det gör även de nycklar som kan ta bort data i kundens egna lager för säkerhetskopior. Av nycklarna till AI-leverantörer bara den som används, och ingen med en modell som Rediacc tillhandahåller | Svaret har avslutats, och varje jobb och bakgrundsuppgift som det har startat har avslutats |
| Test, modellista och röstinmatning för en AI-leverantör | Bara den här leverantören: dess nyckel, adress och inställningar | Svaret har avslutats |
| Schemalagd körning, obevakat fönster eller maskinnyckel | De godkända maskinerna och repositoryna och grunddelarna. Inga tokens till molnleverantörer och inga nycklar till AI-leverantörer | Körningen har avslutats. En pågående uppgift kan fortsätta efter ett fönster om den som öppnade fönstret väljer det, men aldrig efter att godkännandet har upphört att gälla |
| AI ansluten via fjärr-MCP | Behörighetens maskiner och repositoryn med deras hemligheter (alla, om behörigheten inte sätter någon gräns) och grunddelarna. Inga tokens till molnleverantörer och inga nycklar till AI-leverantörer | Behörigheten har upphört, en nyare version har ersatt den eller tjänsten har gått i viloläge. Delarna förblir öppna mellan anropen |
| Självhostad kommandotjänst, eller `rdc` utan `--proxy` | Den hostade kommandotjänsten används inte och öppnar ingenting. Rediacc får inga läsbara nycklar eller hemligheter från konfigurationen | Inte tillämpligt |

- Vissa kommandon öppnar mer än den maskin, det datalager eller det kluster som de anger, eftersom de jämför det med resten av konfigurationen:
  - Alla repositoryn med deras hemligheter: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Borttagna repositoryn som fortfarande sparas: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, och `repo undelete`, som hämtar tillbaka ett av dem
  - Alla maskiner: `cluster create`, `cluster scale`, `cluster destroy`
  - Alla datalager: `datastore delete`, `config reconcile`, `cluster destroy`
  - Cloudflare DNS-token: `cluster create`, `cluster destroy`, `machine infra push`
- Tjänsten får också nycklar som öppnar konfigurationens och organisationens policy, och en som kontrollerar vilket steg som har godkänts. Ingen av dem öppnar någon annan del av konfigurationen.
- Tjänsten har ingen nyckel som kan spara en konfiguration. Den lämnar tillbaka varje ändring, och webbläsaren eller `rdc` kontrollerar och sparar den. En ändring via fjärr-MCP väntar, förseglad, tills en person godkänner den i webbläsaren.
- Ett repository som skapas via den hostade kommandotjänsten får sin nyckel där; tjänsten lämnar tillbaka den förseglad och lagrar ingen kopia.
- En AI-chatt som väntar på ett godkännande håller ingenting, om inte ett jobb som den har startat fortfarande körs. En bakgrundsuppgift som väntar håller konfigurationen tills den avslutas.
- Ett teams chatt öppnar inte den delade organisationskonfigurationen, förutom den enda AI-leverantör därifrån som chatten använder.
- Efter tidpunkten i tabellen använder ingenting längre de öppnade delarna. Minnet skrivs inte över i det ögonblicket.
- Vissa kommandon skriver en SSH-nyckel till en tillfällig fil medan de ansluter, och tar bort filen efteråt.
- Ingen container betjänar två organisationer.
- Godkännandet för en schemalagd körning ligger förseglat på kontoservern tills det upphör att gälla.
- Med `--proxy` arbetar `rdc` genom den kommandotjänst som den pekas mot, hostad eller självhostad.

Det här avsnittet handlar om konfigurationen. [Integritetspolicyn](/sv/privacy-policy) anger vilka chattar, kommandoresultat och aktivitetsrapporter som Rediacc behandlar.

## Åtkomst till maskiner

Personer når maskiner med kortlivade maskinpass: SSH-certifikat som gäller i ungefär 8 timmar och är signerade av en utfärdare som administratörerna innehar. En borttagen medlem förlorar maskinåtkomsten när passet går ut, eller direkt genom nödavstängningen.

## I webbläsaren

- Organisationsnyckeln stannar i en enda bakgrundsworker och kan inte exporteras.
- Sidor visar hemligheter maskerade och visar ett värde i taget, i 2 minuter.
- En strikt content security policy tillåter skript enbart från webbappens eget ursprung.

## Vad ingen konstruktion kan stoppa

- Utvecklarverktyg i en persons egen upplåsta webbläsare.
- Ett skript som körs på sidan medan den är upplåst.
- En skadlig webbapp som levereras av en opålitlig server.
- Webbläsartillägg med åtkomst till sidan.

## Relaterat

- [Säkerhetsmodell](/sv/docs/security-model)
- [Webbkonsolen](/sv/docs/web-console)
- [Proxy och exekverare](/sv/docs/proxy-and-executor)
