---
title: "Instalacja on-premise"
description: "Zainstaluj serwer kont Rediacc jednym poleceniem na maszynie, którą kontroluje operator, i utrzymuj go w aktualności."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: pl
sourceHash: "1dd0a3795414c4d9"
---

# Instalacja on-premise

Rediacc może uruchomić serwer kont, portal internetowy i dystrybucję CLI w infrastrukturze kontrolowanej przez klienta. `rdc server install` wykonuje całe zadanie na maszynie osiągalnej przez SSH: sprawdzenie maszyny, konfigurację agenta Rediacc, DNS, TLS, generowanie kluczy, licencjonowanie, uruchomienie i konto właściciela. Wymagane jest zarejestrowane konto (`rdc auth login`). Serwer zarządza potem własnymi licencjami w granicach planu.

Każda wartość ma swoją opcję. W terminalu instalator pyta o brakującą wartość. Z `--yes` o nic nie pyta, a brak wartości powoduje odmowę. Każdy krok jest zapisywany, więc ponowne uruchomienie pomija to, co już zrobione.

## Instalacja

Maszyna musi już istnieć: serwer w centrum danych albo urządzenie w sieci LAN. Maszyny wirtualne w chmurze tworzy się najpierw poleceniem `rdc machine provision`.

1. Zainstaluj na skonfigurowanej maszynie lub zarejestruj nową według adresu:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` i `--name` ustawiają port SSH i nazwę rejestrowanej maszyny.

2. Utwórz rekordy DNS, które wyświetla instalator. Podaje rekordy A i AAAA dla domeny serwera i domeny jego magazynu kopii (`--store-domain`) i czeka, aż obie zaczną się rozwiązywać. Sam nie zapisuje w strefie żadnych rekordów. `--no-dns-wait` wyświetla je i nie czeka, co sprawdza się przy nazwie w sieci LAN.

3. Wybierz metodę TLS opcją `--tls`:

   | Metoda | Wymaga |
   |---|---|
   | `letsencrypt` | Portu 443 dostępnego z internetu. Let's Encrypt otrzymuje adres z `--cert-email`, ale nie wysyła powiadomień o wygaśnięciu. |
   | `cloudflare` | `--cf-token`, dla weryfikacji DNS-01 |
   | `byo` | `--tls-cert` i `--tls-key` dla certyfikatu PEM obejmującego obie domeny. `--tls-ca` wskazuje urząd certyfikacji używany przy kontroli stanu. |

4. Zapisz pakiet odzyskiwania. W terminalu instalacja kończy się jednorazowym wyświetleniem go: są to klucze podpisujące i dane uwierzytelniające magazynu obiektów. Nigdy nie trafia do logów ani do wyjścia `--output json`. Możesz go zapisać ponownie w dowolnej chwili:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` zapisuje plik z uprawnieniami tylko dla właściciela. Bez tej opcji pakiet trafia na standardowe wyjście. `--bws-project <id>` kopiuje też klucze do projektu w Bitwarden Secrets Manager. Bez tego klucze opuszczają maszynę tylko w pakiecie odzyskiwania.

Domyślny obraz serwera to `ghcr.io/rediacc/server:latest`. `--image` wybiera inny obraz, `--image-file` wysyła archiwum tar z `docker save`, a `--local-image` zapisuje `--image` z lokalnego Dockera i go wysyła. Dwie ostatnie opcje nie wymagają dostępu maszyny do rejestru.

## Sprawdź stan

```bash
rdc server status accounts.example.com
```

Status pokazuje stan, poziom, certyfikat i obraz. `--machine` i `--repo` wskazują cel, gdy urządzenie nie ma zapisu instalacji dla tej domeny.

## Klucze dostępu i magazyn konfiguracji

[Magazyn konfiguracji](/pl/docs/config-storage) wymaga kluczy dostępu, a przeglądarka wiąże klucz dostępu z domeną portalu. Serwer bierze obie wartości ze swojego publicznego adresu, więc instalacja z `--domain` nie wymaga dodatkowych ustawień. Zastępują je dwie zmienne w pliku `secrets.env` serwera:

