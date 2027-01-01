---
title: Proxy och exekverare
description: Hur kommandon från webbläsaren och tunna klienter körs genom en kommandotjänst som bevisar sin identitet innan något skickas till den
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: sv
sourceHash: "fdd407b762b26c62"
---

# Proxy och exekverare

Som standard körs `rdc` på operatörens dator med sin konfiguration och sina SSH-nycklar och ansluter direkt till servrarna. Proxymodellen delar upp detta i två: en tunn klient och en **kommandotjänst** (exekveraren) som utför arbetet. Knappen Kör i [webbkonsolen](/sv/docs/web-console) och CLI:ts flagga `--proxy` är båda tunna klienter och talar samma protokoll.

## Kommandots avsikt

En tunn klient skickar kommandots identifierare (dess sökväg i CLI-kontraktet, till exempel `repo up`) och dess parametrar. Kommandotjänsten slår upp kommandot i samma kontrakt och kör det över sin egen SSH-anslutning. Utdata strömmas tillbaka till klienten.

Kommandotjänsten är CLI:t startat som server med `rdc serve`, i en av två placeringar:

- **`--mode daemon`** körs på en värd som organisationen kontrollerar och registreras som vilket CLI som helst (se [Registrering och synkronisering](/sv/docs/config-storage-sync)). SSH lämnar aldrig organisationens nätverk, och inget Rediacc-system ser någon hemlighet. Den kräver att `REDIACC_TOKEN` är satt till en kontotoken med behörigheterna `proxy:exec` och `audit:write`, skapad av en ägare eller administratör, och den lyssnar på `127.0.0.1` om inte `--host` anger något annat. En adress som inte är loopback nekas om inte `--tls-cert` och `--tls-key` anges. Då levererar daemonen HTTPS, så bearer-tokens går aldrig i klartext över ett nätverk.
- **`--mode container`** körs i en container som Rediacc driver i varje region, en egen för varje organisation. Den lagrar ingen konfigurationsnyckel. Den öppnar delar av konfigurationen i sitt arbetsminne medan den arbetar: [vad den öppnar, och hur länge](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Hostade sessioner

Den hostade kommandotjänsten får aldrig organisationsnyckeln.

1. **Bevisad identitet.** Tjänsten signerar sitt sessionserbjudande, och webbläsaren eller CLI:t kontrollerar signaturen mot nycklar som är inbyggda i klienten. Ett omskrivet erbjudande klarar inte kontrollen och ingenting skickas till det.
2. **Bunden session.** Material som skickas för en session, organisation och mål kan inte öppnas i en annan.
3. **Nycklar till delar av konfigurationen.** För varje kommando skickar klienten kommandot, godkännandet och nycklarna till de konfigurationsdelar som tjänsten öppnar för det. Tjänsten håller dessa delar tills kommandot har avslutats. AI-chatten, schemalagda körningar och fjärr-MCP har [egna regler](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Förseglade utdata.** Utdata returneras krypterade, så kontoservern och edge-noderna förmedlar bara chiffertext.
5. **Gränser.** En session avslutas efter 30 minuters inaktivitet, efter högst 8 timmar och när konfigurationen låses i webbläsaren.

En session hör till en behörighet och ett team. En användare i två team får två sessioner med två konfigurationer, och ett teams konfiguration levereras aldrig till det andra. En behörighet gäller i 30 minuter från den senaste användningen. När exekveraren inte längre känner igen en session (`EXECUTOR_SESSION_UNKNOWN`, till exempel efter en omstart) öppnar CLI:t en ny och upprepar kommandot en gång.

Farliga kommandon har ett godkännande som är signerat med medlemmens godkännandenyckel för exakt det kommandot, och tjänsten använder varje godkännande bara en gång. Obevakat arbete, till exempel schemalagda rutiner och agentbehörigheter, får de maskiner och repositoryn som har godkänts för det, med konfigurationens SSH-nyckel, inställningar och tillståndsdel.

## Ändringar i konfigurationen

Ett kommando som lägger till ett repository i konfigurationen, till exempel `repo create` eller `repo fork`, sparar ändringen i konfigurationslagret innan det rör en maskin. `repo delete` arbetar på maskinen först och ändrar konfigurationen efteråt. Om den ändringen inte kan sparas blir posten kvar, och en andra `rdc repo delete` utan `--proxy` ordnar det. Den hostade tjänsten har ingen nyckel som kan spara en konfiguration. Den lämnar tillbaka ändringen, och webbläsaren eller `rdc` kontrollerar och sparar den, inom det som medlemmens team får ändra. En samtidig ändring från en annan enhet slås ihop innan ett nytt försök görs. En ändring via fjärr-MCP väntar, förseglad, tills en person godkänner den i webbläsaren. När ett nytt repository inte kan sparas stoppar kommandot före allt arbete på maskinen och rapporterar `CONFIG_WRITE_UNAVAILABLE` eller `CONFIG_WRITE_FAILED`, så ingen volym eller fork finns utan en post i konfigurationen. En överskriden tidsgräns eller en bruten ström tar aldrig bort en repositorypost vars jobb fortfarande kan köras. Ett kommando som ändrar något misslyckas också med `AUDIT_UNAVAILABLE` när dess granskningshändelse inte kan levereras.

## Vad som kan köras genom en proxy

Varje kommando i kontraktet har flaggan `proxyCapable`, och kommandotjänsten tillämpar den oavsett vad klienten skickar.

| Typ av kommando | Kan köras via proxy |
|---|:---:|
| På maskinnivå, utan interaktion (driftsättning, säkerhetskopiering, status, loggar) | Ja |
| På konfigurationsnivå, markerade i kontraktet för fjärranvändning (till exempel `config show`, `config set`, `machine add`) | Ja |
| På konfigurationsnivå, inte markerade (till exempel `config edit`; webbkonsolen skickar dessa till sin konfigurationsredigerare) | Nej |
| Interaktiva (terminaler, VS Code-sessioner) | Nej, det finns ingen TTY |
| Överföringar på klientsidan, till exempel `rdc repo sync` | Nej, exekveraren har ingen åtkomst till klientens filer |

Webbkonsolen läser samma flagga för att avgöra om ett kommando får knappen Kör.

## Godkännande med passkey via `--proxy`

När ett kommando kräver en passkey, till exempel för en ändring av en originalapp, skriver `rdc --proxy` ut länken till godkännandesidan, en QR-kod och en matchningskod och väntar. Sidan visar samma matchningskod, och de två jämförs före bekräftelsen. Godkännandet gäller exakt det här kommandot, som sedan körs en gång. Ett kommando som ställer en fråga avslutas utan att något har ändrats. Ett ja startar en ny körning med ett eget godkännande. Vissa kommandon kan inte godkännas på det sättet och avvisas, bland annat sådana som inte namnger någon server, till exempel kommandon för ett kluster eller ett datalager, samt `rdc repo migrate`. En AI-agent eller ett skript utan terminal får ingen fråga.

## Kända maskiner och åtkomst

Kommandotjänsten nekar en maskin utan registrerad värdidentitet (`SSH_HOST_KEY_UNPINNED`). Registrera den en gång med `rdc machine scan-keys <machine>`, eller bekräfta fingeravtrycket i webbkonsolen. Maskinpass, begränsningar av källadress och deras fel beskrivs i [Exekverarens åtkomst och maskinpass](/sv/docs/proxy-and-executor-access).

## Jobb

Varje kommando på maskinnivå körs som ett jobb på maskinen, så en bruten anslutning stoppar aldrig arbetet. Korta jobb returnerar resultatet i samma förfrågan, och längre returnerar ett jobb-id som du kan fråga om eller vänta på. Se [Jobb, biljetter och förfrågningar om status](/sv/docs/proxy-and-executor-jobs).

## Relaterat

- [Webbkonsolen](/sv/docs/web-console)
- [Konfigurationslagring](/sv/docs/config-storage)
- [Säkerhetsmodell](/sv/docs/security-model)
