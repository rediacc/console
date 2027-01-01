---
title: "Model bezpieczeństwa"
description: "Kto co widzi w magazynie konfiguracji, jaki jest zakres kluczy, jak zatwierdza się niebezpieczne polecenia i co da się odzyskać."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: pl
sourceHash: "3b5fc7f8d9da3501"
---

# Model bezpieczeństwa

Ta strona mówi, co chroni magazyn konfiguracji, który klucz co otwiera, jak zatwierdza się niebezpieczne polecenia i co da się odzyskać. Konfigurację opisuje strona [Magazyn konfiguracji](/pl/docs/config-storage), a sesje i tokeny strona [Bezpieczeństwo konta i API](/pl/docs/account-security).

## Zasada

Jeden klucz organizacji szyfruje konfiguracje wszystkich zespołów, a gdy włączona jest [izolacja zespołów](/pl/docs/config-storage#team-isolation), każdy zespół ma własny klucz. Serwer przechowuje tylko szyfrogram. Nigdy nie ma żadnego z tych kluczy, sekretu odblokowującego członka ani klucza prywatnego członka, więc nie może odszyfrować konfiguracji. Hostowana usługa poleceń podczas pracy otwiera w swojej pamięci operacyjnej części konfiguracji. Na potrzeby czatu AI jest to cała konfiguracja, ale z kluczy dostawców AI tylko ten używany. [Co otwiera i na jak długo](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Kto co widzi

![Hierarchia kluczy](/img/security-key-hierarchy.svg)

![Kto widzi treść konfiguracji](/img/security-who-can-see.svg)

| Co ma atakujący | Czy widzi treść konfiguracji | Dlaczego |
|---|---|---|
| Tylko kopię bazy danych | Nie | Dane konfiguracji nie są przechowywane w bazie danych |
| Bazę danych i magazyn obiektów | Nie | Warstwy po stronie serwera nie wystarczą bez klucza odblokowującego członka |
| Pełne przejęcie serwera | Nie na podstawie przechowywanych danych | Na serwerze nie ma klucza organizacji, sekretu odblokowującego ani klucza prywatnego. Serwer, który podaje zmienioną aplikację internetową, może użyć klucza, gdy konfiguracja jest odblokowana ([Czego nie zatrzyma żaden projekt](/pl/docs/security-model-console#what-no-design-can-stop)) |
| Urządzenie usuniętego członka | To, co już pobrano | Następna zmiana klucza nic mu nie daje |
| Wyciekłe poświadczenie agenta | Najwyżej jedną konfigurację, jako ten użytkownik | Zobacz [Model bezpieczeństwa: agenci i zasady](/pl/docs/security-model-agents) |

Serwer nadal widzi metadane (identyfikatory konfiguracji, zespoły, wersje, znaczniki czasu, rozmiary) i może odrzucać lub opóźniać żądania oraz usuwać konfiguracje. Każdy zapisany blok danych jest związany ze swoim magazynem, konfiguracją, zespołem i wersją, więc serwer nie może go niezauważenie podmienić ani edytować, a CLI odrzuca wersję starszą niż ta, którą już widziało.

## Zakres kluczy

![Zakres kluczy](/img/security-key-scope.svg)

- Domyślnie jeden magazyn konfiguracji i jeden klucz organizacji na organizację. Zespoły to wtedy kontrola dostępu po stronie serwera, a nie osobne klucze. Przy [izolacji zespołów](/pl/docs/config-storage#team-isolation) każdy zespół ma własny magazyn i klucz.
- Każdy członek ma klucz osobisty, który daje dostęp do klucza organizacji, a otwiera go każdy ze sposobów odblokowania, jakie ma członek: klucz odblokowujący lub kod odzyskiwania.
- Każda konfiguracja ma własny klucz treści, więc dostęp do jednej konfiguracji nie otwiera żadnej innej.
- Sekret maszyny rejestruje jedną maszynę bez interfejsu graficznego i działa jako członek, który go utworzył.

## Zatwierdzenia i klucze dostępu

Każde niebezpieczne polecenie wymaga jednego potwierdzenia kluczem zatwierdzającym, a organizacja może dopuścić czasowe wyjątki. Role i tryby opisuje strona [Model bezpieczeństwa: zatwierdzenia, zmiana klucza i odzyskiwanie](/pl/docs/security-model-approvals). Każdy członek przechowuje kod odzyskiwania. Zalecany jest osobny klucz zatwierdzający na innym urządzeniu.

## Zasady organizacji

Zasady organizacji, zawężone przez zasady zespołu, to górna granica tego, co może robić agent. Są przechowywane w postaci zaszyfrowanej, więc serwer nie może ich odczytać. Zapisują je tylko właściciele i administratorzy (oraz administratorzy zespołu dla swojego zespołu), z 2FA, sesją z podwyższonymi uprawnieniami i zatwierdzeniem. Szczegóły opisuje strona [Model bezpieczeństwa: agenci i zasady](/pl/docs/security-model-agents#policy).

## Agenci i zdalne MCP

Zdalny adres URL MCP wskazuje dostęp agenta i nie zawiera żadnego klucza. Poświadczenie jest przesyłane w nagłówku, a poświadczenie w adresie URL jest odrzucane. Dostęp agenta domyślnie wygasa po 7 dniach. Wyciekłe poświadczenie działa jako ten użytkownik na tej jednej konfiguracji, dopóki dostęp agenta nie wygaśnie lub nie zostanie unieważniony. Szczegóły opisuje strona [Model bezpieczeństwa: agenci i zasady](/pl/docs/security-model-agents#agents-and-remote-mcp).

## Zmiana klucza

Zmiana klucza organizacji szyfruje wszystkie konfiguracje nowymi kluczami, a usunięci członkowie nie otrzymują niczego ([szczegóły](/pl/docs/security-model-approvals#key-change)).

## Co da się odzyskać

Po utracie urządzenia lub klucza odblokowującego dostęp można odzyskać zestawem odzyskiwania. Członka, który stracił wszystko, właściciel lub administrator dodaje ponownie. Jeśli wszystko straci ostatni posiadacz klucza, niczego nie da się odzyskać. Zobacz [odzyskiwanie](/pl/docs/security-model-approvals#what-is-recoverable).

## Powiązane

- [Model bezpieczeństwa: agenci i zasady](/pl/docs/security-model-agents)
- [Model bezpieczeństwa: zatwierdzenia, zmiana klucza i odzyskiwanie](/pl/docs/security-model-approvals)
- [Model bezpieczeństwa: konsola, maszyny i przeglądarka](/pl/docs/security-model-console)
- [Magazyn konfiguracji](/pl/docs/config-storage)
- [Bezpieczeństwo konta i API](/pl/docs/account-security)
