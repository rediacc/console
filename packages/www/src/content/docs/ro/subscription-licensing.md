---
title: "Abonament și licențiere"
description: "Cum se leagă între ele planurile, sistemele și licențele de depozit și cum verificați și reîmprospătați licențierea din CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: ro
sourceHash: "bbce4734116655b2"
---

# Abonament și licențiere

Licențierea decide câte sisteme acoperă un abonament și dacă un depozit poate fi creat, redimensionat sau inclus în backup. Trei componente lucrează împreună. Serverul de conturi semnează licențele și urmărește utilizarea. `rdc` de pe stația de lucru cere licențe și le instalează pe sisteme prin SSH. Agentul Rediacc de pe fiecare sistem validează local licența instalată, fără să apeleze serverul de conturi.

## Două feluri de limite

- **Licențele** acoperă sisteme: fiecare licență acoperă cel mult 5 sisteme în același timp. Un sistem nou este gratuit în primele 7 zile. Consultați [Sisteme și clustere](/ro/docs/subscription-licensing-slots).
- **Licențele de depozit** sunt fișiere semnate care autorizează un depozit pe un sistem. Ele conțin limitele planului și o dată de expirare. Consultați [De ce are nevoie fiecare operațiune](/ro/docs/subscription-licensing-operations).

Limitele planurilor provin dintr-un singur tabel din pachetul comun, iar un test verifică dacă celulele despre licențe și echipă de pe [pagina de prețuri](/ro/pricing) corespund aceluiași tabel. Enterprise este vândut de un partener certificat din țara clientului sau direct de Rediacc.

| Plan | Licențe | Sisteme | Dimensiunea depozitului (GB) | Configurări pe lună | Utilizatori | Depozite | CPU pe sistem |
|---|---|---|---|---|---|---|---|
| Licență Free | 1 | Oricâte | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 până la {{limit:PROFESSIONAL.floatingMax}} | 5 pe licență | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} pe licență | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 până la {{limit:BUSINESS.floatingMax}} | 5 pe licență | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} pe licență | Fără limită | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | de la {{limit:ENTERPRISE.floatingMin}} | 5 pe licență | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} pe licență | Fără limită | Fără limită | Fără limită |

La Enterprise, dimensiunea depozitului și numărul de configurări pe lună sunt valori implicite pe care o ofertă de preț Enterprise le poate mări. Prețurile sunt pe [pagina de prețuri](/ro/pricing).

## Cum este licențiată o comandă pentru depozite

1. Conectați-vă cu `rdc auth login`.
2. Rulați o comandă pentru depozite, de exemplu `rdc repo create` sau `rdc repo up`.
3. Dacă licența necesară lipsește sau a expirat, `rdc` cere una nouă de la serverul de conturi.
4. `rdc` scrie licența semnată pe sistem, care o validează local înainte ca operațiunea să continue.

Prima operațiune licențiată care nu găsește nicio licență pornește autorizarea într-un terminal interactiv: CLI-ul afișează un URL, încearcă să deschidă browserul și reîncearcă o dată după aprobare. Mediile neinteractive nu așteaptă niciodată un browser. Ele au nevoie în schimb de un token cu permisiuni limitate:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Puteți seta și variabilele de mediu `REDIACC_TOKEN` și `REDIACC_ACCOUNT_SERVER`. Limitați permisiunile tokenului la operațiunile de care are nevoie automatizarea. Consultați [CLI și agentul de pe server](/ro/docs/cli-and-server-agent) pentru împărțirea dintre stația de lucru și server.

<a id="license-check"></a>

## Ce trimite verificarea licenței

`rdc` cere o licență de la serverul de conturi când o aplicație este creată, copiată, mutată sau restaurată. Sistemul o reînnoiește singur, cam la 30 de zile, sau cam la 4 zile pentru o copie. Licența fără cont se reînnoiește la fiecare 48 de ore. Aplicațiile care rulează nu au niciodată nevoie de acest contact.

