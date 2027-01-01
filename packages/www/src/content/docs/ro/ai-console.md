---
title: AI în portalul web
description: "Chatul AI din portal: ce poate face, când întreabă înainte de a schimba ceva și când nu, furnizorii AI, utilizarea și creditele."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: ro
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Portalul web are trei pagini AI: chatul asistentului, lista de furnizori din care se alimentează chatul și o pagină care arată utilizarea modelelor și soldul de credite Rediacc AI. Chatul își citește profilul AI din configurația criptată, deci trimiterea mesajelor este dezactivată cât timp configurația este blocată ([Stocarea configurațiilor](/ro/docs/config-storage)).

**Chatul schimbă lucruri fără să întrebe?** Unele lucruri, da. Întreabă înaintea unor pași și face alte modificări fără întrebare, cum ar fi instantanee de backup, forkuri și modificări într-un fork. Regulile sunt la [Chatul asistentului](#assistant-chat).

## Chatul asistentului

Chatul de la **/account/console/ai** este o conversație cu un model care poate citi și opera infrastructura organizației prin aceleași comenzi ca [consola web](/ro/docs/web-console). Răspunde la întrebări precum ce depozite rulează, când a rulat ultima dată fiecare backup sau dacă este ceva în neregulă și acționează pe baza răspunsului.

1. Deschideți chatul și tastați o întrebare sau o instrucțiune. Oprire încheie un răspuns care încă se afișează. [Comenzile](#commands-in-the-text-box) se introduc în aceeași casetă.
2. Ca să nu trebuiască să numiți o resursă, deschideți chatul din pagina unui sistem sau a unui depozit, care o atașează drept context.
3. Opțional, alegeți modelul și efortul. Ambele sunt preluate implicit din profilul furnizorului și se aplică mesajului următor.
4. Verificați fiecare comandă pe care chatul o reține pentru aprobare. Chatul arată comanda completă, iar o aprobare rulează comanda o singură dată. Unele aprobări necesită o confirmare cu cheia de acces. Permitere riscantă nu se aplică comenzilor propuse de AI ([Aprobări](/ro/docs/config-storage#approvals)).

AI-ul poate greși. Întreabă înaintea unor pași, iar alți pași pot rula fără întrebare: citește jurnale și fișiere, face instantanee de backup, creează forkuri și face într-un fork modificări care pot fi anulate. O comandă shell permisă într-un fork poate șterge fișiere acolo. Înainte de a începe, aveți un backup testat.

Un mesaj editat își păstrează versiunea anterioară, iar săgețile de versiune trec de la o ramură la alta. Conversațiile sunt listate în ordinea ultimei folosiri și pot fi fixate, redeschise și șterse. Pentru a deschide o conversație salvată, configurația trebuie să fie deblocată. Contoarele de tokenuri de lângă un răspuns arată tokenurile de intrare și de ieșire, iar o etichetă de credite arată soldul când furnizorul este Rediacc AI.

## Comenzi în caseta de text

Caseta de text a chatului acceptă atât cuvinte, cât și comenzi. O comandă rulează direct și niciun model nu este întrebat. Funcționează și acolo unde nu este configurat niciun furnizor AI.

1. Tastați `rdc` și un spațiu. Caseta devine o linie de comandă cu sugestii. Sau tastați `/` pentru un meniu cu ce poate face chatul, cum ar fi comenzile, rețetele, execuțiile, un chat nou și ajutorul. Dacă tastați în continuare, este găsită și comanda potrivită.
2. Apăsați Enter pentru a rula linia. O comandă care necesită o aprobare întreabă mai întâi, ca peste tot în consolă. O linie căreia îi lipsește ceva nu rulează, iar **Completați într-un formular** îi deschide formularul pe loc.
3. Lipiți mai multe linii care încep fiecare cu `rdc` pentru a obține o singură listă. Aceasta arată fiecare pas și ce stă în cale înainte ca primul să ruleze, iar primul care eșuează le oprește pe celelalte.
4. Apăsați săgeata în sus în caseta goală pentru a readuce ultima comandă.

O comandă cunoscută fără `rdc` este doar propusă ca o comandă. Enter o trimite asistentului ca text. **Întrebați în schimb asistentul** face același lucru cu o linie care începe cu `rdc`.

**Asistentul citește aceste comenzi?** Cu următorul mesaj, da: comanda și până la 4.000 de caractere din rezultatul ei ajung la furnizorul AI. Fiecare comandă spune acest lucru, iar o singură apăsare o ține departe de asistent. **Ascundeți comenzile mele față de asistent** din meniul de setări al chatului face acest lucru pentru toate comenzile unei persoane. Proprietarii și administratorii pot face acest lucru pentru toți membrii pe pagina furnizorilor AI.

Comenzile rulate când nu este deschisă nicio conversație se află sub **Comenzile mele**. Asistentul nu le citește niciodată.

**Ce rulează acum?** Cât timp o comandă rulează, a eșuat fără ca cineva să fi văzut sau așteaptă un răspuns, un mic semn de lângă butonul de trimitere arată acest lucru. O apăsare pe semn sau `/runs` în caseta goală deschide deasupra casetei o listă scurtă, din care se deschide fiecare execuție. Pe alte pagini, semnul stă lângă butonul asistentului. Toate execuțiile din ultimele 30 de zile se află sub [Execuții](/ro/docs/portal-runs).

## Setările portalului în chat

Chatul poate ajuta și cu portalul însuși. Răspunde cu butoane și carduri desenate de pagină și nimic nu se deschide și nu se modifică înainte de un clic.

1. **Găsiți o setare.** Întrebați unde se află o setare, de exemplu „Unde adaug un membru?”. Răspunsul are un buton **Afișare** care deschide pagina și încadrează setarea pentru o clipă. Când un rol nu poate deschide o pagină, chatul spune cine poate.
2. **Primiți sfaturi de securitate.** Întrebați „Ce ne-ar face mai în siguranță?”. Proprietarii și administratorii văd cel mult trei puncte deschise din [lista de verificare a securității](/ro/docs/organization-security), fiecare cu un buton către pagina sa. Browserul alcătuiește această listă, iar AI nu o vede.
3. **Modificați o setare personală.** Cereți altă limbă a portalului, un aspect întunecat sau luminos ori activarea sau dezactivarea notificărilor în ferestre pop-up. Un card arată valoarea veche și pe cea nouă. **Modificare** o aplică, iar **Anulare** readuce valoarea veche.
4. **Înăspriți o regulă.** Proprietarii și administratorii pot impune autentificarea cu doi factori pentru toți sau pot seta un timp de inactivitate mai scurt. Cardul spune mai întâi pe cine afectează regula, iar fiecare modificare necesită o cheie de acces. O regulă poate fi relaxată numai pe pagina ei.

Chatul nu modifică membri, roluri, planuri, plăți, parole sau seiful. Indică pagina unde o persoană face acest lucru. Nu tastați în chat parole, chei sau coduri de recuperare, deoarece chatul este stocat.

## Furnizori AI

Lista de la **/account/console/ai-providers** stabilește ce modele poate folosi asistentul. Un furnizor este un profil: o presetare (de exemplu Anthropic sau un endpoint propriu), un URL de bază, un model, o dimensiune maximă a răspunsului și, opțional, un efort implicit. Cheile se scriu în configurația criptată, iar serverul de conturi le stochează numai în formă criptată. Pentru chat, serviciul de comenzi găzduit deschide în memoria sa de lucru numai cheia furnizorului în uz ([ce deschide și pentru cât timp](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Cu un serviciu de comenzi găzduit de dumneavoastră, Rediacc nu le poate deschide.

1. Selectați **Adăugare furnizor**, completați profilul și salvați. Editare modifică un profil existent, iar un câmp de cheie lăsat gol păstrează cheia salvată.
2. Selectați **Testare**. Un apel real trebuie să folosească un instrument de test și să răspundă. Rezultatul arată reușită sau eșec, cu motivul, starea HTTP, latența și capacitățile observate (streaming, instrumente).
3. Selectați **Setare ca implicit** pentru a stabili profilul cu care pornește asistentul. **Eliminare** îl șterge din configurație.

Furnizorii sunt definiți pe configurație. Furnizorii organizației se aplică fiecărei echipe care nu are furnizori proprii, iar furnizorii unei echipe au prioritate pentru acea echipă. Proprietarii și administratorii gestionează furnizorii organizației, iar administratorii de echipă îi gestionează pe cei ai echipei lor. Blocul cu politica de modele de pe aceeași pagină limitează modelele pe care le pot folosi membrii.

Cu fiecare mesaj, asistentul trimite modelului limba portalului și rolul persoanei care scrie. Un proprietar sau un administrator poate activa trimiterea și a numelui persoanei, a numelor echipelor sale și a numelui organizației. La început, această opțiune este dezactivată. Pentru activare este necesară o cheie de acces. Adresele de e-mail nu se adaugă. Modelul poate repeta aceste detalii într-un răspuns, iar răspunsurile sunt salvate împreună cu chatul.

## Rediacc AI

Rediacc AI este planificat pentru planul Enterprise și încă nu este disponibil. Cu el, o organizație nu are nevoie de o cheie de furnizor proprie. Rediacc alege modelul, iar cererile se plătesc cu credite. Va fi oferit cu planul Enterprise, în țările pe care le permite furnizorul modelului.

1. Când va fi disponibil, un proprietar sau un administrator deschide **/account/ai-credits** și acceptă pentru organizație textul despre Rediacc AI. Membrii pot citi textul.
2. Consimțământul poate fi retras pe aceeași pagină sau printr-un e-mail la [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI se oprește apoi pentru organizație.

Anthropic Ireland, Limited răspunde în chat, iar Cloudflare, Inc. îl transmite mai departe. Ele sunt subcontractanți de prelucrare ai Rediacc, iar [Acordul de prelucrare a datelor](/ro/data-processing-agreement) le numește. Secretele cunoscute sunt mascate mai întâi; secretele necunoscute și datele cu caracter personal nu sunt mascate. Secretele cu mai puțin de șase caractere nu sunt întotdeauna mascate. Nu folosiți Rediacc AI cu categorii speciale de date cu caracter personal (de exemplu date privind sănătatea) sau cu informații aflate sub secret profesional. [Politica de confidențialitate](/ro/privacy-policy) spune cât timp se păstrează textul și evidențele.

## Utilizare și credite AI

Pagina de la **/account/ai-credits**, afișată ca fila AI din setările contului, arată utilizarea modelelor și soldul de credite Rediacc AI.

1. Alegeți o perioadă. Ea stabilește intervalul pentru toate tabelele.
2. Citiți utilizarea pe zile, pe modele și pe membri: apeluri, apeluri eșuate și tokenuri de intrare, de ieșire și din cache. Proprietarii și administratorii îi văd pe toți membrii, iar membrii își văd numai propria utilizare.
3. Selectați **Export CSV** pentru a descărca datele perioadei.

În planurile care includ Rediacc AI, loturile de credite arată ce s-a acordat, când expiră fiecare și starea lui (activ, expirat sau rambursat). Un sold mic este semnalat, iar creditele se adaugă prin asistență. Pagina anunță când Rediacc AI este oprit pentru organizație sau suspendat pentru toată lumea. Aici apare și utilizarea cu cheile de furnizor proprii ale organizației.

## Pagini conexe

- [Operațiuni agentice](/ro/docs/agentic-operations)
- [Consola web](/ro/docs/web-console)
- [Stocarea configurațiilor](/ro/docs/config-storage)