| Zmienna | Wartość |
|---|---|
| `WEBAUTHN_ORIGIN` | Adres, pod którym ludzie otwierają portal, na przykład `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Domena, z którą wiązane są klucze dostępu: host tego adresu lub jego domena nadrzędna |

Serwer nie uruchomi się z wartością, która nie może działać, a log wskazuje wartość do poprawienia. Przy adresie IP lub zwykłym HTTP przeglądarki nie oferują kluczy dostępu. Serwer działa wtedy bez magazynu konfiguracji i zapisuje w logu powód.

Późniejsza zmiana domeny sprawia, że istniejące klucze dostępu przestają działać. Członkowie logują się ponownie do magazynu konfiguracji za pomocą zestawu odzyskiwania i dodają nowy klucz dostępu.

## Aktualizacja

| Składnik | Polecenie |
|---|---|
| CLI | `rdc update` |
| Agent Rediacc na maszynie | `rdc machine setup <machine>` |
| Obraz serwera i szablon | `rdc server upgrade <domain>` |

`rdc server upgrade` tworzy fork repozytorium jako punkt wycofania, umieszcza nowy obraz, ponownie stosuje szablon, gdy wbudowany jest nowszy, i uruchamia ponownie. Przyjmuje `--image`, `--image-file` i `--local-image` tak jak instalacja.

## Zdalny punkt końcowy MCP

Serwer udostępnia też [zdalny punkt końcowy MCP](/pl/docs/ai-agents-mcp-remote) pod `/mcp`, więc agent łączy się z `/mcp/g/<grantId>` w domenie serwera zamiast z adresem `mcp.<region>.rediacc.cloud`. Działa tu ta sama obsługa co w chmurze, na własnej bazie danych serwera, z tymi samymi limitami 60 wywołań na minutę i 5 wywołań w toku na jeden dostęp agenta.

Wywołania narzędzi działają na demonie kontrolowanym przez organizację, uruchomionym poleceniem `rdc serve --mode daemon` z `REDIACC_TOKEN` ustawionym na token z zakresami `proxy:exec` i `audit:write`, utworzony przez właściciela lub administratora (zobacz [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor)). Serwer dociera do niego przez ustawienie `EXECUTOR_URL` albo przez adres URL modułu wykonawczego zapisany dla organizacji, gdy instalacja obsługuje ich kilka. Adres musi być HTTPS albo HTTP tylko na adres loopback, a zapisany certyfikat CA przypina certyfikat demona. Organizacja bez działającego demona otrzymuje `EXECUTOR_NOT_MAPPED` lub `EXECUTOR_ENDPOINT_REFUSED` zamiast demona innej organizacji. Licencja potrzebna poleceniu jest wystawiana na osobę, która je wywołała.

Różnice w porównaniu z chmurą:

- Na drodze nie ma Cloudflare. Sekrety, które chmura przechowuje jako sekrety Workera, są zmiennymi środowiskowymi lub konfiguracją na hoście serwera, więc dostęp do tego hosta zastępuje granicę sekretów Workera.
- Dwa klucze podpisujące żądania są losowe dla każdego procesu. O logowanie lub potwierdzenie będące w toku podczas restartu system prosi ponownie.
- Klienci OAuth rejestrujący się przez dokument metadanych wymagają, aby serwer go pobrał, więc host bez dostępu do internetu nie może ich zarejestrować. Token bearer agenta nadal działa.

## Powiązane

- [Licencjonowanie on-premise](/pl/docs/on-premise-licensing): certyfikaty delegacji i odnawianie
- [On-premise: offline i CLI](/pl/docs/on-premise-offline): instalacje bez sieci i CLI z serwera
- [Łańcuch licencji i delegowanie](/pl/docs/license-chain)
- [Kanały wydań](/pl/docs/release-channels)