| Ce se trimite | Scop | Cât se păstrează |
|---|---|---|
| Un cod de sistem: un hash al ID-ului hardware, al ID-ului de sistem de operare și al adreselor plăcilor de rețea | Legarea licenței de sistem și numărarea sistemelor | 13 luni de la ultima utilizare |
| Numărul de CPU-uri | Verificarea dimensiunii de sistem permise de plan | 400 de zile |
| ID-urile aplicației și ale originalului ei, dacă este original sau copie și dimensiunea cerută | Emiterea licenței potrivite | În istoricul licențelor, 13 luni de la ultima licență a aplicației sau cât istoricul, dacă pentru aplicație nu este consemnată nicio organizație. Restul 400 de zile |
| ID-ul aplicației, stocat împreună cu organizația căreia îi aparține | Restaurarea oricând a datelor proprii ale clientului și protecția împotriva abuzului | Cât există contul, apoi o sumă de control a ID-ului, fără cont, timp de 24 de luni. La Licența Free, ID-ul nu are dată de sfârșit: o singură astfel de licență pe aplicație |
| ID-ul spațiului de stocare | Legarea licenței de acesta | 400 de zile |
| Pentru aplicații care nu sunt un singur disc criptat, de exemplu Kubernetes: tipul, dimensiunea, momentul modificării și drepturile de acces ale spațiului de stocare. Altfel, ID-ul discului criptat | Detectarea unei licențe folosite în altă parte | Nu se păstrează |
| Contul conectat | Identificarea celui care a cerut | 400 de zile |
| Dacă operațiunea este nouă sau este o restaurare, și pentru ce aplicație | O restaurare nu așteaptă niciodată | Nu se păstrează |
| Dacă `rdc` rulează pentru un agent AI | Sistemul este consemnat ca fiind al agentului | Cât sistemul |
| La o reînnoire, licența curentă sau datele ei | Dovedirea reînnoirii și omiterea celor care nu au ajuns la termen | Nu se păstrează |
| Versiunea `rdc` | Refuzarea versiunilor prea vechi | Nu se păstrează. La Licența Free, 3 ani, împreună cu acceptarea |
| Numai la Licența Free: acceptarea Termenilor și declarația privind țările închise | Dovadă | Acceptarea 3 ani, declarația 5 ani de la sfârșitul anului în care a fost făcută |

