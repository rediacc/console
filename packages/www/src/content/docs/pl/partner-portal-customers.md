---
title: Klienci, transakcje i oferty partnera
description: Jak partnerzy zarządzają klientami i licencjami testowymi, rejestrują transakcje i przygotowują oferty dla klientów.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: pl
sourceHash: "8923f161751aa8d1"
---

# Klienci, transakcje i oferty partnera

Te strony w **/account/partner** obejmują pracę handlową partnera: klientów, licencje testowe, zarejestrowane transakcje i oferty.

## Klienci

Strona **/account/partner/customers** zawiera listę organizacji, którymi zarządza partner, z wyszukiwaniem po firmie lub kontakcie. Wpisany adres nie tworzy konta i nie wysyła e-maila. Klient łączy się, przyjmując link:

1. Wybierz **Dodaj klienta** i wpisz firmę, osobę kontaktową i opcjonalnie e-mail kontaktowy. E-mail to tylko notatka.
2. Skopiuj link pokazany przez portal i wyślij go klientowi. Działa jeden raz, do pokazanej daty.
3. Klient otwiera link, loguje się na własne konto i przyjmuje zaproszenie. Przyjąć może tylko właściciel jego organizacji.

Klient jest wtedy pokazywany jako przyjęty, a nie oczekujący. Gdy klient oczekuje, **Utwórz nowy link** unieważnia starsze linki, a e-mail kontaktowy można zapisać lub poprawić. Klient należy tylko do jednego partnera.

### Cofnij błędne przyjęcie

Jeśli przyjęło niewłaściwe konto, administrator partnera otwiera stronę klienta i wybiera **Niewłaściwe konto?**. Klient znów oczekuje, stare linki przestają działać i można wysłać nowy. Portal odmawia tego, gdy klient ma aktywną licencję testową (najpierw ją unieważnij), wystawioną ofertę (najpierw ją zarchiwizuj) lub działającą płatną licencję (skontaktuj się z pomocą techniczną). Pomoc techniczna obsługuje też klienta połączonego, zanim powstały linki dla klientów.

## Licencje testowe

Strona klienta **/account/partner/customers/:id** pokazuje dane kontaktowe i licencje testowe. Poniższe czynności wymagają klienta, który przyjął link.

- **Wyślij link do logowania** wysyła klientowi e-mail z linkiem do logowania.
- **Wydaj licencję testową** jest dla klienta, który poważnie rozważa plan Enterprise. Licencja działa przez wybraną liczbę dni, do ustalonego maksimum. Na klienta przypada jedna licencja testowa; wydaną przez pomyłkę można unieważnić w ciągu 24 godzin i wydać ponownie. Partner ma limit licencji działających jednocześnie.
- Każdą licencję można pobrać, wysłać ponownie e-mailem lub unieważnić. Unieważnienie kończy dostęp klienta.

Klienci widzą swoją licencję testową w zakładce Licencje testowe opisanej w [Subskrypcji i licencjonowaniu](/pl/docs/subscription-licensing).

## Transakcje

Rejestracja transakcji chroni marżę partnera na danej szansie sprzedaży przez 90 dni od zatwierdzenia transakcji. W tym czasie klienta może obejmować tylko jedna zatwierdzona rejestracja, a klient jest identyfikowany po domenie firmy. Drugą rejestrację nadal można złożyć. Portal informuje wtedy, że istnieje już zatwierdzona rejestracja. Drugiej nie można zatwierdzić, dopóki obowiązuje pierwsza.

1. Otwórz **/account/partner/deals/new**.
2. Wybierz istniejącego klienta lub wpisz nowego (firma i domena).
3. Podaj wartość i walutę, przewidywaną datę zamknięcia wystarczająco odległą w czasie oraz opis. Odnowień nie można rejestrować jako nowych transakcji.
4. Wyślij do zatwierdzenia.

Lista **/account/partner/deals** pokazuje numer, klienta, wartość, status i okres ochrony, z filtrowaniem po statusie. Strona transakcji **/account/partner/deals/:id** pokazuje opis, oś czasu statusów, okres ochrony i powiązane oferty. Dopóki transakcja jest zatwierdzona i mieści się w okresie ochrony, do powiązanych ofert stosuje się rabat za zarejestrowaną transakcję. **Oznacz jako wygraną** i **Oznacz jako przegraną** działają tylko, dopóki trwa ten okres.

## Oferty

Strona **/account/partner/offers** zawiera listę propozycji dla klientów z numerem wyceny, statusem i ostatnią aktualizacją. **Nowa oferta** wymaga nazwy i klienta. Wiersz można otworzyć, zduplikować, zarchiwizować po wystawieniu lub usunąć, gdy jest szkicem.

Kreator **/account/partner/offers/:id** ma sekcje **Ustawienia wstępne**, **Pojemność** i **Rezygnacja z funkcji**, po jednej dla każdej usługi (szkolenia, pomoc techniczna, migracja, odtwarzanie i bezpieczeństwo), **Usługi w cenie** i **Rabat**, a `/account/partner/offers/:id/:section` otwiera wybraną. Zmiany zapisują się automatycznie, a zarejestrowaną transakcję dołącza się w sekcji **Rabat**. **Wystaw wycenę** utrwala stan, nadaje numer wyceny i sprawia, że oferta jest tylko do odczytu.

Propozycja **/account/partner/offers/:id/proposal** to widok dla klienta. **Pobierz PDF** tworzy dokument do wysłania.

## Usługi w cenie

Duża transakcja obejmuje dodatkowe usługi bez opłat: pakiet bezpieczeństwa, więcej miejsc na otwartych szkoleniach grupowych, a przy największych transakcjach pomoc techniczną 24/7. Sekcja **Usługi w cenie** w kreatorze pokazuje, które z nich ma transakcja i czego brakuje do następnej. Usługi świadczone przez zespół Rediacc rozpoczynają się w dniu wskazanym w podpisanej umowie.

- Są dodawane automatycznie. Propozycja wymienia każdą z jej wartością katalogową i podaje, kto ją wykonuje.
- Próg liczy wartość katalogową transakcji za cały okres. Własny rabat partnera jej nie zmienia.
- Płaci za nie i wykonuje je Rediacc. Partner nic za nie nie płaci i nic na nich nie zarabia.
- Większy pakiet, który zawiera usługę będącą w cenie, kosztuje tylko różnicę. Partner kupuje tę różnicę po swojej zwykłej cenie zakupu.

Partner z ważnym certyfikatem może wykonać pakiet bezpieczeństwa lub miejsca na szkoleniach dla Rediacc, za stałe wynagrodzenie:

1. Wystaw wycenę, otwórz sekcję **Usługi w cenie** i wybierz **Poproś o wykonanie**. Przy każdym zamówieniu potrzebna jest zgoda obu stron. Rediacc może też sam zapytać partnera. Takie zapytanie pojawia się na stronie **Oferty**.
2. Gdy obie strony się zgodzą, propozycja wymienia partnera działającego w imieniu Rediacc. Partner wykonuje usługę w ciągu 90 dni od zamówienia.
3. Po potwierdzeniu wykonania przez klienta partner wysyła swoją fakturę i wpisuje jej numer na stronie **Oferty**. Rediacc płaci w ciągu 30 dni.

## Powiązane

- [Portal partnera](/pl/docs/partner-portal)
- [Administracja partnerami](/pl/docs/admin-portal-partners)
