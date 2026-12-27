---
title: Zasoby w portalu
description: "Sprawdź jednym rzutem oka, czy każdy serwer działa dobrze: karta stanu na każdą maszynę oraz zużycie magazynu kopii, maszyn i kredytów AI."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: pl
sourceHash: "b94650f63e22fd33"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Zasoby w portalu

Zasoby to strona główna portalu pod adresem **/account/dashboard**. Od razu odpowiada na dwa pytania: jaka część planu jest wykorzystana i czy każda maszyna jest sprawna.

## Pasek zużycia

Pasek nad kartami zawiera trzy kafelki w tej kolejności:

- **Magazyn kopii** pokazuje zajęte miejsce na hostowane kopie zapasowe z limitu planu. Gdy maszyny zgłaszają nieudane kopie z ostatnich 24 godzin, kafelek dodaje ich liczbę i liczbę maszyn, które odpowiedziały.
- **Maszyny** pokazuje, ile maszyn się liczy, ile obejmuje plan i ile jest nowych. Nowa maszyna zaczyna się liczyć po 7 dniach.
- **Kredyty AI** pokazuje pozostałe kredyty albo `Using your own provider`, gdy organizacja korzysta z własnego dostawcy modeli.

Każdy kafelek wypełnia się, gdy przyjdzie jego odpowiedź, więc wolna odpowiedź nie blokuje pozostałych.

## Karty maszyn

Pod paskiem każda maszyna z odblokowanej konfiguracji ma jedną kartę. Karta maszyny dostępnej w sieci pokazuje:

- Wskaźniki **Magazyn danych**, **Pamięć** i **Kontenery**.
- System operacyjny, liczbę vCPU i czas działania.
- Repozytoria pogrupowane według stanu: działające, zamontowane lub zatrzymane.
- **Kopie zapasowe**, czyli liczbę repozytoriów z utworzoną i zweryfikowaną kopią, wiek ostatniego uruchomienia oraz ostrzeżenie, gdy działające repozytorium nie ma kopii.
- Etykiety z certyfikatami i ich najbliższym wygaśnięciem, ostatnim czyszczeniem (scrub) pamięci masowej i ważnymi licencjami.

Maszyna, która nie odpowiada, ma kartę Offline z podpowiedzią, aby sprawdzić, czy jest włączona i osiągalna. Przycisk odświeżania na karcie odczytuje ponownie tylko tę maszynę. **Zobacz maszynę** otwiera stronę tej maszyny.

Karty wymagają odblokowanej konfiguracji. Gdy jest zablokowana, strona pokazuje zamiast nich informację o blokadzie. Gdy plan nie obejmuje konsoli internetowej, strona pokazuje link do planu, a gdy odblokowana konfiguracja nie zawiera żadnej maszyny, informuje o tym.

## Poproś o więcej

Każdy kafelek zużycia ma dla administratorów organizacji przycisk **Poproś o więcej**. Otwiera on okno z pytaniem o potrzebną ilość i opcjonalną notatkę. Wysłanie rejestruje wniosek, a kafelek pokazuje wtedy oczekującą ilość zamiast przycisku. Jednocześnie otwarty może być tylko jeden wniosek każdego rodzaju.
