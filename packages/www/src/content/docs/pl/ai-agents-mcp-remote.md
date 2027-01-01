---
title: Zdalny serwer MCP
description: "Połącz claude.ai bez instalowania czegokolwiek na komputerze: zdalny serwer MCP, logowanie, na co pozwala dostęp agenta, czas życia tokenów, regiony i limity."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: pl
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Aby połączyć claude.ai lub podobną aplikację AI, utwórz w portalu dostęp agenta, podaj aplikacji jego URL i zaloguj się. Na komputerze nie trzeba niczego instalować. Zdalny serwer MCP pozwala agentowi korzystać z jednej konfiguracji bez `rdc` zainstalowanego na maszynie agenta. Każdy agent łączy się z adresem URL dostępu agenta, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Dostęp agenta wskazuje jedną konfigurację, termin ważności i zakres: ustawienie „tylko do odczytu”, listę dozwolonych narzędzi oraz wzorce nazw maszyn i repozytoriów. Wywołania narzędzi działają na module wykonawczym organizacji. Moduł wykonawczy hostowany przez Rediacc otwiera w swojej pamięci operacyjnej maszyny i repozytoria z dostępu agenta wraz z ich sekretami oraz klucz SSH i ustawienia konfiguracji. Może trzymać je otwarte między wywołaniami, dopóki dostęp agenta się nie zakończy ([szczegóły](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Połącz agenta

1. Utwórz w portalu konta dostęp agenta do konfiguracji i skopiuj jego URL.
2. Dodaj URL do klienta MCP.
3. Zaloguj się, gdy klient o to poprosi (OAuth), albo wysyłaj token bearer agenta z tego dostępu.

Obie formy danych uwierzytelniających identyfikują dostęp agenta. Identyfikator dostępu w URL tylko go wskazuje.

| Forma | Zastosowanie | Wysyłane jako |
|---|---|---|
| Token dostępu OAuth | Klienci interaktywni, takie jak claude.ai | `Authorization: Bearer <token>` |
| Token bearer agenta `rmcp_<grantId>.<secret>` | Agenci bez interfejsu (headless) | `Authorization: Bearer` lub `x-api-key` |

Dane uwierzytelniające w ciągu zapytania są odrzucane z kodem 400. Token OAuth, którego brakuje, który wygasł albo został wydany dla innego dostępu, dostaje odpowiedź 401 z nagłówkiem `WWW-Authenticate` wskazującym dokument chronionego zasobu tego dostępu, więc klient odświeża token lub loguje się ponownie. Nieznany dostęp, błędny sekret i token bearer dla innego dostępu dostają tę samą odpowiedź 401 bez szczegółów.

## OAuth

Serwer jest serwerem autoryzacji OAuth 2.1 z PKCE (tylko S256). Klienci rejestrują się przez Client ID Metadata Document lub dynamiczną rejestrację klientów. Wykrywanie zaczyna się od `/.well-known/oauth-authorization-server` oraz, dla każdego dostępu, od `/.well-known/oauth-protected-resource/g/<grantId>`.

Klient wysyła `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Autoryzacja kończy się tylko dla dostępu wskazanego przez ten zasób, a token działa tylko pod adresem URL tego dostępu.

| Token | Czas życia |
|---|---|
| Token dostępu | Krótszy z dwóch: 1 godzina lub czas pozostały do końca dostępu agenta |
| Token odświeżania | Krótszy z dwóch: 30 dni lub czas pozostały do końca dostępu agenta |

Token nigdy nie działa dłużej niż jego dostęp agenta. Każde użycie tokenu odświeżania wymienia go na nowy, a dwukrotne użycie tego samego unieważnia sesję OAuth tego dostępu.

## Zakres

Dostęp agenta obsługuje jedną konfigurację, którą wskazuje. Wywołanie narzędzia, które wskazuje inną konfigurację, jest odrzucane z `REDIACC_GRANT_SCOPE`, zanim cokolwiek się uruchomi. Użytkownik z kilkoma konfiguracjami autoryzuje po jednym dostępie na konfigurację. Narzędzie spoza listy dozwolonych albo narzędzie zapisujące przy dostępie tylko do odczytu nie pojawia się na liście narzędzi i jest odrzucane przy wywołaniu.

Agent, który może pracować na oryginałach, i tak potrzebuje zgody na każdą zmianę. Pokazuje osobie, która przyznała dostęp, link i kod, a ta osoba zatwierdza dokładnie to polecenie swoim kluczem dostępu. Zmiany w kopiach nie wymagają zgody.

Usunięcie oryginału wymaga więcej. Przyznając dostęp, można zaznaczyć pole, które pozwala agentowi o to prosić. Za każdym razem osoba przyznająca dostęp widzi wtedy osobną stronę, potwierdza swoim kluczem dostępu i wpisuje nazwę aplikacji. W chwili usunięcia aplikacja od razu się zatrzymuje, a maszyna przechowuje jej dysk przez co najmniej siedem dni. Do tego czasu `rdc repo undelete` ją przywraca, a `rdc repo up` ją uruchamia; strona jej maszyny w portalu pokazuje ją w sekcji „Usunięte”. Potem przywrócić ją może już tylko kopia zapasowa, o ile istnieje. Dostęp bez tego zaznaczenia nigdy nie usuwa oryginału, a organizacja może tego zabronić wszystkim swoim członkom. Na serwerze hostowanym samodzielnie tego pola nie ma i żaden połączony agent nie usuwa oryginału.

## Regiony

Identyfikator dostępu zaczyna się od regionu, na przykład `eu_`. Żądanie dotyczące dostępu na serwerze innego regionu dostaje odpowiedź 421 z właściwym adresem URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Wygasłe dostępy i limity

Dostęp agenta, który wygasł, został cofnięty albo stracił klucz przez rotację klucza konfiguracji, nadal odpowiada na `initialize` i zwraca listę narzędzi. Każde wywołanie narzędzia zwraca wtedy `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` lub `REDIACC_KEY_ROTATED` z `reauthUrl`, który użytkownik otwiera, aby autoryzować ponownie.

Każdy dostęp agenta pozwala na 60 wywołań na minutę i 5 wywołań jednocześnie. Wywołanie ponad którykolwiek z tych limitów zwraca `REDIACC_RATE_LIMITED` z `retryAfterSeconds`.

## Powiązane

- [Konfiguracja serwera MCP](/pl/docs/ai-agents-mcp)
- [Opis narzędzi](/pl/docs/ai-agents-mcp-tools)
- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