Adresa IP nu este stocată împreună cu o licență. La Licența Free, un hash cu cheie al ei este păstrat 72 de ore. Țara adresei decide dacă acolo este posibilă o licență nouă. Păstrăm acea țară cât și declarația. Consultați [Țări fără acces](/ro/docs/installation#closed-countries).

O cerere de licență nu conține numele sistemelor și ale aplicațiilor și nici conținutul fișierelor. Separat, `rdc` scrie [jurnalul de activitate](/ro/docs/account-security-activity) al organizației: numele sistemului și al aplicației, comanda, rezultatul ei și un text de eroare, păstrate trei luni. Cu [un server de conturi găzduit propriu](/ro/docs/on-premise), sistemele comunică numai cu acel server.

## Cum încep, se reînnoiesc și se încheie planurile plătite

Planurile plătite încep imediat și se facturează. Plata este scadentă în 14 zile, iar un cont a cărui factură este încă neplătită la aproximativ 7 zile după aceea revine la planul deja plătit sau, dacă nu există unul, la un plan gratuit. Prima licență a unei firme care comandă un an în portalul de cont și nu ne-a plătit niciodată o factură începe cu o dată de sfârșit mai apropiată, pe care o indică pagina de comandă. Plata îi dă durata completă din prima zi. Nu există perioadă de probă pentru un plan plătit. Un partener Rediacc certificat poate emite o licență de test unui client care ia serios în calcul Enterprise: cel mult 30 de zile, pe cel mult 10 sisteme, o singură dată pentru fiecare client.

Un plan lunar se reînnoiește prin factură. Factura pentru luna următoare vine cu 14 zile înainte de sfârșitul lunii plătite și este scadentă în ultima ei zi. Proprietarii și administratorii primesc mementouri pe e-mail. De la data scadenței, portalul le arată și ce este încă de plată, datele bancare și ziua în care planul s-ar schimba.

Și planul anual al unei firme se reînnoiește prin factură. Un e-mail trimis cu 60 de zile înainte indică prețul anului următor. Factura vine cu 30 de zile înainte de sfârșitul anului plătit și este scadentă în ultima lui zi. Planul anual al unei persoane fizice se încheie după un an: cu aproximativ o lună înainte vine un e-mail, iar de atunci același plan poate fi comandat din nou, fără pierderea zilelor plătite.

Când se schimbă Termenii și condițiile, un plan plătit continuă pe versiunea acceptată, până la sfârșitul perioadei plătite. Perioada următoare se facturează după ce un proprietar sau un administrator acceptă versiunea nouă.

Planul Free (un cont înregistrat, gratuit) este punctul de pornire al fiecărui cont nou și nivelul de bază permanent. Un cont revine la el când un abonament plătit se încheie, prin anulare sau din cauza unei facturi neplătite. Depozitele pornite continuă să funcționeze după încetarea unui abonament. Consultați [De ce are nevoie fiecare operațiune](/ro/docs/subscription-licensing-operations) pentru ce se oprește și când.

Canalele Edge și Stable au același cont, aceleași planuri și aceleași limite. Consultați [Canale de lansare](/ro/docs/release-channels).

## Comenzi, prețuri și TVA

Pagina de comandă întreabă cine comandă: o firmă, o instituție publică sau altă organizație ori o persoană fizică. Deasupra butonului de comandă arată planul, numărul de licențe, perioada de facturare, prețul, TVA-ul și data la care planul se reînnoiește sau se încheie. Țara de facturare decide moneda: euro în Uniunea Europeană, Islanda, Liechtenstein, Norvegia, Elveția, Regatul Unit, Andorra, Monaco, San Marino și Vatican, dolari americani în rest. Unde o țară are mai multe monede, pagina de comandă și meniul **Locație și limbă** oferă alegerea. Prețul provine atunci din lista acelei monede, iar TVA-ul din țara de facturare. O perioadă plătită își păstrează moneda. Facturile se plătesc prin transfer bancar.

| Cine comandă | Prețul afișat | TVA pe factură |
|---|---|---|
| Firmă din altă țară UE, cu codul de TVA confirmat | Fără TVA | Nu se adaugă, firma îl declară ea însăși (taxare inversă) |
| Firmă din afara UE | Fără TVA | Nu se adaugă, cu excepția cazului în care legea țării sau a statului federat cere acolo o taxă; aceasta este afișată înainte de comandă |
| Orice altă firmă | Fără TVA | Se adaugă și este afișat înainte de comandă |
| Persoană fizică din UE | Preț total cu TVA | Inclus și afișat pe factură |
| Persoană fizică din afara UE | Preț total | Taxa acelei țări, unde se datorează, afișată pe factură |

Clienții persoane fizice pot comanda Professional și Business, cu plată lunară sau anuală. Pagina [Unde este disponibil Rediacc](/ro/availability) arată pentru fiecare țară ce pot comanda firmele și persoanele fizice și de ce ceva nu este încă posibil. Enterprise, ofertele de preț, creditele AI, Maintenance Policies și serviciile plătite sunt numai pentru firme și alte organizații. [Pagina de prețuri](/ro/pricing) arată prețul total pentru fiecare țară UE la **Persoană fizică (cu TVA)**. Prețurile pentru firme de pe acea pagină sunt fără TVA.

Mai multe licențe sau trecerea de la Professional la Business încep imediat. Se facturează numai diferența pentru zilele rămase din perioada plătită, iar sfârșitul perioadei rămâne același. Dacă acea factură rămâne neplătită, se anulează numai modificarea, iar planul plătit continuă. Trecerea de la facturarea lunară la cea anuală începe o perioadă nouă, iar zilele nefolosite din luna plătită se scad din noua factură. Mai puține licențe sunt posibile începând cu perioada următoare, prin asistență.

## Anularea și retragerea

Un plan plătit poate fi anulat oricând. El rulează până la sfârșitul perioadei deja plătite și nu se mai emite nicio factură. Există trei modalități:

1. Proprietarul anulează pe pagina abonamentului din portal (**/account/subscription**). Până în ultima zi, anularea poate fi retrasă acolo.
2. Pagina [Reziliați contracte aici](/ro/cancel-contract) funcționează fără conectare. Fiecare pagină a site-ului are linkul în subsol.
3. Un e-mail la [contact@rediacc.com](mailto:contact@rediacc.com).

Portalul și pagina confirmă imediat primirea prin e-mail, cu data și ora. După o declarație făcută pe pagină, proprietarul contului primește și un e-mail cu un buton care o pune în aplicare. Fără buton, o face o persoană, iar declarația produce efect de la momentul primirii.

O persoană fizică se poate și retrage dintr-o comandă în termen de 14 zile, fără a indica un motiv, în portal sau pe pagina [Retrageți-vă din contract](/ro/withdraw-contract). Banii plătiți se întorc prin transfer bancar în 14 zile. Zilele de utilizare se percep numai dacă clientul a cerut la comandă începerea înainte de sfârșitul acestor 14 zile. Contul are apoi planul pe care îl avea înainte de comandă. După o retragere, următorul plan al aceleiași persoane începe când sosește plata lui.

## Verificarea și reîmprospătarea licențelor

Afișați starea abonamentului sau starea unui singur sistem:

```bash
rdc plan status
rdc plan status -m <machine>
```

Reîmprospătați licența unui depozit pe un sistem:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Referința `--repo` trebuie să se rezolve în configurația locală `rdc`. Un depozit găsit pe sistem, dar absent din configurație, este raportat ca eșec. Pentru detalii despre licența instalată, inclusiv starea reînnoirii, rulați `rdc machine status <machine> --licenses`.

## Licențe de test

Fila Licențe de test din setările contului (**/account/eval-licenses**) enumeră licențele de test emise organizației, de obicei de un partener Rediacc care derulează o demonstrație de fezabilitate. Fiecare rând arată ediția, data emiterii, expirarea cu zilele rămase și starea. **Descărcare** salvează fișierul unei licențe de test active și este dezactivat după expirare. Expirarea este o oprire definitivă. Alertele pe e-mail respectă preferința pentru expirarea licențelor de test din [Notificări în portal și prin e-mail](/ro/docs/portal-notifications).

## Recomandați și câștigați

Când programul este deschis, clienții firme găsesc **/account/refer** în portal. Pagina conține un link personal și un text scurt de distribuit. Ea numește recompensa, care este fie o sumă scăzută dintr-o factură, fie depozite în plus, iar și prietenul poate primi o recompensă. Regulile ei spun când vine recompensa și dacă există o limită. Nu există recompensă pentru conturile sau firma proprie a clientului și nici pentru un prieten recomandat de un partener Rediacc. Un prieten nou poate fi verificat mai întâi de o persoană.

Banii scăzuți dintr-o factură funcționează în două feluri. Pentru prieten sunt o reducere și micșorează prețul înainte de TVA. Pentru clientul care a distribuit linkul sunt o recompensă: TVA-ul se calculează la prețul întreg, iar recompensa se scade din total. Factura o arată sub total. Recompensa este o sumă în dolari americani. O factură în euro arată aceeași valoare în euro, la cursul listei de prețuri în euro. Dacă factura este mai mică, restul se pierde.

Un client căruia un partener i-a vorbit despre Rediacc poate introduce codul de partener pe pagina abonamentului. Perioada afișată acolo se calculează de la prima creare de cont a firmei, nu de la crearea fiecărui cont. Nu este un cod de reducere.

## Pagini conexe

- [Sisteme și clustere](/ro/docs/subscription-licensing-slots)
- [De ce are nevoie fiecare operațiune](/ro/docs/subscription-licensing-operations)
- [Reînnoirea licențelor pe sisteme](/ro/docs/subscription-licensing-renewal)
- [Lanțul de licențe și delegarea](/ro/docs/license-chain)
- [Instalare on-premise](/ro/docs/on-premise)
