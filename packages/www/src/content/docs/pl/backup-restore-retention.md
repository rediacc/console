---
title: "Retencja kopii zapasowych i pamięć masowa"
description: "Określ, ile historii migawek przechowywać, opóźniaj operacje destrukcyjne i sprawdzaj, ile miejsca zajmują dane zachowane i czekające na usunięcie."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: pl
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Retencja kopii zapasowych i pamięć masowa

Serwer sam egzekwuje retencję w magazynie fragmentów, więc nie trzeba czyścić danych po stronie klienta. Zasady retencji należą do linii repozytorium: repozytorium i jego forki mają wspólną historię, a zasady ustawione dla nazwy obejmują całą tę rodzinę. Każdy strumień kopii zapasowych (jedno repozytorium na jednej maszynie) jest też chroniony osobno, więc retencja nigdy nie usuwa najnowszych migawek strumienia ani jego bieżącego punktu odniesienia, a fork czyszczący swoją historię nie może naruszyć minimum gwarantowanego innemu strumieniowi.

Jeśli nie określono żadnych zasad, obowiązują domyślne zasady serwera lub planu.

## Określanie zasad

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Sprawdź obowiązujące zasady i ich źródło poleceniem `rdc backup retention my-app`. Bez nazwy polecenie wypisuje tylko zasady, które zostały ustawione, a aplikacja i jej forki są w jednym wierszu.
2. Uruchom `preview`, aby zobaczyć, co usunęłoby następne czyszczenie i ile miejsca by zwolniło. Nic nie jest usuwane.
3. Uruchom `set` z co najmniej jedną regułą. `set` zastępuje wszystkie reguły, więc za każdym razem podaj całe zasady. `set` bez reguł jest odrzucane.
4. Uruchom `clear`, aby wrócić do zasad domyślnych. Obowiązują wtedy zasady domyślne, a one także usuwają starsze kopie zapasowe. Przy oknie opóźnionego usuwania zmiana może zacząć działać później.

| Reguła | Zachowuje |
|------|-------|
| `--keep-last <n>` | Najnowsze migawki |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Najnowszą migawkę z każdego z tylu okresów |
| `--keep-within <duration>` | Wszystkie migawki z podanego przedziału czasu liczonego od najnowszej migawki strumienia, na przykład `24h` |
| `--stream <id>` | Stosuje zasady do jednego strumienia |

Strategia może zawierać zasady dla swoich repozytoriów: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, a `--retention none` je usuwa. Zasady trafiają do aplikacji, które obejmuje sama strategia. Strategia obejmująca tylko fork nie ustawia żadnych zasad, ponieważ fork ma wspólną historię ze swoją aplikacją. Z tego samego powodu zasady ustawione dla aplikacji usuwają także stare kopie zapasowe jej forków.

Gdy dwie strategie z różnymi zasadami obejmują tę samą aplikację, nie są wysyłane ani jedne, ani drugie zasady, a `rdc backup schedule` wymienia obie strategie. Ustaw w nich to samo `--retention`, wyłącz aplikację z jednej z nich albo ustaw zasady dla samej aplikacji poleceniem `retention set`. Zasady, które już obowiązują, pozostają do tego czasu, a `rdc backup retention clear my-app` przywraca zasady domyślne.

Chronione są również najnowsze migawki, które przeszły weryfikację, zobacz [Weryfikacja i naprawa](/pl/docs/backup-restore-verify).

