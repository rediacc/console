---
title: "Zgodność z RODO"
description: "Jak architektura Rediacc, działająca na własnych serwerach klienta, odpowiada wymogom RODO dotyczącym ochrony danych i prywatności."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: pl
sourceHash: "4e6639f4d91efa43"
---

Ogólne rozporządzenie o ochronie danych (RODO) reguluje, jak dane osobowe osób w UE są zbierane, przetwarzane i przechowywane. Pełny tekst: [Rozporządzenie (UE) 2016/679](https://gdpr-info.eu/).

Rediacc działa na własnych serwerach klienta, więc dane repozytoriów zostają na maszynach klienta, a klient decyduje, co zawierają. Ta strona przypisuje odpowiednie artykuły do działania produktu. Odpowiedzialność prawna pozostaje po stronie administratora.

## Przegląd artykułów

| Artykuł | Wymóg | Możliwości Rediacc |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), zasady | Minimalizacja, integralność, poufność | Forki powstają na tej samej maszynie, bez przesyłania przez sieć. Każde repozytorium jest szyfrowane w spoczynku własnym kluczem. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), usunięcie | Usunięcie danych osobowych na żądanie | `rdc repo delete` usuwa repozytorium i jego dane z maszyny. O kopiach zapasowych piszemy niżej w sekcji Usuwanie. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), prywatność w fazie projektowania | Prywatność domyślnie | Szyfrowanie jest zawsze włączone. Repozytoria są od siebie odizolowane. Magazyn konfiguracji jest szyfrowany po stronie klienta. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), podmiot przetwarzający | Przetwarzanie przez strony trzecie | Forki i klony zostają na maszynach klienta. Kopie zapasowe trafiają do miejsc wybranych przez klienta. Hostowany magazyn Rediacc działa w Cloudflare, amerykańskiej firmie, i otrzymuje je zaszyfrowane. W odniesieniu do tego, co odczytują hostowana usługa poleceń i czat AI, podmiotem przetwarzającym jest Rediacc. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), rejestr | Rejestr czynności przetwarzania | Dziennik audytu obejmuje uwierzytelnianie, tokeny API, operacje magazynu konfiguracji, licencjonowanie i operacje na maszynach, z eksportem JSON ze strony aktywności portalu. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), bezpieczeństwo | Odpowiednie środki techniczne | Szyfrowanie w spoczynku, izolacja każdego repozytorium, dostęp do maszyn tylko przez SSH, tokeny API o ograniczonym zakresie i opcjonalne uwierzytelnianie dwuskładnikowe. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), zgłaszanie naruszeń | Zgłoszenie w ciągu 72 godzin | Zegary incydentu odliczają 72 godziny od stwierdzenia naruszenia, a etapowe raporty przypisują swoje pola do art. 33 ust. 3. |

## Usuwanie

`rdc repo delete` usuwa wolumin repozytorium na maszynie. Dwie rzeczy istnieją dłużej, jeśli się nimi nie zajmiesz:

- **Kopie zapasowe w chmurze** wygasają według własnego harmonogramu. Dodaj `--purge-backups`, aby usunąć je wcześniej: usuwanie zaczyna się, gdy kończy się okres [opóźnionego usuwania](/pl/docs/backup-restore-retention#delayed-destruction) ustawiony na koncie, domyślnie po 7 dniach. Przy opóźnieniu 0 zaczyna się od razu.
- **Zarchiwizowane wpisy konfiguracji.** Wpis konfiguracji usuniętego forka można przywrócić, dopóki nie zostanie trwale usunięty poleceniem `rdc repo admin archive purge <name>`, które usuwa też jego klucz dysku.

Kopie na innych maszynach, kopie zapasowe w innych miejscach i eksporty klient musi usunąć sam.

## Zgłaszanie naruszeń

W planach płatnych Incident Response po ogłoszeniu incydentu uruchamia zegary 24 godzin i 72 godzin. Miesiąc na sprawozdanie końcowe liczy się od zgłoszenia go właściwemu organowi. Zapisy przepływów sieciowych dla wybranych repozytoriów są planowane i na kontach hostowanych przez Rediacc nie są jeszcze dostępne. Pokazują ilość danych i ich cel, a nie treść. To, czy naruszenie podlega zgłoszeniu i co się zgłasza, pozostaje oceną administratora. Zobacz [Raporty o incydentach](/pl/docs/incident-reports).

## Kopie nieprodukcyjne

Fork produkcji zawiera dane produkcyjne. Hak `up()` w Rediaccfile może po utworzeniu forka uruchomić skrypty oczyszczające, na przykład usuwające dane osobowe z baz danych i tokeny z sesji, dzięki czemu kopie deweloperskie mają strukturę bez tożsamości. Rediacc nie uruchamia takich skryptów automatycznie; to skrypty klienta.

## Administrator i podmiot przetwarzający

W przypadku danych repozytoriów klient jest administratorem i podmiotem przetwarzającym. W odniesieniu do tego, co [hostowana usługa poleceń](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i czat AI odczytują z repozytoriów, podmiotem przetwarzającym jest Rediacc. Jeżeli organizacja zaakceptowała tekst dotyczący Rediacc AI, na czat odpowiada Anthropic Ireland, Limited jako podmiot podprzetwarzający Rediacc, a Cloudflare, Inc. przekazuje go dalej. Rediacc prowadzi usługę kont, która przetwarza dane kont, takie jak adresy e-mail członków, zapisy licencyjne i zdarzenia audytu, oraz przechowuje konfiguracje i hostowane kopie zapasowe zaszyfrowane kluczami należącymi do klienta. Usługa działa w Cloudflare, amerykańskiej firmie, chyba że klient prowadzi ją na własnym serwerze. Wybór regionu jest nieodwracalny: zobacz [Regiony danych](/pl/docs/data-regions).

## Powiązane

- [Przegląd zgodności](/pl/docs/legal-overview)
- [Suwerenność danych](/pl/docs/legal-data-sovereignty)
- [Magazyn konfiguracji](/pl/docs/config-storage)
