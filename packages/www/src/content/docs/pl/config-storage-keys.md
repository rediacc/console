---
title: Klucze magazynu konfiguracji i odzyskiwanie
description: Klucze odblokowujące, klucze zatwierdzające, zestaw odzyskiwania, członkowie i zmiana klucza organizacji
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: pl
sourceHash: "4b0fbbc67679a59f"
---

# Klucze i odzyskiwanie

Każdy członek otwiera konfigurację własnymi kluczami odblokowującymi, a niebezpieczne polecenia zatwierdza kluczem zatwierdzającym. Ta strona opisuje rodzaje kluczy, zestaw odzyskiwania, zarządzanie członkami i zmianę klucza organizacji. Konfigurację początkową opisuje strona [Magazyn konfiguracji](/pl/docs/config-storage).

## Rodzaje kluczy

| Rola | Które klucze dostępu | Do czego służy |
|---|---|---|
| **Klucz odblokowujący** | Klucz dostępu, który generuje sekret PRF | Otwiera konfigurację |
| **Klucz zatwierdzający** | Dowolny klucz dostępu | Podpisuje zatwierdzenia niebezpiecznych poleceń |
| **Kod odzyskiwania** | Kod `RC1-` z zestawu odzyskiwania | Otwiera konfigurację, gdy nie masz pod ręką klucza odblokowującego |

Organizacja może włączyć opcję **Wymagaj kluczy dostępu** na stronie Sejf. Członkowie odblokowują wtedy konfigurację kluczem dostępu, a kod odzyskiwania jest jedynym innym sposobem. Klucze odblokowujące dodaje się i usuwa na stronie Sejf bez ponownego szyfrowania czegokolwiek.

## Zgodność kluczy dostępu

| Dostawca | Klucz odblokowujący | Klucz zatwierdzający |
|---|:---:|:---:|
| YubiKey i inne klucze bezpieczeństwa FIDO2 | Tak | Tak |
| Pęk kluczy iCloud (macOS 15+, iOS 18+) | Tak | Tak |
| Menedżer haseł Google | Tak | Tak |
| 1Password, Dashlane | Tak | Tak |
| Rozszerzenie Bitwarden | Nie | Tak |
| Windows Hello | Nie | Tak |

Komputer bez lokalnego uwierzytelniacza z obsługą PRF może korzystać z telefonu: przeglądarka wyświetla kod QR, a telefon zatwierdza żądanie. Hybrydowe PRF wymaga iOS 18.4+ lub aktualnego Androida.

## Zestaw odzyskiwania

Przy rejestracji każdy członek otrzymuje zestaw z nazwą magazynu, adresem e-mail konta, kodem, kodem QR tego kodu i instrukcją odzyskiwania. Zanim przejdzie dalej, musi potwierdzić zapisanie zestawu: podać 4 ostatnie znaki kodu lub zeskanować jego kod QR. Użycie kodu odzyskiwania powoduje powiadomienie każdego członka magazynu, a osoba, która go użyła, zachowuje kod lub wymienia go na nowy.

## Zabezpieczenie przed utratą dostępu

Serwer odmawia usunięcia klucza odblokowującego, usunięcia członka i nie przyjmuje jego odejścia, jeśli zostałoby mniej niż dwóch posiadaczy kluczy i żadnego kodu odzyskiwania. Sekrety maszyn i dostępy agentów nie liczą się jako posiadacze kluczy. Jeśli ostatni posiadacz klucza straci wszystkie klucze odblokowujące i zestaw, magazynu nie da się odzyskać.

## Członkowie

Członkami zarządzasz na stronie **Członkowie sejfu** w portalu.

1. **Dodanie.** Nowy członek tworzy w przeglądarce parę kluczy, a odblokowana przeglądarka administratora pieczętuje dla niego klucz organizacji.
2. **Weryfikacja.** Zanim klucz zostanie udostępniony, członek odczytuje kod z własnego ekranu, przez telefon lub osobiście, a administrator go wpisuje. Następnie administrator odczytuje kod sejfu, a członek wpisuje go przed otwarciem klucza. Portal pokazuje oba kody na stronie z metodami odblokowania.
3. **Usunięcie.** Klucze i tokeny członka są natychmiast usuwane. Wymagane jest uwierzytelnianie dwuskładnikowe i ponowne uwierzytelnienie.

## Zmiana klucza organizacji

Użyj strony Sejf lub uruchom:

```bash
rdc vault rotate-key
```

- Nowy klucz otrzymuje każdy członek, którego kod wpisał administrator. Każda z tych osób przy następnym odblokowaniu wpisuje kod sejfu, który odczytuje administrator. Wszystkich pozostałych trzeba zaprosić ponownie.
- Administrator, który odblokowuje konfigurację kluczem dostępu, najpierw zapisuje nowy zestaw odzyskiwania. Stary działa do zakończenia zmiany.
- Każda konfiguracja, jej historia i zasady są szyfrowane ponownie.
- Usunięci członkowie nie otrzymują niczego.
- Sekrety maszyn i dostępy agentów wygasają i trzeba je wydać ponownie.

Organizacja może zamiast tego wybrać opcję **Zaproś ponownie po zmianie klucza**: nowy klucz otrzymuje tylko administrator, a każdy inny członek dołącza ponownie przez zaproszenie.

## Powiązane

- [Magazyn konfiguracji](/pl/docs/config-storage)
- [Bezpieczeństwo magazynu konfiguracji](/pl/docs/config-storage-security)
- [Model bezpieczeństwa](/pl/docs/security-model)
