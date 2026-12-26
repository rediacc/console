---
title: "Aplikacja mobilna"
description: "Alerty w przeglądarce i w aplikacji ze sklepu, ustawienie serwera, odblokowanie telefonem i niepodpisane wersje testowe aplikacji Rediacc."
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: pl
sourceHash: "3f0caea4971b12db"
---

# Aplikacja mobilna

Aplikacja Rediacc to cienka natywna powłoka wokół portalu. Otwiera portal serwera, na którym jest konto, więc każdy ekran odpowiada temu serwerowi.

## Alerty

Alerty zawierają tylko identyfikatory, nigdy dane repozytoriów, i otwierają zatwierdzenie, sprawę lub czat automatyczny, który wskazują.

- **Alerty w przeglądarce** działają w każdej instalacji. Portal można zainstalować z przeglądarki jako aplikację, a przeglądarka pokazuje powiadomienie systemowe nawet przy zamkniętej karcie. Włącz je na karcie ustawień.
- **Alerty aplikacji ze sklepu** to natywne powiadomienia wysyłane z chmury Rediacc. Instalacje prowadzone przez firmę przekazują je dopiero po włączeniu przekaźnika przez administratora. Przekaźnik przenosi identyfikator instalacji i identyfikator, z którego nic nie wynika, nigdy treść.

## Wybór serwera

Na pierwszym ekranie wybierasz serwer Rediacc, na którym jest konto. Chmura Rediacc oferuje eu, us i asia. Firma prowadząca Rediacc samodzielnie podaje własny adres, na przykład `https://portal.example.com`. Przed zapisaniem adres jest sprawdzany z publicznymi informacjami serwera i wersją jego API. Można zapisać kilka serwerów, a aplikacja otwiera wybrany.

## Odblokowanie telefonem

Do odblokowania konfiguracji służy klucz dostępu w telefonie. Klucz jest odblokowywany w telefonie i serwer nigdy go nie widzi. Na własnym serwerze iOS loguje przez systemowe okno uwierzytelniania w przeglądarce, na stronach tego serwera.

## Niepodpisane wersje

Dopóki nie ma kont w sklepach, wersje testowe są niepodpisane: debugowy plik APK dla Androida, pakiet dla Androida i wersja dla symulatora iOS. Są wymienione na [stronie pobierania](/pl/downloads) wraz z sumami kontrolnymi SHA-256. Przed instalacją sprawdź plik z jego sumą kontrolną. Wersje dla Androida działają w emulatorze z testowym dostawcą danych uwierzytelniających, więc odblokowanie jest testowane bez fizycznego telefonu.
