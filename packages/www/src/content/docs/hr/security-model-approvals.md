---
title: "Sigurnosni model: odobrenja, promjena ključa i oporavak"
description: "Uloge pristupnih ključeva, kako se odobravaju opasne naredbe, što se događa kada se promijeni ključ organizacije i što se može oporaviti."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: hr
sourceHash: "96b3df9a9269fc57"
---

# Sigurnosni model: odobrenja, promjena ključa i oporavak

Ova stranica obuhvaća pristupne ključeve koji otključavaju i odobravaju, načine odobravanja opasnih naredbi, promjenu ključa i oporavak. Širi model opisan je na stranici [Sigurnosni model](/hr/docs/security-model).

## Uloge pristupnih ključeva

| Uloga | Pristupni ključ | Namjena |
|---|---|---|
| Ključ za otključavanje | Pristupni ključ s PRF-om: sigurnosni ključ, telefon, iCloud Keychain, Google Password Manager, 1Password | Otvara konfiguraciju |
| Ključ za odobravanje | Bilo koji pristupni ključ, uključujući Bitwarden | Potpisuje odobrenja; nikada ne otvara konfiguraciju |

Prema zadanim postavkama jedan pristupni ključ radi oboje kada može otključavati. Član ili organizacija mogu zahtijevati zaseban ključ za odobravanje. Svaki član čuva kod za oporavak i drugi ključ za otključavanje.

## Odobrenja

- **Sigurni način (zadano).** Jedan dodir po opasnoj naredbi. Svako odobrenje potpisuje točno tu naredbu i vrijedi jednom.
- **Opasno dopusti.** Organizacija ga omogućuje (prema zadanim postavkama isključeno). Član ga uključuje na 15 minuta do 8 sati, dok je uključen prikazuje se traka s obavijesti, a završava kada se konfiguracija zaključa.
- **Nije obuhvaćeno.** Grand repozitoriji i brisanja cijelih repozitorija traže odobrenje i kada je „Opasno dopusti” uključeno, a „Opasno dopusti” ne obuhvaća naredbe koje predloži AI. AI prije nekih koraka pita člana, a drugi se koraci mogu izvršiti bez pitanja.
- **Zakazane rutine.** Sigurnosne provjere, sigurnosne kopije i provjere ispravnosti primjenjuju samo vrste popravaka koje je administrator unaprijed odobrio, na odobrenim strojevima i repozitorijima. Sve ostalo čeka osobu.

## Promjena ključa

Promjena ključa organizacije ima četiri učinka:

1. Svaki trenutačni član čiji je kod administrator usporedio dobiva novi ključ.
2. Svaka konfiguracija i njezina povijest šifriraju se novim ključem.
3. Zamjenjuje se vlastita tajna poslužitelja.
4. Uklonjeni članovi ne dobivaju ništa.

Dva se koda uspoređuju telefonski ili osobno: administrator upisuje kod svakog člana, a svaki član upisuje kod trezora prije nego što se novi ključ upotrijebi. Poslužitelj ne prikazuje nijedan od tih kodova. Organizacija umjesto toga može nakon promjene ključa ponovno pozvati svakog člana.

## Što se može oporaviti

![Putevi otključavanja i oporavka](/img/security-unlock-recovery.svg)

| Situacija | Oporavak |
|---|---|
| Izgubljen uređaj | Otključajte drugim ključem za otključavanje, a zatim dodajte zamjenski |
| Izgubljeni ključevi za otključavanje | Otključajte kompletom za oporavak, a zatim registrirajte novi ključ za otključavanje |
| Izgubljen komplet | Ponovno ga generirajte s pomoću ispravnog ključa za otključavanje; stari ispis prestaje vrijediti |
| Sve je izgubljeno | Vlasnik ili administrator ponovno dodaje člana |
| Posljednji nositelj ključa izgubi sve | Oporavak nije moguć, zato se traže drugi ključ za otključavanje i drugi nositelj ključa |
| Član je uklonjen | Njegovi ključevi i tokeni nestaju odmah |

Poslužitelj odbija brisanje ključa za otključavanje, uklanjanje člana ili odlazak člana nakon kojeg bi ostalo manje od dva nositelja ključa i nijedan kod za oporavak.

## Povezano

- [Sigurnosni model](/hr/docs/security-model)
- [Sigurnosne obavijesti](/hr/docs/security-advisories#approvals)
- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
