---
title: Partnerportal
description: Siderne for forhandlerpartnere, henvisningsprogrammet, salgsagentens område, indtjening og ranglisten.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: da
sourceHash: "4b54a5a125460a9c"
---

# Partnerportal

Partnerportalen er den del af webportalen, der er for medlemmer af Rediaccs partnerprogram, under **/account/partner**. Her kommer du med i programmet, bliver certificeret, administrerer kunder og testlicenser, registrerer salg og laver tilbud. En person, der hører til både programmet og en almindelig konto, vælger en af dem ved login og kan skifte i sidepanelet. En konto uden for programmet ser en meddelelse om, at der kræves partneradgang. Kunder, salg og tilbud er beskrevet i [Partnerens kunder, salg og tilbud](/da/docs/partner-portal-customers).

Henvisningsprogrammet og rollen som salgsagent har deres egne sider under **/account/partner-program**, som beskrives fra [Bliv en del af henvisningsprogrammet](#join-the-referral-program) og frem. Siderne vises, når programmet er åbent.

## Bliv en del af programmet

1. Åbn linket i invitationsmailen. Det fører til **/account/partner/invite/accept**.
2. Linket melder dig ind i partnerorganisationen og fører videre til portalen.

Mangler linkets token, eller er linket udløbet eller allerede brugt, vises en forklaring. En partneradministrator kan sende en ny invitation. Denne invitation hører til forhandlerprogrammet. Henvisningsprogrammet tilmelder man sig inde i portalen.

## Dashboard, team og profil

| Side | Sti | Bruges til |
|---|---|---|
| Dashboard | `/account/partner` | Fremgang mod næste niveau med kravene til det, en advarsel, når certifikater udløber inden for 30 dage, seneste salg, præstationer og øvelsesstimen |
| Team | `/account/partner/team` | Medlemmer og ventende invitationer. Partneradministratorer kan invitere via arbejdsmail (**Inviter medlem**), fjerne et medlem (**Fjern**) og annullere en invitation (**Annuller**). Andre medlemmer ser kun listen |
| Offentlig profil | `/account/partner/profile` | Opslaget i den offentlige oversigt Find en partner. Du vælger selv, om du vil med. Felterne er visningsnavn, beskrivelse, logo-URL, lande, sprog og ydelser. **Gem opslag** gemmer dem |
| Aftale | `/account/partner/agreement` | Forhandleraftalen på engelsk og tysk til at læse, underskrive og downloade. Siden vises, når Rediacc har åbnet den. Kun ejeren eller en administrator i organisationen kan underskrive, og intet stopper uden en underskrift |

En administrator godkender hvert opslag, og ændrer du et offentligt felt, sendes det til godkendelse igen. Kun en partneradministrator kan redigere.

## Bliv certificeret

1. Åbn **/account/partner/study**. Hvert af de tre forløb (salg, teknik og clustering) består af en række moduler.
2. Åbn et modul. Lektionen har interaktive aktiviteter, og **Markér fuldført** bliver tilgængelig, når alle aktiviteter er prøvet.
3. Når modulerne i et forløb er gennemført, er **Tag eksamen** næste skridt.
4. Åbn **/account/partner/exam/:track**, og vælg **Start eksamen**. Eksamen har 20 spørgsmål på 30 minutter. **Aflever eksamen** beregner resultatet.
5. Med 10 point eller mere har du bestået og får et standardcertifikat. Med 17 point eller mere får du Pro-certifikatet. Består du ikke, anbefaler resultatsiden moduler, du bør gennemgå igen.

Den daglige øvelse på **/account/partner/drill** består af fem spørgsmål uden tidsgrænse. Et forkert svar koster intet, hvert svar viser en forklaring, og opsummeringen viser den nuværende og den længste stime.

## Certifikater

Siden på **/account/partner/certificates** viser certifikater med nummer, indehaver, forløb, datoer og status. **Download PDF** gemmer et certifikat, og **Kopiér kontrollink** giver et link, som alle kan åbne. Fornyelsesdatoerne styrer advarslerne på dashboardet.

Den offentlige side på **/account/verify** kontrollerer et certifikatnummer, og **/account/verify/:certificateNumber** åbner resultatet direkte. Der kræves ikke login. Den viser indehaver, forløb, program, status og datoer eller oplyser, at nummeret ikke blev fundet.

## Salgsstøtte

Oversigten på **/account/partner/enablement** samler salgsargumenter og vejledninger: hvad Rediacc er, en kort præsentation, de vigtigste funktioner, en guide til det første møde, håndtering af indvendinger, positionering over for konkurrenter, en løsningsvælger, produkt kontra ydelser og en forklaring af priserne. Hvert emne åbnes på **/account/partner/enablement/:slug**.

## Bliv en del af henvisningsprogrammet

Når programmet er åbent, kan en organisation blive henvisningspartner på **/account/partner-program/join**. Kun en ejer eller administrator i organisationen kan ansøge. Siden fører dig gennem fem trin:

1. **Land**: hvor virksomheden er registreret, fra hvilket land arbejdet som partner hovedsageligt udføres, og typen af virksomhed, selvstændig eller selskab. Begge lande skal være åbne. Siden viser det, hvis et af dem ikke er det, og så gemmes der intet. Nogle lande kræver en bekræftelse eller et registreringsnummer. Siden viser, hvad der gælder dér, og svarene bliver en del af aftalen.
2. **Virksomhed**: navn, websted og et momsnummer eller et registreringsnummer.
3. **Din indtjening**: honorartabellen, bonussen, grænsen og reglerne på én side med de gældende beløb.
4. **Regler**: fem korte spørgsmål, som du kan prøve så mange gange, du vil.
5. **Aftale**: navn, stilling og en bekræftelse på retten til at underskrive. Portalen kan først bede om en identitetskontrol.

Aftalen har en engelsk og en tysk tekst, og en omskifter viser den ene eller den anden. Begge underskrives samtidig, og én PDF indeholder begge. Den engelske tekst gælder. Hvor den tyske tekst er bedre for partneren, kan partneren støtte sig på den. Ved siden af underskriften står ét spørgsmål, som ikke er en del af aftalen: om [ranglisten](#leaderboard-and-leaving-it) må vise et navn. Intet er valgt på forhånd, og du kan underskrive både med Ja og med Nej.

En ansøgning kan vente, for eksempel på at en medarbejder gennemgår den, på en ledig partnerplads eller på en kontrol af momsnummeret. Siden oplyser årsagen og næste skridt. En afvist ansøgning viser, hvad den, der vurderede den, har skrevet, og hvornår du kan ansøge igen. Efter underskriften viser en velkomstside det personlige link og koden og tilbyder den underskrevne aftale. En partner, hvis aftale er ophørt, kan komme med igen fra forsiden. Kontrollerne køres igen, og når Rediacc har opsagt den tidligere aftale, eller historikken kræver et nærmere blik, træffer en medarbejder først afgørelse.

## Henvisningspartnerens forside og link

Siden på **/account/partner-program** er henvisningspartnerens forside. Den viser det personlige link og koden med kopiknapper og en færdig besked, som åbent siger, at afsenderen får betaling. En partner siger det, hver gang linket eller koden deles, og sender ingen uopfordrede e-mails og foretager ingen uopfordrede opkald. Kun en ejer eller administrator i organisationen ser siden. Honorarer, opsigelsesvarsel og regler for udbetaling følger den underskrevne version af aftalen, så nye beløb gælder først for en partner efter en ny underskrift. Et banner beder om den underskrift, og underskrevne kopier kan downloades her.

En virksomhed tæller, når den tilmelder sig via linket eller indtaster koden på sin abonnementsside. Koden accepteres inden for den periode, portalen viser dér, regnet fra virksomhedens første tilmelding, og kun før dens første betaling. En virksomhed tæller som én kunde, også med flere konti, for eksempel med samme ejer, samme e-maildomæne eller samme momsnummer. Når to partnere introducerer den samme virksomhed, tæller den tidligste introduktion. Kunden ser en meddelelse, der nævner partneren. Listen over introduktioner viser status og honoraret indtil nu uden private oplysninger om kunden.

| Status | Betydning |
|---|---|
| Tilmeldt | Kunden har en konto. Der er endnu intet optjent |
| Har købt | Der findes en bestilling. Honoraret følger betalingen |
| Betaler | Kunden betaler i rater, og honoraret vokser med hver betaling |
| Betalt | Kunden har betalt |
| Tæller ikke | Intet honorar. Rækken angiver årsagen, for eksempel at en anden partner kom først |

En partnerkonto, der er sat på pause eller ophørt, beholder sin liste, og siden forklarer, hvad det betyder for linket.

Nogle introduktioner kan ikke give et honorar, fordi partneren også har en pligt over for kunden. Før den første betaling stiller siden derfor nogle få spørgsmål, for eksempel om partneren træffer beslutningen om købet for en kunde eller rådgiver den mod betaling. Et ja er ingen anklage. En medarbejder ser på det og taler med partneren. Svarene kan gives igen, når noget ændrer sig. Én gang om året spørger siden også, om størstedelen af virksomhedens indtægter kommer fra Rediacc. Intet honorar går tabt på grund af det svar.

## Indtjening og afregninger

Siden på **/account/partner-program/earnings** viser, hvad der er optjent, hvad der kommer på næste afregning, hvad der er overført til senere, og hvad der er udbetalt, med datoen for næste afregning. Der er én afregning for hver måned, og pengene kommer senest på den sidste dag i den følgende måned. Hver afregning kan ses eller downloades som PDF, og en rettelse vises med sin begrundelse.

Honorarer beregnes i amerikanske dollar og udbetales i euro. Afregningen bruger den seneste kurs fra Den Europæiske Centralbank før dens dato. Derefter ændrer beløbet i euro sig ikke.

For en henvisningspartner overføres et beløb under den mindste udbetaling, der er nævnt på siden, til senere og går ikke tabt. Det udbetales mindst én gang om året med afregningen for december eller med næste afregning, når partneren beder om det på siden. En salgsagent har intet mindstebeløb.

Når en kunde får penge tilbage, kan henvisningspartnerens honorar blive lavere. For én kunde er det aldrig mere end en fast andel af de penge, Rediacc beholder. Aftalen angiver andelen, og en lille tilbagebetaling ændrer ofte ingenting. Afregningen viser, hvad der er modtaget, betalt tilbage og beholdt, og hvor højt honoraret derefter højst kan være. En salgsagents provision bliver kun lavere, når årsagen til tilbagebetalingen ikke lå hos Rediacc.

Hver afregning er også fakturaen, medmindre partneren på siden Indtjening vælger at sende egne fakturaer. Fra næste afregning sender partneren så en faktura som PDF til contact@rediacc.com og indtaster dens nummer på afregningens side. Betalingen venter på det nummer.

**Noget er forkert** på en afregning sender en kort besked til en medarbejder, indtil den dato, der vises dér, også efter betalingen. Det stopper ikke betalingen af beløbet på afregningen. Kun den del, der spørges til, venter på svaret.

**Gør indsigelse mod fakturaen** er noget andet, og det er ikke nødvendigt ved et forkert beløb. Loven giver en partner ret til at gøre indsigelse mod afregningen som faktura. Dokumentet er så straks ikke længere en faktura, og det kan ikke fortrydes på siden. Beløbet udbetales stadig. Partneren udsteder sin egen faktura og indtaster dens nummer på afregningens side.

## Skatte- og udbetalingsoplysninger

Et kort på siden Indtjening indeholder det juridiske navn, adresse og land, et moms- eller skattenummer, om der opkræves moms, kontohaveren, IBAN og eventuelt BIC. En udbetaling kræver, at oplysningerne er fuldstændige. Når du gemmer, bliver du bedt om en identitetskontrol. Bagefter vises kun de sidste fire tegn af skattenummeret og IBAN, og et tomt felt beholder den gemte værdi. Hver ændring af bankkontoen eller dens indehaver sender også en e-mail til organisationens ejere og administratorer.

Bankkontoen skal være i partnerens eget navn eller i virksomhedens navn. En konto i et andet navn kontrolleres først af en medarbejder hos Rediacc, og partneren får en e-mail. Pengene er stadig partnerens. Den første betaling til en ny konto venter mindst to og højst syv dage, og Rediacc ringer til partneren, før den sendes. Det beskytter partnerens penge.

## Beregner

Siden på **/account/partner-program/calculator** viser, hvad en bestilling giver. Du angiver planen, antallet af licenser, månedlig eller årlig betaling og en eventuel rabat. Resultatet viser prisen for det første år, honoraret og det højeste, bestillingen kan give. En henvisningspartner ser også bonustrinene. En partner med begge roller vælger, hvilken der skal vises. Forhandlere prissætter deres egne tilbud i tilbudsbyggeren. En partner, der har underskrevet, ser beløbene i den underskrevne version af aftalen. En stor bestilling fra en introduceret kunde sælges direkte af Rediacc og giver det højeste honorar, medmindre en forhandler har registreret kunden først.

## Salgsagenter

Salgsagenter kommer med på invitation. Siden på **/account/partner-program/agent** viser det aktuelle trin:

1. **Ansøg** med antallet af medarbejdere og hvor det kan ses, vejen ind (en henvisningspartner, hvis kunder har betalt, eller en etableret virksomhed), de to lande med deres spørgsmål, virksomhedens oplysninger, nogle få spørgsmål om erfaring og referencer. Agenter er virksomheder med mindst 3 medarbejdere. En mindre virksomhed ser vejen til henvisningsprogrammet, og der gemmes intet. En medarbejder læser hver ansøgning.
2. Tag [interviewet](#agent-interview).
3. Acceptér invitationen inden den viste dato ved at læse og underskrive kontrakten. Rediacc underskriver derefter også, og PDF'en kan downloades. De to sprog og spørgsmålet om navnet virker som i [henvisningsprogrammet](#join-the-referral-program).

En aktiv agent finder et kort med et personligt link og en kode, indtjeningen, links til afregningerne og beregneren, kunderne, materialet, der skal læses, før man taler med kunder, og kontrakten. Underskrevne kopier kan downloades. Én gang om året bekræfter en kort erklæring, at arbejdet stadig er selvstændigt. En ny version af kontrakten vises til gennemlæsning og underskrift.

Nogle gange kommer en kunde gennem en agents arbejde, men uden link eller kode, eller andre har også været med. Agenten kan indberette kunden på den samme side, også efter at kontrakten er ophørt. Der spørges om navnet, kontoens e-mailadresse, dagen for den første kontakt og hvad agenten har gjort. Agenten giver kontaktpersonen hos kunden besked, før indberetningen sendes. En medarbejder træffer afgørelsen og begrunder den. Når en anden partner har kunden, kan agenten få en andel.

## Agentinterview

Siden på **/account/partner-program/interview** er til inviterede kandidater, og agentsiden linker til den. En velkomstside forklarer, hvad der sker, og en samtykketekst kommer før alle spørgsmål. Svarene kan gives mundtligt eller skriftligt. Begge måder bruger de samme spørgsmål og tæller lige meget.

I samtalen taler en AI med kandidaten, ikke et menneske. Først testes mikrofonen, og samtalen kan stoppes når som helst og fortsættes skriftligt. Et skriftligt udkast gemmes, mens du skriver, og sendte svar kan ikke ændres.

En medarbejder læser svarene og træffer afgørelsen. Der gives ingen point. Svarene gemmes som tekst indtil den dato, der vises på siden, og lyden gemmes ikke. På samme side kan de downloades eller slettes. Er ansøgningen endnu ikke afgjort, går den tilbage til en medarbejder, som kan invitere kandidaten til et nyt interview. Efter en samtale kan kandidaten læse den skrevne tekst og sige, hvad der er forkert i den, indtil afgørelsen er truffet.

## Opsigelse

Begge parter kan opsige en underskrevet aftale. En ejer eller administrator opsiger i portalen med **Opsig** på henvisningspartnerens forside eller agentsiden. Portalen viser først slutdatoen og kan bede om en identitetskontrol. Opsigelse pr. brev eller e-mail gælder også, og en medarbejder hos Rediacc registrerer den. Indtil slutdatoen fortsætter alt som før. Opsigelsesfristen og reglerne for tiden efter ophøret står i aftalen, som fortsat kan hentes som PDF. En salgsagent, der opsiger, kan miste en betaling ved kontraktens udløb, så det er værd at læse det afsnit først.

Efter ophøret tæller nye kunder via link og kode ikke længere, listen over introduktioner kan stadig ses, og optjente honorarer består. Det er muligt at komme tilbage senere, og nogle gange træffer en medarbejder først afgørelse.

En konto kan ikke lukkes, så længe den har en aftale, har penge til gode eller stadig kan optjene et honorar fra en introduceret kunde. Efter ophøret af en henvisningsaftale kan ejeren vente på de honorarer eller give afkald på dem og lukke kontoen straks. Et afkald kan ikke fortrydes. En salgsagents provision kan man ikke give afkald på, så den konto forbliver åben, indtil der ikke kan komme mere provision.

## Ranglisten, og hvordan du forlader den

Siden på **/account/partner-program/leaderboard** viser din personlige fremgang og dine mærker. Når der er nok partnere med, kommer der en sammenligning til, derefter fælles milepæle og senere de ti første partnere, hver med et interval for antallet af kunder. Et navn vises kun, hvis partneren har sagt ja. Alle andre vises som ”Partner”. Denne liste starter først efter et varsel på forhånd med en forhåndsvisning. Siden viser aldrig penge eller hvem kunderne er.

Spørgsmålet om navnet stilles ved underskriften. Partneren vælger det navn, der skal vises, og det kan være et andet end virksomhedens navn. Svaret kan når som helst ændres på denne side med ét klik, og det ændrer intet ved aftalen eller betalingen. En medarbejder hos Rediacc kan fjerne et navn, for eksempel når det tilhører en anden virksomhed. Siden viser så årsagen, og partneren kan vælge et andet navn.

**Forlad ranglisten** fjerner en partner fra det, andre ser, straks og når som helst. Kontrakten og honorarerne er de samme, og med **Kom tilbage** er du med igen.

## Partnerchat

På siden **/account/partner-program/chat** svarer en AI på spørgsmål om produktet og partnerprogrammet ud fra den offentlige dokumentation og salgsvejledningerne med links til sine kilder. Den kan tage fejl, så det er en god idé at kontrollere de sider, der linkes til. Spørgsmål virker bedst på engelsk. Kundenavne og hemmeligheder hører ikke hjemme i chatten, og siden oplyser, hvordan teksten behandles. Chatten er for aktive partnere.

## Henvis og tjen

Siden på **/account/refer** er for erhvervskunder. En aktiv partner deler i stedet partnerlinket. Ordningen er beskrevet i [Abonnement og licenser](/da/docs/subscription-licensing#refer-and-earn).

## Relateret

- [Partnerens kunder, salg og tilbud](/da/docs/partner-portal-customers)
- [Partneradministration](/da/docs/admin-portal-partners)
- [Abonnement og licenser](/da/docs/subscription-licensing)
