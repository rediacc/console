---
title: Kupci, poslovi i ponude partnera
description: Kako partneri upravljaju kupcima i probnim licencama, registriraju poslove i izrađuju ponude za kupce.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: hr
sourceHash: "8923f161751aa8d1"
---

# Kupci, poslovi i ponude partnera

Ove stranice pod **/account/partner** obuhvaćaju komercijalni rad partnera: kupce, probne licence, registrirane poslove i ponude.

## Kupci

Stranica **/account/partner/customers** navodi organizacije kojima partner upravlja, s pretraživanjem po tvrtki ili kontaktu. Upisana adresa ne stvara korisnički račun i ne šalje e-poruku. Kupac se povezuje prihvaćanjem poveznice:

1. Odaberite **Dodavanje kupca** i unesite tvrtku, ime kontakta i po želji adresu e-pošte kontakta. Adresa je samo bilješka.
2. Kopirajte poveznicu koju portal prikaže i pošaljite je kupcu. Vrijedi za jednu upotrebu, do prikazanog datuma.
3. Kupac otvara poveznicu, prijavljuje se vlastitim korisničkim računom i prihvaća. Prihvatiti može samo vlasnik njegove organizacije.

Kupac se tada više ne prikazuje na čekanju, nego kao prihvaćen. Dok kupac čeka, **Stvori novu poveznicu** poništava starije poveznice, a adresa e-pošte kontakta može se zabilježiti ili ispraviti. Kupac pripada samo jednom partneru.

### Poništavanje pogrešnog prihvaćanja

Ako je prihvatio pogrešan korisnički račun, partnerski administrator otvara stranicu kupca i odabire **Pogrešan korisnički račun?**. Kupac ponovno čeka, stare poveznice prestaju raditi i može se poslati nova. Portal to odbija dok kupac ima aktivnu probnu licencu (najprije je opozovite), izdanu ponudu (najprije je arhivirajte) ili plaćenu licencu na snazi (obratite se podršci). Podrška rješava i slučaj kupca koji je povezan prije nego što su poveznice za kupce postojale.

## Probne licence

Stranica kupca na adresi **/account/partner/customers/:id** prikazuje kontaktne podatke i probne licence. Radnje u nastavku moguće su tek kad kupac prihvati poveznicu.

- **Pošalji poveznicu za prijavu** šalje kupcu e-poštom poveznicu za prijavu.
- **Izdavanje probne licence** namijenjeno je kupcu koji ozbiljno razmišlja o paketu Enterprise. Traje odabrani broj dana, do najvišeg dopuštenog. Po kupcu postoji jedna probna licenca; ona izdana pogreškom može se opozvati unutar 24 sata i izdati ponovno. Partner ima ograničenje broja probnih licenci koje mogu biti aktivne istodobno.
- Svaka se licenca može preuzeti, ponovno poslati e-poštom ili opozvati. Opoziv ukida pristup kupca.

Kupci svoju probnu licencu vide na kartici Probne licence opisanoj na stranici [Pretplata i licenciranje](/hr/docs/subscription-licensing).

## Poslovi

Registracija posla štiti maržu partnera na tom poslu 90 dana od odobrenja. U tom razdoblju kupca može držati samo jedna odobrena registracija, a kupac se prepoznaje po domeni tvrtke. Druga se registracija i dalje može poslati. Portal tada kaže da odobrena već postoji, a druga se ne može odobriti dok prva vrijedi.

1. Otvorite **/account/partner/deals/new**.
2. Odaberite postojećeg kupca ili unesite novog (tvrtka i domena).
3. Unesite vrijednost i valutu, očekivani datum zaključenja koji je dovoljno daleko te opis. Produljenja se ne mogu registrirati kao novi poslovi.
4. Pošaljite na odobrenje.

Popis na adresi **/account/partner/deals** prikazuje broj, kupca, vrijednost, status i razdoblje zaštite, s filtriranjem po statusu. Stranica posla na adresi **/account/partner/deals/:id** prikazuje opis, vremenski slijed statusa, razdoblje zaštite i povezane ponude. Dok je posao odobren i unutar svog razdoblja, na povezane ponude primjenjuje se popust za registrirani posao. **Označi kao dobiveno** i **Označi kao izgubljeno** rade samo dok je razdoblje otvoreno.

## Ponude

Stranica **/account/partner/offers** navodi prijedloge za kupce s brojem ponude, statusom i zadnjom izmjenom. **Nova ponuda** traži naziv i kupca. Redak se može otvoriti, duplicirati, arhivirati nakon izdavanja ili izbrisati dok je skica.

Alat za izradu na adresi **/account/partner/offers/:id** ima odjeljke **Postavljanje**, **Kapacitet** i **Izostavljene značajke**, po jedan za svaku uslugu (obuka, podrška, migracija, oporavak i sigurnost), **Uključene usluge** i **Popust**, a `/account/partner/offers/:id/:section` otvara pojedini odjeljak. Izmjene se spremaju automatski, a registrirani posao povezuje se u odjeljku **Popust**. **Izdaj ponudu** zamrzava trenutačno stanje, dodjeljuje broj ponude i čini ponudu samo za čitanje.

Prijedlog na adresi **/account/partner/offers/:id/proposal** prikaz je namijenjen kupcu. **Preuzmi PDF** stvara dokument za slanje.

## Uključene usluge

Veliki posao donosi dodatne usluge bez naknade: sigurnosni paket, više mjesta na javnim grupnim obukama i, za najveće poslove, podršku 24/7. Odjeljak **Uključene usluge** u alatu za izradu pokazuje koje posao ima i što nedostaje za sljedeću. Usluge tima tvrtke Rediacc počinju na datum naveden u potpisanom ugovoru.

- Dolaze same od sebe. Prijedlog navodi svaku s njezinom cijenom po cjeniku i kaže tko je pruža.
- Prag se računa prema cjeničkoj vrijednosti posla za cijelo trajanje. Vlastiti popust partnera ne mijenja ga.
- Rediacc ih plaća i isporučuje. Partner za njih ne plaća ništa i na njima ne zarađuje ništa.
- Veći paket koji sadrži uključeni košta samo razliku. Partner tu razliku kupuje po svojoj uobičajenoj nabavnoj cijeni.

Partner s valjanim certifikatom može za Rediacc isporučiti sigurnosni paket ili mjesta na obuci, uz fiksnu naknadu:

1. Izdajte ponudu, otvorite odjeljak **Uključene usluge** i odaberite **Zatraži isporuku**. Obje strane pristaju za svaku narudžbu. Rediacc također može zamoliti partnera. Taj se zahtjev prikazuje na stranici **Ponude**.
2. Kada obje strane pristanu, prijedlog navodi partnera kao onoga koji isporučuje u ime tvrtke Rediacc. Partner isporučuje unutar 90 dana od narudžbe.
3. Nakon što kupac potvrdi isporuku, partner šalje svoj račun i unosi njegov broj na stranici **Ponude**. Rediacc plaća unutar 30 dana.

## Povezano

- [Partnerski portal](/hr/docs/partner-portal)
- [Administracija partnera](/hr/docs/admin-portal-partners)
