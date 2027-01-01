---
title: "Model bezpieczeństwa: zatwierdzenia, zmiana klucza i odzyskiwanie"
description: "Dlaczego niektóre polecenia proszą o potwierdzenie kluczem dostępu, jak zezwolić na nie maksymalnie na 8 godzin, co powoduje zmiana klucza i co da się odzyskać."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: pl
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Model bezpieczeństwa: zatwierdzenia, zmiana klucza i odzyskiwanie

Ta strona opisuje klucze dostępu, które odblokowują i zatwierdzają, tryby zatwierdzania niebezpiecznych poleceń, zmianę klucza i odzyskiwanie. Szerszy model opisuje [Model bezpieczeństwa](/pl/docs/security-model).

## Role kluczy dostępu

| Rola | Klucz dostępu | Przeznaczenie |
|---|---|---|
| Klucz odblokowujący | Klucz dostępu z PRF: klucz bezpieczeństwa, telefon, pęk kluczy iCloud, Menedżer haseł Google, 1Password | Otwiera konfigurację |
| Klucz zatwierdzający | Dowolny klucz dostępu, także z Bitwarden | Podpisuje zatwierdzenia; nigdy nie otwiera konfiguracji |

Domyślnie jeden klucz dostępu robi jedno i drugie, jeśli potrafi odblokowywać. Członek lub organizacja może wymagać osobnego klucza zatwierdzającego. Każdy członek przechowuje kod odzyskiwania. Zalecany jest osobny klucz zatwierdzający na innym urządzeniu.

## Zatwierdzenia

- **Tryb bezpieczny (domyślny).** Jedno potwierdzenie na każde niebezpieczne polecenie. Każde zatwierdzenie podpisuje dokładnie to polecenie i jest ważne tylko raz.
- **Niebezpieczne zezwolenie.** Włącza je organizacja (domyślnie wyłączone). Członek uruchamia je na okres od 15 minut do 8 godzin. W tym czasie niebezpieczne polecenia wykonują się bez potwierdzenia, poza wyjątkami opisanymi niżej. Gdy jest włączone, widoczny jest baner, a kończy się po zablokowaniu konfiguracji.
- **Poza zakresem.** Repozytoria nadrzędne i usuwanie całych repozytoriów wymagają zatwierdzenia także przy włączonym Niebezpiecznym zezwoleniu, a Niebezpieczne zezwolenie nie obejmuje poleceń proponowanych przez AI. Przed niektórymi krokami AI pyta członka, a inne kroki mogą się wykonać bez pytania.
- **Zadania cykliczne.** Kontrole bezpieczeństwa, kopie zapasowe i kontrole stanu stosują tylko te rodzaje napraw, które administrator zatwierdził z góry, na zatwierdzonych maszynach i repozytoriach. Wszystko inne czeka na człowieka.

## Które polecenia wymagają klucza dostępu

W konsoli internetowej te polecenia wymagają klucza dostępu. Każde inne polecenie działa bez niego. Podgląd (`--dry-run` lub polecenie, które tylko pokazuje podgląd, dopóki nie zostanie podane `--apply`) niczego nie zmienia i nie wymaga klucza dostępu.

| Obszar | Polecenia |
|---|---|
| Repozytoria | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Kopie zapasowe | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Maszyny | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Klastry i magazyny danych | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfiguracja i sejf | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Inne | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Niektóre polecenia wymagają go tylko w określonych przypadkach:

- **Na oryginalnym repozytorium, nie na kopii:** `repo merge` i `repo pull`.
- **Z opcją, która kupuje maszynę:** `repo push --provision` i `repo migrate --provision`.
- **Z opcją, która odrzuca dane:** `ops up --discard-snapshots` i `ops up --discard-disks`.
- **Z opcją, która pozwala poleceniu dla maszyny zrobić więcej:** `machine repair --with-backup`, `machine repair --window-override` i `machine restart-services --include-docker`.
- **Z hasłem do pierwszego logowania na maszynie:** `machine add --password`.

Lista mówi, jak potwierdza się polecenie, a nie że każde polecenie można uruchomić w konsoli internetowej.

### rdc w terminalu

Organizacja może ustawić, żeby `rdc` wymagał klucza dostępu także w terminalu. Służy do tego przełącznik **Wymagaj klucza dostępu w terminalu** na stronie Bezpieczeństwo organizacji. W organizacjach utworzonych od wersji 5.0.0 jest on od początku włączony, a w starszych od początku wyłączony. Właściciel lub administrator włącza go po potwierdzeniu swojej tożsamości, a wyłącza kluczem dostępu.

Gdy przełącznik jest włączony:

- `rdc` wymaga klucza dostępu przy tych samych poleceniach co konsola internetowa, a także wtedy, gdy polecenie pokazuje sekret (`--reveal`) lub łączy konfigurację za pomocą sekretu maszyny (`vault enable --machine-secret`).
- `rdc` wypisuje link i kod do porównania. Otwórz link w przeglądarce lub na telefonie, porównaj kod i potwierdź kluczem dostępu. Wtedy polecenie wykonuje się dalej.
- Klucza dostępu wymaga tylko konfiguracja z sejfu. Konfiguracja, która jest zwykłym plikiem na komputerze, nigdy go nie wymaga.
- Skrypt, harmonogram i komputer połączony za pomocą sekretu maszyny nie mogą uruchamiać tych poleceń, ponieważ nie ma tam nikogo, kto mógłby odpowiedzieć. `rdc` od razu kończy działanie z błędem. Jedyne rozwiązanie dla nich to wyłączenie przełącznika dla całej organizacji.
- Osoba bez klucza dostępu od razu otrzymuje błąd. Dodaje klucz dostępu na stronie Sejf i uruchamia polecenie ponownie. Kto jest jedynym właścicielem organizacji i nie ma klucza dostępu, najpierw robi to samo, także po to, aby wyłączyć przełącznik.

Przełącznik chroni przed pomyłkami. Nie zatrzyma osoby, która ma skradzione urządzenie: `rdc` w wersji starszej niż 5.0.0 nie pyta o klucz dostępu, a przerobiony przez kogoś może to pytanie pominąć. Chroń urządzenia szyfrowaniem dysku i blokadą ekranu, a utracone urządzenie od razu usuń.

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
| Utracony klucz odblokowujący, osobny klucz zatwierdzający pod ręką | Odblokuj zestawem odzyskiwania, usuń utracony klucz kluczem zatwierdzającym, a potem dodaj nowy klucz odblokowujący |
| Utracony klucz odblokowujący, brak klucza zatwierdzającego | Odblokuj zestawem odzyskiwania i zgłoś utratę klucza na stronie **Sloty kluczy**. Można go usunąć po 3 do 7 dniach, a potem dodaj nowy klucz odblokowujący |
| Utracony zestaw | Wygeneruj go ponownie za pomocą działającego klucza odblokowującego; stary wydruk przestaje działać |
| Utracone wszystko | Właściciel lub administrator dodaje członka ponownie |
| Ostatni posiadacz klucza traci wszystko | Nie do odzyskania, dlatego prosimy o zestaw odzyskiwania i drugiego posiadacza klucza |
| Usunięty członek | Jego klucze i tokeny są natychmiast usuwane |

Serwer odmawia usunięcia klucza odblokowującego, usunięcia członka lub jego odejścia, jeśli zostałoby mniej niż dwóch posiadaczy klucza i żadnego kodu odzyskiwania.

## Powiązane

- [Model bezpieczeństwa](/pl/docs/security-model)
- [Ostrzeżenia bezpieczeństwa](/pl/docs/security-advisories#approvals)
- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
