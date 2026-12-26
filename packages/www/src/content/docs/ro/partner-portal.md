---
title: Portalul partenerilor
description: Paginile pentru partenerii revânzători, programul de recomandare, zona agentului de vânzări, câștigurile și clasamentul.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: ro
sourceHash: "4b54a5a125460a9c"
---

# Portalul partenerilor

Portalul partenerilor este partea din portalul web destinată membrilor programului de parteneriat Rediacc, la **/account/partner**. Acoperă înscrierea în program, certificarea, gestionarea clienților și a licențelor de test, înregistrarea oportunităților și construirea ofertelor. O persoană care face parte atât din program, cât și dintr-un cont obișnuit alege unul la conectare și poate trece la celălalt din bara laterală. Un cont din afara programului vede un mesaj că este nevoie de acces de partener. Clienții, oportunitățile și ofertele sunt descrise în [Clienți, oportunități și oferte pentru parteneri](/ro/docs/partner-portal-customers).

Programul de recomandare și rolul de agent de vânzări au paginile lor la **/account/partner-program**, descrise începând cu [Înscrierea în programul de recomandare](#join-the-referral-program). Aceste pagini apar atunci când programul este deschis.

## Înscrierea în program

1. Deschideți linkul din e-mailul de invitație. Acesta duce la **/account/partner/invite/accept**.
2. Linkul vă adaugă în organizația parteneră și vă duce mai departe în portal.

Un link fără token, expirat sau deja folosit afișează o explicație. Un administrator de partener poate trimite o invitație nouă. Această invitație aparține programului pentru revânzători. În programul de recomandare vă înscrieți din portal.

## Tabloul de bord, echipa și profilul

| Pagină | Cale | Utilizare |
|---|---|---|
| Tablou de bord | `/account/partner` | Progresul nivelului, cu cerințele nivelului următor, un avertisment când certificatele expiră în cel mult 30 de zile, oportunitățile recente, realizările și seria de exerciții |
| Echipă | `/account/partner/team` | Membrii și invitațiile în așteptare. Administratorii de partener pot folosi **Invitare membru** cu adresa de e-mail de serviciu, pot elimina un membru cu **Eliminare** și pot anula o invitație cu **Anulare**. Ceilalți membri văd numai lista |
| Profil public | `/account/partner/profile` | Fișa din directorul public „Găsiți un partener”. Apariția în director este opțională. Câmpurile sunt numele afișat, descrierea, URL-ul siglei, țările, limbile și serviciile. **Salvare fișă** le păstrează |
| Contract | `/account/partner/agreement` | Contractul de revânzător în engleză și germană, de citit, semnat și descărcat. Pagina apare după ce Rediacc a deschis-o. Numai proprietarul sau un administrator al organizației poate semna și nimic nu se oprește în lipsa semnăturii |

Un administrator aprobă fiecare fișă, iar modificarea oricărui câmp public o trimite din nou la aprobare. Numai un administrator de partener o poate edita.

## Certificarea

1. Deschideți **/account/partner/study**. Trei parcursuri (vânzări, tehnic și clustering) sunt formate din succesiuni de module.
2. Deschideți un modul. Lecția lui conține activități interactive, iar **Marcare finalizat** se deblochează după ce ați încercat toate activitățile.
3. Când modulele unui parcurs sunt terminate, pasul următor devine **Susțineți examenul**.
4. Deschideți **/account/partner/exam/:track** și selectați **Începeți examenul**. Examenul are 20 de întrebări în 30 de minute. **Trimitere examen** îl evaluează.
5. Un scor de 10 sau mai mult înseamnă promovare și aduce un certificat standard. Un scor de 17 sau mai mult aduce certificatul Pro. După un examen nepromovat, pagina cu rezultatul recomandă module de revăzut.

Exercițiul zilnic de la **/account/partner/drill** are cinci întrebări pe zi, fără cronometru. Un răspuns greșit nu costă nimic, fiecare răspuns are o explicație, iar rezumatul arată seria actuală și cea mai lungă serie.

## Certificate

Pagina de la **/account/partner/certificates** enumeră certificatele cu număr, titular, parcurs, date și stare. **Descărcare PDF** salvează un certificat, iar **Copiere link de verificare** oferă un link pe care îl poate deschide oricine. Datele de reînnoire stau la baza avertismentelor din tabloul de bord.

Pagina publică de la **/account/verify** verifică un număr de certificat, iar **/account/verify/:certificateNumber** deschide direct rezultatul. Nu este nevoie de conectare. Arată titularul, parcursul, programul, starea și datele sau anunță că numărul nu a fost găsit.

## Materiale de vânzări

Indexul de la **/account/partner/enablement** adună argumente de discuție și ghiduri: ce este Rediacc, o prezentare scurtă, capabilitățile principale, un ghid pentru prima întâlnire, răspunsuri la obiecții, poziționarea față de concurență, un selector de soluții, produs sau servicii și o explicație a prețurilor. Fiecare subiect se deschide la **/account/partner/enablement/:slug**.

## Înscrierea în programul de recomandare

Când programul este deschis, o organizație poate deveni partener de recomandare la **/account/partner-program/join**. Numai un proprietar sau un administrator al organizației poate depune cererea. Pagina vă conduce prin cinci pași:

1. **Țară**: unde este înregistrată afacerea și din ce țară se desfășoară în principal munca de partener, precum și tipul afacerii, activitate independentă sau firmă. Ambele țări trebuie să fie deschise. Dacă una nu este, pagina anunță acest lucru și nu se salvează nimic. Unele țări cer o confirmare sau un număr de registru. Pagina arată ce se aplică acolo, iar răspunsurile devin parte din contract.
2. **Firmă**: numele, site-ul și un cod de TVA sau un număr de înregistrare.
3. **Ce câștigați**: tabelul comisioanelor, bonusul, limita și regulile pe o singură pagină, cu sumele în vigoare.
4. **Reguli**: cinci întrebări scurte, care pot fi încercate de câte ori este nevoie.
5. **Contract**: numele, funcția și confirmarea dreptului de a semna. Portalul poate cere mai întâi o verificare a identității.

Contractul are un text în engleză și unul în germană, iar un comutator îl arată pe unul sau pe celălalt. Ambele se semnează împreună, iar un singur PDF le conține pe amândouă. Textul în engleză prevalează. Acolo unde textul în germană este mai favorabil partenerului, partenerul se poate baza pe el. Lângă semnătură există o întrebare care nu face parte din contract: dacă [clasamentul](#leaderboard-and-leaving-it) poate afișa un nume. Nimic nu este ales dinainte, iar semnarea funcționează atât cu Da, cât și cu Nu.

O cerere poate rămâne în așteptare, de exemplu pentru verificarea de către o persoană, pentru un loc liber de partener sau pentru o verificare de TVA. Pagina indică motivul și pasul următor. O cerere respinsă arată ce a scris persoana care a verificat-o și când este posibilă o cerere nouă. După semnare, o pagină de întâmpinare arată linkul și codul personale și oferă contractul semnat. Un partener al cărui contract a încetat se poate înscrie din nou din pagina principală. Verificările se fac din nou, iar dacă Rediacc a pus capăt contractului anterior sau dacă istoricul lui trebuie analizat, decide mai întâi o persoană.

## Pagina principală de recomandare și linkul

Pagina de la **/account/partner-program** este pagina principală a unui partener de recomandare. Arată linkul și codul personale, cu butoane de copiere, și un mesaj gata scris care spune deschis că expeditorul este plătit. Un partener spune acest lucru oriunde distribuie linkul sau codul și nu trimite e-mailuri nesolicitate și nu dă telefoane nesolicitate. Numai un proprietar sau un administrator al organizației vede această pagină. Comisioanele, preavizul și regulile de plată provin din versiunea semnată a contractului, astfel încât sume noi ajung la un partener numai printr-o semnătură nouă. Un banner cere acea semnătură, iar copiile semnate pot fi descărcate de aici.

O firmă se ia în calcul atunci când își creează contul prin link sau introduce codul pe pagina abonamentului. Codul este acceptat în perioada pe care portalul o arată acolo, calculată de la prima creare de cont a firmei respective, și numai înainte de prima ei plată. O firmă se socotește ca un singur client, chiar dacă are mai multe conturi, de exemplu cu același proprietar, același domeniu de e-mail de firmă sau același cod de TVA. Când doi parteneri recomandă aceeași firmă, contează prima recomandare. Clientul vede o notificare care numește partenerul. Lista recomandărilor arată o stare și comisionul de până acum, fără date private ale clientului.

| Stare | Semnificație |
|---|---|
| Cont creat | Clientul are un cont. Încă nu s-a câștigat nimic |
| A cumpărat | Există o comandă. Comisionul vine după plată |
| În curs de plată | Clientul plătește în rate, iar comisionul crește cu fiecare plată |
| Plătit | Clientul a plătit |
| Nu se numără | Fără comision. Rândul arată motivul, de exemplu că alt partener a fost primul |

Un cont de partener suspendat sau încetat își păstrează lista, iar pagina spune ce înseamnă acest lucru pentru link.

Unele recomandări nu pot aduce comision, deoarece partenerul are și o obligație față de client. De aceea, înainte de prima plată, pagina pune câteva întrebări, de exemplu dacă partenerul decide cumpărarea în numele unui client sau îl consiliază contra plată. Un răspuns „da” nu este o acuzație. O persoană îl analizează și discută cu partenerul. Răspunsurile pot fi date din nou atunci când se schimbă ceva. O dată pe an, pagina întreabă și dacă cea mai mare parte a veniturilor afacerii provine de la Rediacc. Niciun comision nu se pierde din cauza acestui răspuns.

## Câștiguri și deconturi

Pagina de la **/account/partner-program/earnings** arată ce s-a câștigat, ce intră în decontul următor, ce se reportează și ce s-a plătit, împreună cu data decontului următor. Există câte un decont pentru fiecare lună, iar banii vin cel târziu în ultima zi a lunii următoare. Fiecare decont poate fi vizualizat sau descărcat ca PDF, iar o corecție apare în listă cu motivul ei.

Comisioanele se calculează în dolari americani și se plătesc în euro. Decontul folosește ultimul curs al Băncii Centrale Europene dinaintea datei lui. După aceea, suma în euro nu se mai schimbă.

Pentru un partener de recomandare, o sumă sub plata minimă indicată pe pagină se reportează și nu se pierde. Se plătește cel puțin o dată pe an, cu decontul pentru decembrie, sau cu decontul următor atunci când partenerul o cere pe pagină. Pentru un agent de vânzări nu există o sumă minimă.

Când un client primește bani înapoi, comisionul unui partener de recomandare poate fi mai mic. Pentru un client, el nu depășește niciodată o cotă fixă din banii pe care îi păstrează Rediacc. Contractul indică această cotă, iar o rambursare mică de multe ori nu schimbă nimic. Decontul arată ce s-a încasat, ce s-a dat înapoi și ce s-a păstrat, precum și cât poate fi cel mult comisionul în acest caz. Comisionul unui agent de vânzări este mai mic numai atunci când motivul rambursării nu a ținut de Rediacc.

Fiecare decont este și factură, dacă partenerul nu alege pe pagina Câștiguri să trimită propriile facturi. Începând cu decontul următor, partenerul trimite atunci o factură în format PDF la contact@rediacc.com și introduce numărul ei pe pagina decontului. Plata așteaptă acest număr.

**Ceva este greșit** de pe un decont trimite un mesaj scurt unei persoane, până la data afișată acolo, inclusiv după plată. Nu oprește plata sumei din decont. Numai partea despre care s-a întrebat așteaptă răspunsul.

**Obiecție la factură** este altceva, iar pentru o sumă greșită nu este necesară. Legea îi permite unui partener să obiecteze la decont ca factură. Documentul încetează atunci imediat să fie factură, iar pagina nu poate anula acest lucru. Suma se plătește în continuare. Partenerul întocmește o factură proprie și introduce numărul ei pe pagina decontului.

## Date fiscale și de plată

O fișă de pe pagina Câștiguri conține denumirea legală, adresa și țara, un cod de TVA sau un număr fiscal, mențiunea dacă se percepe TVA, titularul contului, IBAN-ul și, opțional, un BIC. Pentru o plată, aceste date trebuie să fie complete. Salvarea cere o verificare a identității. După aceea se afișează numai ultimele patru caractere ale numărului fiscal și ale IBAN-ului, iar un câmp lăsat gol păstrează valoarea salvată. Orice schimbare a contului bancar sau a titularului trimite și un e-mail proprietarilor și administratorilor organizației.

Contul bancar trebuie să fie pe numele partenerului sau pe numele firmei sale. Un cont pe alt nume este verificat mai întâi de o persoană de la Rediacc, iar partenerul primește un e-mail. Banii rămân ai partenerului. Prima plată într-un cont nou așteaptă cel puțin două și cel mult șapte zile, iar Rediacc îl sună pe partener înainte ca plata să plece. Astfel sunt protejați banii partenerului.

## Calculator

Pagina de la **/account/partner-program/calculator** arată cât aduce o comandă. Pentru calcul introduceți planul, numărul de licențe, facturarea lunară sau anuală și, opțional, o reducere. Rezultatul arată prețul pentru primul an, comisionul și maximul pe care îl poate aduce comanda. Un partener de recomandare vede și treptele de bonus. Un partener cu ambele roluri alege pe care să îl afișeze. Revânzătorii își stabilesc prețurile ofertelor în constructorul de oferte. Un partener care a semnat vede sumele din versiunea semnată a contractului. O comandă mare de la un client recomandat este vândută direct de Rediacc și aduce cel mai mare comision, cu excepția cazului în care un revânzător a înregistrat acel client mai întâi.

## Agenți de vânzări

Agenții de vânzări se alătură pe bază de invitație. Pagina de la **/account/partner-program/agent** arată pasul curent:

1. **Depunere cerere**, cu numărul de angajați și locul în care acest număr poate fi verificat, calea de intrare (un partener de recomandare ai cărui clienți au plătit sau o companie consacrată), cele două țări cu întrebările lor, datele firmei, câteva întrebări despre experiență și referințe. Agenții sunt firme cu cel puțin 3 angajați. O afacere mai mică vede calea către programul de recomandare și nu se salvează nimic. O persoană citește fiecare cerere.
2. Susțineți [interviul](#agent-interview).
3. Acceptați invitația înainte de data afișată, citind și semnând contractul. Apoi semnează și Rediacc, iar PDF-ul poate fi descărcat. Cele două limbi și întrebarea despre nume funcționează ca în [programul de recomandare](#join-the-referral-program).

Un agent activ găsește o fișă cu linkul și codul personale, câștigurile, linkurile către deconturi și calculator, clienții, materialele de citit înainte de a vorbi cu clienții și contractul. Copiile semnate pot fi descărcate. O dată pe an, o scurtă declarație confirmă că activitatea este în continuare independentă. O versiune nouă a contractului este afișată pentru citire și semnare.

Uneori un client vine datorită muncii unui agent, dar fără link sau cod, ori au contribuit și alții. Agentul poate raporta acest client pe aceeași pagină, chiar și după încetarea contractului. Pagina cere numele, adresa de e-mail a contului, ziua primului contact și ce a făcut agentul. Agentul îi spune persoanei de contact de la client înainte de a trimite raportarea. Decizia este luată de un om, care indică și motivul. Când clientul aparține altui partener, agentul poate primi o cotă.

## Interviul agentului

Pagina de la **/account/partner-program/interview** este pentru un candidat invitat, iar pagina agentului trimite la ea. O pagină de întâmpinare explică ce urmează, iar un text de consimțământ apare înaintea oricărei întrebări. Răspunsurile pot fi spuse sau scrise. Ambele variante folosesc aceleași întrebări și contează la fel.

În conversație, candidatul vorbește cu un AI, nu cu o persoană. Mai întâi se face un test de microfon, iar conversația poate fi oprită în orice moment și continuată în scris. O ciornă scrisă se salvează pe măsură ce este tastată, iar răspunsurile trimise nu mai pot fi modificate.

O persoană citește răspunsurile și decide. Nu există un punctaj. Răspunsurile se păstrează ca text până la data afișată pe pagină, iar sunetul nu se păstrează. Aceeași pagină permite descărcarea sau ștergerea lor. Dacă cererea nu are încă o decizie, ea revine la o persoană, care îl poate invita pe candidat la un nou interviu. După o conversație, candidatul poate citi textul transcris și poate spune ce este greșit în el, până la decizie.

## Preavizul

Oricare dintre părți poate pune capăt unui contract semnat. Un proprietar sau un administrator dă preaviz din portal, cu **Trimitere preaviz**, pe pagina principală de recomandare sau pe pagina agentului. Portalul arată mai întâi data de încetare și poate cere o verificare a identității. Contează și preavizul trimis prin scrisoare sau e-mail, iar o persoană de la Rediacc îl înregistrează. Până la data de încetare, totul continuă ca înainte. Termenul de preaviz și regulile pentru perioada de după încetare sunt în contract, care rămâne disponibil ca PDF. Un agent de vânzări care dă preaviz poate pierde o plată cuvenită la încetarea contractului, așa că merită citită mai întâi secțiunea respectivă.

După încetare, linkul și codul nu mai aduc clienți noi, lista recomandărilor rămâne vizibilă, iar comisioanele câștigate rămân. Revenirea este posibilă mai târziu și uneori decide mai întâi o persoană.

Un cont nu poate fi închis cât timp are un contract, are bani de primit sau mai poate câștiga un comision de la un client recomandat. După încetarea unui contract de recomandare, proprietarul poate aștepta aceste comisioane sau poate renunța la ele și închide contul imediat. Renunțarea nu poate fi anulată. La comisionul unui agent de vânzări nu se poate renunța, deci acel cont rămâne deschis până când nu mai poate veni niciun comision.

## Clasamentul și părăsirea lui

Pagina de la **/account/partner-program/leaderboard** arată progresul personal și insignele. Când participă destui parteneri, adaugă o comparație, apoi praguri comune și, mai târziu, primii zece parteneri, fiecare cu un interval pentru numărul de clienți. Un nume apare numai dacă partenerul a spus da. Toți ceilalți apar ca „Partener”. Această listă începe numai după un anunț prealabil cu previzualizare. Pagina nu arată niciodată bani și nici cine sunt clienții.

Întrebarea despre nume apare la semnare. Partenerul alege numele de afișat, care poate fi diferit de denumirea afacerii. Răspunsul poate fi schimbat pe această pagină oricând, cu un singur clic, și nu schimbă nimic în contract sau în plată. O persoană de la Rediacc poate retrage un nume, de exemplu când acesta aparține altei afaceri. Pagina arată atunci motivul, iar partenerul poate alege alt nume.

**Părăsire clasament** ascunde un partener de ceilalți, imediat și în orice moment. Contractul și comisioanele rămân aceleași, iar **Revenire** îl înscrie din nou.

## Chatul pentru parteneri

Pe pagina de la **/account/partner-program/chat**, un AI răspunde la întrebări despre produs și despre programul de parteneriat pe baza documentației publice și a ghidurilor de vânzări, cu linkuri către surse. Acesta poate greși, deci merită să verificați paginile la care trimite. Întrebările funcționează cel mai bine în engleză. Numele clienților și secretele nu au ce căuta în chat, iar pagina spune cum este tratat textul. Chatul este pentru parteneri activi.

## Recomandați și câștigați

Pagina de la **/account/refer** este pentru clienții firme. Un partener activ distribuie în schimb linkul de partener. Este descrisă în [Abonament și licențiere](/ro/docs/subscription-licensing#refer-and-earn).

## Pagini conexe

- [Clienți, oportunități și oferte pentru parteneri](/ro/docs/partner-portal-customers)
- [Administrarea partenerilor](/ro/docs/admin-portal-partners)
- [Abonament și licențiere](/ro/docs/subscription-licensing)
