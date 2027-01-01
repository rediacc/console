---
title: "Clienți, oportunități și oferte pentru parteneri"
description: "Cum gestionează partenerii clienții și licențele de test, cum înregistrează oportunități și cum construiesc oferte pentru clienți."
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: ro
sourceHash: "8923f161751aa8d1"
---

# Clienți, oportunități și oferte pentru parteneri

Paginile de sub **/account/partner** acoperă activitatea comercială a unui partener: clienți, licențe de test, oportunități înregistrate și oferte.

## Clienți

Pagina de la **/account/partner/customers** listează organizațiile gestionate de partener, cu căutare după firmă sau persoană de contact. O adresă introdusă nu creează niciun cont și nu trimite niciun e-mail. Clientul se conectează acceptând un link:

1. Selectați **Adăugare client** și introduceți firma, numele unei persoane de contact și, opțional, un e-mail de contact. E-mailul este doar o notă.
2. Copiați linkul afișat de portal și trimiteți-l clientului. Funcționează o singură dată, până la data afișată.
3. Clientul deschide linkul, se conectează cu propriul cont și acceptă. Doar proprietarul organizației sale poate accepta.

Clientul apare apoi ca acceptat, nu în așteptare. Cât timp un client este în așteptare, **Creare link nou** oprește linkurile mai vechi, iar e-mailul de contact poate fi notat sau corectat. Un client aparține unui singur partener.

### Anularea unei acceptări greșite

Dacă a acceptat un cont greșit, un administrator al partenerului deschide pagina clientului și selectează **Cont greșit?**. Clientul este din nou în așteptare, linkurile vechi nu mai funcționează și se poate trimite un link nou. Portalul refuză operațiunea cât timp clientul are o licență de test activă (revocați-o mai întâi), o ofertă emisă (arhivați-o mai întâi) sau o licență plătită în curs (contactați asistența). Asistența se ocupă și de clienții conectați înainte să existe linkurile pentru clienți.

## Licențe de test

Pagina clientului de la **/account/partner/customers/:id** arată datele de contact și licențele de test. Acțiunile de mai jos necesită un client care a acceptat.

- **Trimitere link de conectare** trimite clientului pe e-mail un link de conectare.
- **Emitere licență de test** este pentru un client care ia în considerare serios Enterprise. Licența este valabilă un număr de zile ales, până la un maximum. Există o singură licență de test pentru fiecare client; una emisă din greșeală poate fi revocată în 24 de ore și emisă din nou. Partenerul are o limită pentru numărul de licențe active în același timp.
- Fiecare licență poate fi descărcată, trimisă din nou pe e-mail sau revocată. Revocarea încheie accesul clientului.

Clienții își văd licența de test în fila Licențe de test, descrisă în [Abonament și licențiere](/ro/docs/subscription-licensing).

## Oportunități

Înregistrarea unei oportunități protejează marja partenerului pentru ea timp de 90 de zile după aprobare. În acest interval, o singură înregistrare aprobată poate reține un client, iar clientul este identificat după domeniul firmei. O a doua înregistrare poate fi totuși trimisă. Portalul arată atunci că există una aprobată, iar a doua nu poate fi aprobată cât timp prima este în vigoare.

1. Deschideți **/account/partner/deals/new**.
2. Alegeți un client existent sau introduceți unul nou (firmă și domeniu).
3. Introduceți valoarea și moneda, o dată estimată de încheiere suficient de îndepărtată și o descriere. Reînnoirile nu pot fi înregistrate ca oportunități noi.
4. Trimiteți spre aprobare.

Lista de la **/account/partner/deals** arată numărul, clientul, valoarea, starea și perioada de protecție, cu filtrare după stare. O pagină de oportunitate de la **/account/partner/deals/:id** arată descrierea, cronologia stărilor, perioada de protecție și ofertele legate. Cât timp oportunitatea este aprobată și în perioada ei, reducerea pentru oportunitate înregistrată se aplică ofertelor legate. **Marcare câștigată** și **Marcare pierdută** funcționează doar cât timp perioada este deschisă.

## Oferte

Pagina de la **/account/partner/offers** listează propunerile pentru clienți, cu numărul ofertei de preț, starea și ultima actualizare. **Ofertă nouă** cere un nume și un client. Un rând poate fi deschis, duplicat, arhivat după emitere sau șters cât timp este ciornă.

Constructorul de oferte de la **/account/partner/offers/:id** are secțiunile **Configurare**, **Capacitate** și **Funcții eliminate**, câte una pentru fiecare serviciu (instruire, asistență, migrare, recuperare și securitate), **Servicii incluse** și **Reducere**, iar `/account/partner/offers/:id/:section` deschide una dintre ele. Modificările se salvează automat, iar o oportunitate înregistrată se leagă în secțiunea **Reducere**. **Emitere ofertă de preț** îngheață o versiune a datelor, atribuie un număr ofertei de preț și face oferta doar pentru citire.

Propunerea de la **/account/partner/offers/:id/proposal** este vizualizarea destinată clientului. **Descărcare PDF** produce documentul de trimis.

## Servicii incluse

O oportunitate mare aduce servicii suplimentare fără cost: un pachet de securitate, mai multe locuri la instruirea publică de grup și, pentru cele mai mari oportunități, asistență 24/7. Secțiunea **Servicii incluse** din editor arată ce servicii are oportunitatea și ce lipsește până la următorul. Serviciile prestate de echipa Rediacc încep la data menționată în contractul semnat.

- Se adaugă automat. Propunerea numește fiecare serviciu, cu valoarea lui de listă, și spune cine îl prestează.
- Pragul se calculează din valoarea de listă a oportunității pe întreaga durată. Reducerea proprie a partenerului nu o modifică.
- Rediacc le plătește și le prestează. Partenerul nu plătește nimic pentru ele și nu câștigă nimic din ele.
- Un pachet mai mare care conține unul inclus costă doar diferența. Partenerul cumpără acea diferență la prețul său obișnuit de achiziție.

Un partener cu certificat valabil poate presta pentru Rediacc un pachet de securitate sau locuri de instruire, pentru un onorariu fix:

1. Emiteți oferta de preț, deschideți secțiunea **Servicii incluse** și selectați **Cereți să îl prestați**. Ambele părți își dau acordul pentru fiecare comandă. Și Rediacc poate face o astfel de cerere unui partener. Cererea apare pe pagina **Oferte**.
2. După ce ambele părți și-au dat acordul, propunerea numește partenerul în numele Rediacc. Partenerul prestează serviciul în 90 de zile de la comandă.
3. După ce clientul confirmă prestarea, partenerul își trimite factura și introduce numărul ei pe pagina **Oferte**. Rediacc plătește în 30 de zile.

## Pagini conexe

- [Portalul partenerilor](/ro/docs/partner-portal)
- [Administrarea partenerilor](/ro/docs/admin-portal-partners)
