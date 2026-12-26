---
title: "Model bezpieczeństwa: zatwierdzenia, zmiana klucza i odzyskiwanie"
description: "Role kluczy dostępu, sposób zatwierdzania niebezpiecznych poleceń, skutki zmiany klucza organizacji i to, co da się odzyskać."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: pl
sourceHash: "96b3df9a9269fc57"
---

# Model bezpieczeństwa: zatwierdzenia, zmiana klucza i odzyskiwanie

Ta strona opisuje klucze dostępu, które odblokowują i zatwierdzają, tryby zatwierdzania niebezpiecznych poleceń, zmianę klucza i odzyskiwanie. Szerszy model opisuje [Model bezpieczeństwa](/pl/docs/security-model).

## Role kluczy dostępu

| Rola | Klucz dostępu | Przeznaczenie |
|---|---|---|
| Klucz odblokowujący | Klucz dostępu z PRF: klucz bezpieczeństwa, telefon, pęk kluczy iCloud, Menedżer haseł Google, 1Password | Otwiera konfigurację |
| Klucz zatwierdzający | Dowolny klucz dostępu, także z Bitwarden | Podpisuje zatwierdzenia; nigdy nie otwiera konfiguracji |

Domyślnie jeden klucz dostępu robi jedno i drugie, jeśli potrafi odblokowywać. Członek lub organizacja może wymagać osobnego klucza zatwierdzającego. Każdy członek przechowuje kod odzyskiwania i drugi klucz odblokowujący.

## Zatwierdzenia

- **Tryb bezpieczny (domyślny).** Jedno potwierdzenie na każde niebezpieczne polecenie. Każde zatwierdzenie podpisuje dokładnie to polecenie i jest ważne tylko raz.
- **Niebezpieczne zezwolenie.** Włącza je organizacja (domyślnie wyłączone). Członek uruchamia je na okres od 15 minut do 8 godzin, w tym czasie widoczny jest baner, a kończy się po zablokowaniu konfiguracji.
- **Poza zakresem.** Repozytoria nadrzędne i usuwanie całych repozytoriów wymagają zatwierdzenia także przy włączonym Niebezpiecznym zezwoleniu, a Niebezpieczne zezwolenie nie obejmuje poleceń proponowanych przez AI. Przed niektórymi krokami AI pyta członka, a inne kroki mogą się wykonać bez pytania.
- **Zadania cykliczne.** Kontrole bezpieczeństwa, kopie zapasowe i kontrole stanu stosują tylko te rodzaje napraw, które administrator zatwierdził z góry, na zatwierdzonych maszynach i repozytoriach. Wszystko inne czeka na człowieka.

## Zmiana klucza

Zmiana klucza organizacji ma cztery skutki:

1. Nowy klucz otrzymuje każdy obecny członek, którego kod porównał administrator.
2. Wszystkie konfiguracje i ich historia są szyfrowane nowymi kluczami.
3. Własny sekret serwera zostaje zastąpiony.
4. Usunięci członkowie nie otrzymują niczego.

Dwa kody porównuje się przez telefon lub osobiście: administrator wpisuje kod każdego członka, a każdy członek wpisuje kod sejfu, zanim nowy klucz zostanie użyty. Serwer nie pokazuje żadnego z tych kodów. Organizacja może zamiast tego po zmianie klucza ponownie zaprosić wszystkich członków.

## Co da się odzyskać

![Ścieżki odblokowania i odzyskiwania](/img/security-unlock-recovery.svg)

| Sytuacja | Odzyskiwanie |
|---|---|
| Utracone urządzenie | Odblokuj drugim kluczem odblokowującym, a potem dodaj zastępczy |
| Utracone klucze odblokowujące | Odblokuj zestawem odzyskiwania, a potem zarejestruj nowy klucz odblokowujący |
| Utracony zestaw | Wygeneruj go ponownie za pomocą działającego klucza odblokowującego; stary wydruk przestaje działać |
| Utracone wszystko | Właściciel lub administrator dodaje członka ponownie |
| Ostatni posiadacz klucza traci wszystko | Nie do odzyskania, dlatego prosimy o drugi klucz odblokowujący i drugiego posiadacza klucza |
| Usunięty członek | Jego klucze i tokeny są natychmiast usuwane |

Serwer odmawia usunięcia klucza odblokowującego, usunięcia członka lub jego odejścia, jeśli zostałoby mniej niż dwóch posiadaczy klucza i żadnego kodu odzyskiwania.

## Powiązane

- [Model bezpieczeństwa](/pl/docs/security-model)
- [Ostrzeżenia bezpieczeństwa](/pl/docs/security-advisories#approvals)
- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