Pojedynczą migawkę usuwa `rdc backup snapshots delete my-app <snapshot-id>`. Dane używane tylko przez nią są usuwane 7 dni po upływie [opóźnienia usuwania](#delayed-destruction). Usunięcie migawki forka pod nazwą jego aplikacji jest odrzucane, więc podaj nazwę forka, na przykład `my-app:test`. Gdy repozytorium migawki nie ma już w konfiguracji, usuwa ją człowiek przy terminalu, wpisując jej identyfikator.

## Po usunięciu repozytorium

| Usunięto | Jego kopie zapasowe w chmurze |
|---------|-------------------|
| Aplikację, a człowiek zatwierdził to kluczem dostępu | Pozostają bez zmian do 7 dni po tym, jak maszyna przestanie przechowywać dysk, albo do końca [opóźnienia usuwania](#delayed-destruction), jeśli to później. Potem 3 najnowsze z każdego strumienia są przechowywane przez 90 dni, a następnie wygasają |
| Aplikację, a zrobił to skrypt lub AI, albo bez takiego zatwierdzenia | Pozostają i wliczają się do limitu planu, dopóki nie usunie ich człowiek |
| Aplikację poleceniem `rdc repo delete my-app --now --purge-backups` | Wszystkie są usuwane po upływie opóźnienia, także kopie jej forków. Może to zrobić tylko człowiek. W skrypcie aplikacja zostaje usunięta, jej kopie zapasowe pozostają, a polecenie kończy się błędem, który podaje polecenie, jakim człowiek może je usunąć |
| Fork | Pozostają i wliczają się do limitu planu, dopóki nie usunie ich człowiek albo nie usuną ich zasady retencji aplikacji |

Maszyna przechowuje dysk aplikacji przez co najmniej 7 dni, a z `--now` nie przechowuje go wcale.

Migawki usuniętego forka są przechowywane razem z migawkami jego aplikacji. Człowiek usuwa je pojedynczo, tak jak opisano wyżej. `rdc backup purge my-app` usuwa je wszystkie razem, ze wszystkimi kopiami zapasowymi aplikacji, gdy upłynie opóźnienie usuwania.

### Aplikacja jest już usunięta

Po usunięciu z `--now` polecenie `rdc backup purge my-app` nadal działa. Po każdym innym usunięciu nazwy aplikacji nie ma już w konfiguracji, więc jej kopie zapasowe usuwa się po identyfikatorze:

```bash
rdc backup purge --lineage <id>
```

1. Weź polecenie z identyfikatorem z tego, co wypisało usuwanie, albo uruchom `rdc backup purge my-app`, które je poda. `rdc backup usage` też wypisuje identyfikatory.
2. Wpisz identyfikator jeszcze raz, gdy polecenie o to poprosi.
3. Aby to cofnąć przed upływem opóźnienia, uruchom to samo polecenie z `--cancel`.

Gdy w konfiguracji są jeszcze forki aplikacji, ich kopie zapasowe też są usuwane i może to zrobić tylko człowiek przy terminalu. Aplikację bez kopii zapasowych można jeszcze przywrócić poleceniem `rdc repo undelete`, dopóki jej maszyna przechowuje dysk.

## Opóźnione usuwanie

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Przy oknie `D` dni (od 0 do 30, domyślnie 7) usunięcie migawki, wyczyszczenie repozytorium (`rdc backup purge`) i zmiana retencji, po której przechowuje się mniej, czekają `D` dni i do końca tego czasu można je cofnąć za pomocą `undelete` lub `purge --cancel`. Usuniętą migawkę można nadal przywracać, dopóki czeka, a właściciel i administratorzy są powiadamiani od razu. Zmiana, po której przechowuje się więcej, działa natychmiast. Wyczyszczenie usuwa dane, gdy okno się kończy. Po usunięciu migawki lub zmianie, po której przechowuje się mniej, dane są usuwane `D + 7` dni po żądaniu.

Ograniczenia: okno egzekwuje serwer kont, a nie magazyn obiektów, więc nie jest to pamięć masowa typu WORM. Nie chroni przed właścicielem lub administratorem, który je przeczeka, ani przed utratą samej pamięci masowej, gdy jest tylko jedno miejsce docelowe.

## Dane zachowane i czekające na usunięcie

`rdc backup usage` podaje dwie wartości. Live to dane, które można przywrócić z zachowanych migawek, i tylko one wliczają się do limitu planu. Waiting to dane czekające na usunięcie, do których nie odwołuje się już żadna zachowana migawka. Są przechowywane jeszcze przez 7 dni karencji i nie są naliczane.

Ilość danych czekających na usunięcie jest ograniczona do dwukrotności limitu planu. Po przekroczeniu tej granicy strumień, który zapisał kopię mniej niż 60 minut temu, nie może wysłać nowej, dopóki nadmiar nie zniknie, a takie uruchomienie nie dotrzymuje swojego [celu ochrony](/pl/docs/backup-restore-critical). Strumień działający co godzinę lub rzadziej nigdy nie jest odrzucany. `rdc backup reconcile --check` porównuje rejestr zapisanych bajtów z magazynem i kończy się kodem 1, gdy się różnią.

## Powiązane

- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Czyszczenie](/pl/docs/pruning)
- [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations)
