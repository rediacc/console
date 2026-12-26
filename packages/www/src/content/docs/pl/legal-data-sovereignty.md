---
title: "Suwerenność danych"
description: "Jak samodzielnie hostowana architektura Rediacc pomaga spełnić wymagania dotyczące lokalizacji i suwerenności danych w różnych jurysdykcjach."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: pl
sourceHash: "3326dac0ddf1fdf6"
---

Wiele krajów wymaga, aby dane osobowe były przechowywane i przetwarzane w granicach państwa, albo ogranicza ich przekazywanie za granicę. Dane repozytoriów w Rediacc pozostają na maszynach wybranych przez klienta, więc umieszczenie tych maszyn w wymaganej jurysdykcji zatrzymuje tam te dane. Forki powstają na tej samej maszynie, a kopie zapasowe trafiają do magazynu hostowanego przez Rediacc lub do miejsc docelowych skonfigurowanych przez klienta.

Ta strona wymienia odpowiednie przepisy. To, czy konkretne wdrożenie spełnia dany przepis, zależy od tego, gdzie są maszyny i miejsca docelowe kopii, a o tym decyduje klient.

## Co zmienia samodzielne hostowanie

| Właściwość | Hostowany SaaS | Rediacc hostowany samodzielnie |
|----------|-------------|---------------------|
| Położenie danych repozytoriów | Centra danych dostawcy | Maszyny klienta |
| Transgraniczne przekazywanie danych repozytoriów | Zależy od dostawcy | Brak w przypadku danych bieżących, z wyjątkiem tego, co odczytują [hostowana usługa poleceń](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i czat AI. W przypadku Rediacc AI czaty trafiają do Anthropic, który może je przetwarzać w Stanach Zjednoczonych, Europie, Azji i Australii, a dane przechowuje w Stanach Zjednoczonych. Kopie zapasowe trafiają do regionu konta lub miejsca docelowego wybranego przez klienta |
| Poświadczenia szyfrowania | Często zarządzane przez dostawcę | Przechowywane w konfiguracji klienta |
| Kopie testowe | Mogą wyjść spod kontroli klienta | Fork na tej samej maszynie |

## Co nie jest lokalne

Usługę konta Rediacc (portal, licencjonowanie, dziennik audytu, opcjonalny magazyn konfiguracji) hostuje Rediacc w regionie wybranym przy rejestracji. Przechowuje ona dane konta, zaszyfrowane bloby konfiguracji i, gdy używany jest magazyn kopii hostowany przez Rediacc, zaszyfrowane kopie zapasowe. Nie może odczytać zawartych w nich danych repozytoriów. Inaczej jest z [hostowaną usługą poleceń](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i czatem AI: podczas pracy przetwarzają one w czytelnej postaci polecenia, ich wyniki i to, co odczytują. Gdzie znajduje się każdy rodzaj danych i które lokalizacje są gwarantowane, a które zapewniane w miarę możliwości, opisuje strona [Regiony danych](/pl/docs/data-regions).

Usługa działa w Cloudflare, firmie z USA, chyba że klient uruchomi ją na własnym serwerze. W regionie UE konfiguracje, hostowane kopie zapasowe i pliki audytu są przechowywane w UE. Konfiguracje i kopie zapasowe są szyfrowane kluczami, które są w rękach klienta; dane konta są czytelne w Cloudflare. Każdy plan z kontem może zamiast tego uruchomić usługę konta na własnym serwerze: zobacz [Instalacja on-premise](/pl/docs/on-premise). Taki serwer wymaga certyfikatu podpisanego przez Rediacc. Po wygaśnięciu certyfikatu maszyny nie przyjmują od tego serwera nowych ani odnowionych licencji. Kopiowanie i przenoszenie repozytoriów także czeka na jego odnowienie. Uruchomione aplikacje działają dalej.

## Jurysdykcje

Każdy wpis podaje przepis i rodzaj reguły, której dotyczy samodzielne hostowanie. Zanim się na nim oprzesz, sprawdź aktualny tekst.

| Jurysdykcja | Przepis | Istotna reguła |
|--------------|-----|---------------|
| Unia Europejska | [RODO](https://gdpr-info.eu/) | Przekazywanie danych poza UE/EOG wymaga mechanizmu przekazywania. Zobacz [Zgodność z RODO](/pl/docs/legal-gdpr). |
| Chiny | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Przekazywanie za granicę może wymagać oceny bezpieczeństwa. |
| Brazylia | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Środki bezpieczeństwa i ograniczone przekazywanie międzynarodowe. |
| Indie | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Rząd może ograniczyć przekazywanie danych do krajów, które wskaże. |
| Turcja | [KVKK](https://kvkk.gov.tr/en/) | Przekazywanie międzynarodowe jest ograniczone. |
| Korea Południowa | [PIPA](https://www.pipc.go.kr/eng/index.do) | Szyfrowanie danych osobowych podczas przechowywania i przesyłania. |
| Japonia | [APPI](https://www.ppc.go.jp/en/legal/) | Przekazywanie wymaga odpowiedniej ochrony u odbiorcy. |
| Australia | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 o ujawnianiu za granicę i APP 11 o bezpieczeństwie. |
| Zjednoczone Emiraty Arabskie | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Środki bezpieczeństwa i ograniczone przekazywanie. |
| Arabia Saudyjska | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Ograniczenia przekazywania i oczekiwania dotyczące lokalizacji. |
| Singapur | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Rozsądne zabezpieczenia i ograniczenia przekazywania. |
| Rosja | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Dane osobowe obywateli Rosji przechowywane na serwerach w Rosji. |

W przypadku przepisów wymagających szyfrowania lub środków bezpieczeństwa Rediacc zapewnia takie środki techniczne: szyfrowanie w spoczynku i izolację osobno dla każdego repozytorium.

## Utrzymanie danych w jurysdykcji

1. Uruchom maszyny w wymaganym kraju lub regionie.
2. Skieruj miejsca docelowe kopii na pamięć masową w tej samej jurysdykcji. Zobacz [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations).
3. Wybierz region konta zgodny z wymogiem prawnym. Wybór jest stały.

## Powiązane

- [Przegląd zgodności](/pl/docs/legal-overview)
- [Regiony danych](/pl/docs/data-regions)
- [Zgodność z RODO](/pl/docs/legal-gdpr)
