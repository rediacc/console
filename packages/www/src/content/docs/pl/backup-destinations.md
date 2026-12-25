---
title: "Miejsca docelowe kopii zapasowych"
description: "Wysyłaj każdą strategię kopii zapasowych do więcej niż jednego magazynu, przywracaj z magazynu z najlepszą migawką i czytaj osobny wiersz stanu dla każdego miejsca docelowego."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: pl
sourceHash: "b01b885de3164b32"
---

# Miejsca docelowe kopii zapasowych

Strategia kopii zapasowych może zapisywać do więcej niż jednego magazynu. Każde miejsce docelowe to osobny punkt przywracania z własną migawką i wierszem stanu, więc awaria jednego magazynu nie psuje innych. Wszystkie magazyny należą do jednego konta.

## Magazyny

Każda subskrypcja ma magazyn o nazwie `home`, do którego trafiają migawki, gdy miejsce docelowe nie wskazuje magazynu. Można zarejestrować magazyny dwóch innych rodzajów.

- `hosted-r2`: drugi region hostowany. Rejestracja wymaga identyfikatora i regionu.
- `customer-s3`: zasobnik w S3, RustFS lub dowolnej usłudze zgodnej z S3. Rejestracja wymaga identyfikatora, punktu końcowego HTTPS, zasobnika, regionu podpisywania (domyślnie `us-east-1`) i jednej pary kluczy dostępu.

Maszyna nigdy nie przechowuje kluczy do zasobnika klienta, tylko krótkotrwałe adresy URL do jednego magazynu.

Rejestracja to wywołanie API konta, a nie polecenie `rdc`: `POST /backups/stores` rejestruje, `GET /backups/stores` wyświetla listę, a `DELETE /backups/stores/<id>` wycofuje. Zmiany wymagają tokena API z zakresem `backup:manage`, utworzonego przez obecnego właściciela lub administratora organizacji, a wyświetlanie listy wymaga `backup:read`. Każda zmiana trafia do dziennika audytu, a żadna lista nie pokazuje sekretu.

Serwer sprawdza magazyn przed jego przyjęciem. Magazyny, które nie wymuszają sum kontrolnych, są odrzucane, punkt końcowy musi używać HTTPS na porcie 443 i nie może znajdować się w sieci wewnętrznej, a magazyn, który odmawia usuwania, jest rejestrowany z wyłączonym czyszczeniem. Zarejestrowanie istniejącego identyfikatora wymienia jego dane uwierzytelniające. Nie można wycofać magazynu, dopóki wskazuje go włączone miejsce docelowe, a `home` nie można wycofać.

Plan ogranicza liczbę magazynów, wliczając `home`: 1 z licencją Free, 2 w planie Free, 3 w Professional, 5 w Business i 10 w Enterprise.

## Wskazanie magazynu dla miejsca docelowego

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` wymaga `--destination` i domyślnie ma wartość `home`. Dwa włączone miejsca docelowe jednej strategii nie mogą wskazywać tego samego magazynu, a niezarejestrowany magazyn jest odrzucany wraz z listą zarejestrowanych identyfikatorów.

Każde zaplanowane uruchomienie tworzy jedną migawkę dla każdego włączonego miejsca docelowego, w kolejności deklaracji. Nieudane miejsce docelowe nie powoduje pominięcia następnego, a uruchomienie i tak kończy się kodem różnym od zera. `--replicate-from <storeId>` zamienia miejsce docelowe w replikę, którą serwer kont wypełnia z innego magazynu, więc maszyna niczego do niej nie przesyła.

## Przywracanie z magazynu

`backup restore`, `backup browse --at` i `backup download --store` przyjmują `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Bez `--from` serwer kont ustala kolejność magazynów, które przechowują tę linię migawek. Pierwszy jest ten, którego najnowsza migawka przeszła ostatnią weryfikację. Polecenie zaczyna od niego i przechodzi dalej, gdy błąd leży po stronie magazynu: błąd serwera, odmowa dostępu lub punkt końcowy, który nie odpowiada. Brakująca, wygasła lub uszkodzona migawka wygląda wszędzie tak samo, więc wtedy wyświetlany jest ten błąd. Z `--from` odczytywany jest tylko wskazany magazyn. Jeśli nie da się odczytać tej kolejności, używany jest `home`.

## Stan dla każdego miejsca docelowego

`rdc backup status` wypisuje po jednym wierszu dla każdego miejsca docelowego: magazyn, jego ostatnie uruchomienie i wynik, najnowszą migawkę, ostatni wynik weryfikacji i informację, czy czyszczenie jest włączone. Najnowsza migawka to najnowsza spośród migawek wszystkich repozytoriów na maszynie, dlatego dwie kolejne kolumny wymieniają pojedyncze repozytoria: `stopped` te, których własna kopia zapasowa jest opóźniona, a `noBackup` te, które nie mają własnej kopii. Zatrzymana kopia zapasowa kończy polecenie kodem wyjścia 1. Brakująca nie, ponieważ harmonogram może celowo pomijać repozytorium. Magazyn, o którym konto nie może nic powiedzieć, pokazuje `-`, a sprawdzanie pominiętych uruchomień działa osobno dla każdego magazynu.

## Limit i czyszczenie

Magazyny hostowane liczą się do limitu planu według fizycznie unikalnych zapisanych bajtów, które pokazuje `rdc backup usage`. Bajty w zasobniku klienta nie są liczone, ale przechowywane dla niego metadane są mierzone tak jak dla magazynu hostowanego.

Magazyn z wyłączonym czyszczeniem zachowuje każdy obiekt. Wygasłe migawki przestają być oferowane do przywracania, a zasobnik rośnie, dopóki ten sam identyfikator nie zostanie zarejestrowany ponownie z kluczami, które pozwalają usuwać.

## Powiązane

- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Retencja i pamięć masowa](/pl/docs/backup-restore-retention)
- [Zaplanowane kopie zapasowe](/pl/docs/backup-restore-schedules)
