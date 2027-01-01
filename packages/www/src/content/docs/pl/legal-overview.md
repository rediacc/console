---
title: "Czego naprawdę wymaga zgodność z przepisami"
description: "Jak architektura self-hosted Rediacc odnosi się do głównych ram zgodności i gdzie odpowiedzialność pozostaje po stronie klienta."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: pl
sourceHash: "3ac5b816ec5cb564"
---

Rediacc działa na własnych maszynach klienta. Dane repozytoriów pozostają na tych maszynach podczas forków i wdrożeń, a klient jest zarówno ich administratorem, jak i podmiotem przetwarzającym. W odniesieniu do tego, co odczytują [hostowana usługa poleceń](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i czat AI, gdy klient z nich korzysta, podmiotem przetwarzającym jest Rediacc. Hostowane kopie zapasowe są przechowywane w postaci zaszyfrowanej, a klucze ma klient. Strony w tym dziale zestawiają możliwości techniczne Rediacc z konkretnymi przepisami i zawierają linki do oficjalnych tekstów.

Te strony opisują, jak architektura wspiera dane wymaganie. Żadna z nich nie jest poradą prawną ani certyfikacją. Zasady, procedury, szkolenia i audyty zewnętrzne pozostają zadaniem klienta.

## Ramy zgodności

| Ramy | Zakres | Strona |
|-----------|-------|------|
| RODO | Ochrona danych w UE | [RODO](/pl/docs/legal-gdpr) |
| SOC 2 | Kryteria usług zaufania | [SOC 2](/pl/docs/legal-soc2) |
| HIPAA | Informacje zdrowotne w USA | [HIPAA](/pl/docs/legal-hipaa) |
| CCPA | Prawa do prywatności w Kalifornii | [CCPA](/pl/docs/legal-ccpa) |
| ISO 27001 | Zabezpieczenia informacji | [ISO 27001](/pl/docs/legal-iso27001) |
| PCI DSS | Dane kart płatniczych | [PCI DSS](/pl/docs/legal-pci-dss) |
| NIS2 i DORA | Cyberbezpieczeństwo i odporność finansowa w UE | [NIS2 i DORA](/pl/docs/legal-nis2-dora) |
| Przepisy o lokalizacji danych | PIPL, LGPD, KVKK, PIPA i inne | [Suwerenność danych](/pl/docs/legal-data-sovereignty) |

## Wspólne podstawy

Każda strona o ramach zgodności odnosi się do tych samych możliwości.

- **Szyfrowanie w spoczynku.** Każde repozytorium jest szyfrowane w spoczynku własnym kluczem. Poświadczenia repozytoriów są przechowywane w konfiguracji klienta.
- **Izolacja.** Każde repozytorium działa we własnym demonie Docker z własną siecią, więc kontenery różnych repozytoriów nie komunikują się ze sobą.
- **Lokalne forki.** `rdc repo fork` tworzy w kilka sekund kopię na tej samej maszynie, bez przesyłania przez sieć.
- **Zaszyfrowane kopie zapasowe.** `rdc repo push` i `rdc repo pull` przenoszą zaszyfrowane woluminy przez SSH. Zobacz [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations).
- **Dziennik audytu.** Rejestrowane są uwierzytelnianie, tokeny API, operacje na magazynie konfiguracji, licencjonowanie i operacje CLI na maszynach. Administratorzy organizacji czytają go na stronie aktywności w portalu; eksport udostępnia na prośbę pomoc techniczna.
- **Opcjonalny magazyn konfiguracji.** Konfiguracje są szyfrowane po stronie klienta przed przesłaniem, a serwer przechowuje tylko szyfrogram. Zobacz [Magazyn konfiguracji](/pl/docs/config-storage).
- **Dowody z incydentów.** Plany płatne dodają liczenie terminów dla incydentów. Rekordy przepływów sieciowych dla każdego repozytorium są planowane i na kontach hostowanych przez Rediacc nie są jeszcze dostępne. Zobacz [Reagowanie na incydenty](/pl/docs/incident-response).

## Czego to nie obejmuje

Usługę konta (portal, licencjonowanie, dziennik audytu, magazyn konfiguracji) prowadzi Rediacc w infrastrukturze Cloudflare, firmy z USA. Usługa przetwarza dane konta, takie jak adresy e-mail członków i zdarzenia audytu. O tym, gdzie te dane się znajdują, decyduje wybrany region: zobacz [Regiony danych](/pl/docs/data-regions).

## Akceptacja regulaminu

Strona Regulamin pod adresem **/account/terms** zapisuje, że członek zaakceptował aktualny Regulamin. Pojawia się, gdy zaczyna obowiązywać nowa wersja. Kto już zaakceptował Regulamin, widzi zaakceptowaną wersję z przyciskiem **Kontynuuj**.

- **Akceptuję i kontynuuję** zapisuje akceptację aktualnej wersji i wraca na żądaną stronę.
- **Przejrzyj** otwiera opublikowany Regulamin i Politykę prywatności, z informacji o aktualizacji oraz z karty Informacje prawne w ustawieniach konta. Karta zawiera też listę wszystkich opublikowanych wersji i datę akceptacji przez członka.

## Powiązane

- [Architektura](/pl/docs/architecture)
- [Repozytoria](/pl/docs/repositories)
- [Bezpieczeństwo konta](/pl/docs/account-security)
