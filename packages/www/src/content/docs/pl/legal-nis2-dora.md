---
title: "NIS2 i DORA"
description: "Jak Rediacc odpowiada na wymagania unijnej dyrektywy NIS2 o cyberbezpieczeństwie i rozporządzenia DORA o operacyjnej odporności cyfrowej."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: pl
sourceHash: "a0e6498565264559"
---

NIS2 i DORA ustanawiają wymagania dotyczące cyberbezpieczeństwa i odporności operacyjnej dla sektorów krytycznych i unijnego sektora finansowego. Rediacc dostarcza środki techniczne i dowody z incydentów. Kwalifikacja jako podmiot kluczowy, ocena ryzyka i zgłoszenia pozostają po stronie organizacji.

## NIS2

[Dyrektywa (UE) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) obejmuje podmioty „kluczowe” i „ważne”.

| Wymaganie | Możliwość Rediacc |
|-------------|--------------------|
| Zarządzanie ryzykiem (art. 21) | Szyfrowanie danych w spoczynku osobno dla każdego repozytorium, izolacja repozytoriów, dostęp do maszyn tylko przez SSH, dziennik audytu. |
| Obsługa incydentów (art. 21 ust. 2 lit. b) | W planach płatnych rekordy przepływów sieciowych dla każdego repozytorium, na poziomie wybieranym dla repozytorium, oraz oś czasu dochodzenia. Rekordy przepływów pokazują ilość i cel, nie treść. |
| Ciągłość działania (art. 21 ust. 2 lit. c) | `rdc repo push` i `rdc repo pull` do zaszyfrowanych miejsc docelowych kopii zapasowych oraz forki do wycofywania zmian. |
| Łańcuch dostaw (art. 21 ust. 2 lit. d) | Dane repozytoriów pozostają na maszynach klienta, z wyjątkiem hostowanych kopii zapasowych oraz tego, co odczytują [hostowana usługa poleceń](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i czat AI. Hostowane kopie zapasowe są przechowywane w postaci zaszyfrowanej w Cloudflare, firmie z USA. Usługa konta Rediacc pozostaje dostawcą, chyba że klient sam ją prowadzi. W przypadku Rediacc AI Anthropic jest w łańcuchu kolejnym dostawcą. |
| Bezpieczeństwo sieci (art. 21 ust. 2 lit. e) | Osobny demon Docker i osobna sieć dla każdego repozytorium. |
| Szyfrowanie (art. 21 ust. 2 lit. h) | Każde repozytorium szyfrowane w spoczynku własnym kluczem. Magazyn konfiguracji szyfrowany po stronie klienta. |
| Kontrola dostępu (art. 21 ust. 2 lit. i) | Klucze SSH, tokeny API z ograniczonym zakresem i powiązaniem z adresem IP, opcjonalne uwierzytelnianie dwuskładnikowe. |
| Zgłaszanie incydentów (art. 23) | Ogłoszenie incydentu uruchamia liczenie terminów: 24 godziny i 72 godziny. Miesiąc na sprawozdanie końcowe liczy się od zgłoszenia incydentu. |

### Zgłaszanie incydentów

Ogłoszenie incydentu zapisuje moment powzięcia wiedzy i od tego momentu liczy trzy terminy: 24 godziny na wczesne ostrzeżenie, 72 godziny na zgłoszenie oraz jeden miesiąc kalendarzowy po zgłoszeniu na sprawozdanie końcowe. Każdy etap jest przygotowywany jako podpisany raport w formatach PDF, JSON i STIX 2.1, z mapą pól do dyrektywy.

To, czy incydent jest poważny, i co trafia do CSIRT lub właściwego organu, zależy od oceny klienta, i to on składa zgłoszenie. Zobacz [Reagowanie na incydenty](/pl/docs/incident-response) i [Raporty o incydentach](/pl/docs/incident-reports).

## DORA

[Rozporządzenie (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) obejmuje banki, ubezpieczycieli, firmy inwestycyjne i dostawców usług w zakresie kryptoaktywów.

| Wymaganie | Możliwość Rediacc |
|-------------|--------------------|
| Zarządzanie ryzykiem związanym z ICT (art. 6) | Szyfrowanie, izolacja, dziennik audytu i kopie zapasowe jako warstwa zabezpieczeń technicznych. |
| Ochrona (art. 9) | Szyfrowanie w spoczynku osobno dla każdego repozytorium, izolacja repozytoriów, dostęp tylko przez SSH. |
| Wykrywanie (art. 10) | Detektory anomalii wysyłają powiadomienie o bezpieczeństwie przy nietypowym ruchu w porównaniu z wyuczoną normą danego repozytorium. Nie dowodzą naruszenia i obejmują tylko repozytoria z rejestrowaniem przepływów w planie płatnym. Dziennik audytu pozwala na przegląd według użytkownika i zespołu. |
| Reagowanie i odtwarzanie (art. 11) | Forki do wycofywania zmian i testów odtwarzania oraz kopie zapasowe w wielu miejscach docelowych. |
| Ryzyko ze strony zewnętrznych dostawców ICT (art. 28-30) | Dane repozytoriów pozostają w infrastrukturze instytucji, z wyjątkiem hostowanych kopii zapasowych oraz tego, co odczytują hostowana usługa poleceń i czat AI. Hostowane kopie zapasowe są przechowywane w postaci zaszyfrowanej w Cloudflare, firmie z USA. Korzystanie z usługi konta Rediacc może mimo to wymagać zarejestrowania jako usługa ICT. |
| Testowanie odporności (art. 24-27) | Testy na forku zamiast na produkcji. |

### Testowanie na forku

1. Utwórz fork repozytorium produkcyjnego poleceniem `rdc repo fork`.
2. Uruchom testy na forku.
3. Usuń fork poleceniem `rdc repo delete name:tag`.

Fork to kopia na tej samej maszynie, która zawiera dane produkcyjne, więc stosuje się do niego tę samą kontrolę dostępu i to samo oczyszczanie danych co na produkcji.

## Powiązane

- [Przegląd zgodności](/pl/docs/legal-overview)
- [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations)
- [Reagowanie na incydenty bezpieczeństwa](/pl/docs/security-incident-response)
