---
title: Partneru portāls
description: Tālākpārdevēju partneru lapas, ieteikumu programma, tirdzniecības aģenta sadaļa, ienākumi un līderu saraksts.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: lv
sourceHash: "4b54a5a125460a9c"
---

# Partneru portāls

Partneru portāls ir tīmekļa portāla daļa Rediacc partneru programmas dalībniekiem, adresē **/account/partner**. Tajā var pievienoties programmai, iegūt sertifikātu, pārvaldīt klientus un testa licences, kā arī reģistrēt darījumus un veidot piedāvājumus. Ja cilvēkam ir gan programmas, gan parasts konts, viņš vienu izvēlas pierakstoties un var pārslēgties sānjoslā. Kontam ārpus programmas parādās paziņojums, ka vajadzīga partnera piekļuve. Klienti, darījumi un piedāvājumi aprakstīti lapā [Partneru klienti, darījumi un piedāvājumi](/lv/docs/partner-portal-customers).

Ieteikumu programmai un tirdzniecības aģenta lomai ir savas lapas adresē **/account/partner-program**. Tās aprakstītas, sākot no sadaļas [Pievienošanās ieteikumu programmai](#join-the-referral-program). Šīs lapas parādās, kad programma ir atvērta.

## Pievienošanās programmai

1. Atveriet saiti uzaicinājuma e-pastā. Tā ved uz **/account/partner/invite/accept**.
2. Saite pievieno jūs partnera organizācijai un atver portālu.

Ja saitē trūkst pilnvaras, tā ir beigusies vai jau izmantota, parādās paskaidrojums. Partnera administrators var nosūtīt jaunu uzaicinājumu. Šis uzaicinājums attiecas uz tālākpārdevēju programmu. Ieteikumu programmai pievienojas portālā.

## Informācijas panelis, komanda un profils

| Lapa | Ceļš | Lietojums |
|---|---|---|
| Informācijas panelis | `/account/partner` | Līmeņa progress ar nākamā līmeņa prasībām, brīdinājums, ja sertifikātu termiņš beidzas 30 dienu laikā, nesenie darījumi, sasniegumi un treniņu sērija |
| Komanda | `/account/partner/team` | Dalībnieki un neapstiprinātie uzaicinājumi. Partnera administratori var **Uzaicināt dalībnieku** ar darba e-pasta adresi, **Noņemt** dalībnieku un **Atcelt** uzaicinājumu. Pārējie dalībnieki sarakstu var tikai skatīt |
| Publiskais profils | `/account/partner/profile` | Ieraksts publiskajā direktorijā „Atrast partneri”. Ieraksts tur parādās tikai pēc paša izvēles. Lauki ir parādāmais nosaukums, apraksts, logotipa URL, valstis, valodas un pakalpojumi. **Saglabāt ierakstu** tos saglabā |
| Līgums | `/account/partner/agreement` | Tālākpārdevēja līgums angļu un vācu valodā, ko lasīt, parakstīt un lejupielādēt. Lapa parādās, kad Rediacc to ir atvērusi. Parakstīt var tikai organizācijas īpašnieks vai administrators, un arī bez paraksta viss turpina darboties |

Katru ierakstu apstiprina administrators, un, mainot jebkuru publisku lauku, tas atkal jāapstiprina. Rediģēt var tikai partnera administrators.

## Sertifikāta iegūšana

1. Atveriet **/account/partner/study**. Trīs virzieni (pārdošana, tehniskais un klasterizācija) ir moduļu virknes.
2. Atveriet moduli. Tā nodarbībā ir interaktīvi uzdevumi, un **Atzīmēt kā pabeigtu** kļūst pieejams, kad visi uzdevumi ir izmēģināti.
3. Kad virziena moduļi ir pabeigti, nākamais solis ir **Kārtot eksāmenu**.
4. Atveriet **/account/partner/exam/:track** un izvēlieties **Sākt eksāmenu**. Eksāmenā ir 20 jautājumi 30 minūtēs. **Iesniegt eksāmenu** to novērtē.
5. Ar 10 vai vairāk punktiem eksāmens ir nokārtots, un tiek izsniegts standarta sertifikāts. Par 17 vai vairāk punktiem izsniedz Pro sertifikātu. Ja neizdodas, rezultātu skats iesaka moduļus, kurus atkārtot.

Dienas treniņš adresē **/account/partner/drill** ir pieci jautājumi dienā bez laika ierobežojuma. Nepareiza atbilde neko nemaksā, pie katras atbildes ir paskaidrojums, un kopsavilkumā redzama pašreizējā un garākā sērija.

## Sertifikāti

Lapā **/account/partner/certificates** redzami sertifikāti ar numuru, turētāju, virzienu, datumiem un statusu. **Lejupielādēt PDF** saglabā sertifikātu, un **Kopēt pārbaudes saiti** dod saiti, ko var atvērt ikviens. Informācijas paneļa brīdinājumi balstās uz pagarināšanas datumiem.

Publiskā lapa **/account/verify** pārbauda sertifikāta numuru, un **/account/verify/:certificateNumber** uzreiz atver rezultātu. Pierakstīties nevajag. Tā parāda turētāju, virzienu, programmu, statusu un datumus vai paziņo, ka numurs nav atrasts.

## Pārdošanas atbalsts

Saraksts adresē **/account/partner/enablement** apkopo sarunu punktus un ceļvežus: kas ir Rediacc, īsā prezentācija, galvenās iespējas, pirmās tikšanās ceļvedis, iebildumu risināšana, pozicionējums pret konkurentiem, risinājuma izvēles palīgs, produkts salīdzinājumā ar pakalpojumiem un cenu skaidrojums. Katra tēma atveras adresē **/account/partner/enablement/:slug**.

## Pievienošanās ieteikumu programmai

Kad programma ir atvērta, organizācija var kļūt par ieteikumu partneri adresē **/account/partner-program/join**. Pieteikties var tikai organizācijas īpašnieks vai administrators. Lapa ved cauri pieciem soļiem:

1. **Valsts**: kur uzņēmums ir reģistrēts un no kuras valsts galvenokārt veic partnera darbu, kā arī uzņēmējdarbības veids: pašnodarbinātais vai uzņēmums. Abām valstīm jābūt atvērtām. Ja kāda nav, lapa to pasaka, un nekas netiek saglabāts. Dažās valstīs prasa apstiprinājumu vai reģistra numuru. Lapa parāda, kas attiecas uz konkrēto valsti, un atbildes kļūst par līguma daļu.
2. **Uzņēmums**: nosaukums, vietne un PVN reģistrācijas numurs vai reģistrācijas numurs.
3. **Ko nopelnāt**: atlīdzību tabula, prēmija, ierobežojums un noteikumi vienā lapā, ar spēkā esošajām summām.
4. **Noteikumi**: pieci īsi jautājumi, uz kuriem var atbildēt tik reižu, cik vajag.
5. **Līgums**: vārds, amats un apstiprinājums par tiesībām parakstīt. Portāls vispirms var prasīt identitātes pārbaudi.

Līgumam ir teksts angļu un vācu valodā, un slēdzis parāda vienu vai otru. Abus paraksta kopā, un vienā PDF ir abi. Noteicošais ir teksts angļu valodā. Ja vācu teksts partnerim ir labvēlīgāks, partneris var uz to paļauties. Blakus parakstam ir viens jautājums, kas nav līguma daļa: vai [līderu sarakstā](#leaderboard-and-leaving-it) drīkst rādīt vārdu. Nekas nav izvēlēts iepriekš, un parakstīt var gan ar „Jā”, gan ar „Nē”.

Pieteikumam var nākties gaidīt, piemēram, līdz to izskata cilvēks, atbrīvojas partnera vieta vai ir pārbaudīts PVN reģistrācijas numurs. Lapa nosauc iemeslu un nākamo soli. Noraidītam pieteikumam redzams, ko uzrakstīja vērtētājs un kad var pieteikties atkārtoti. Pēc parakstīšanas sveiciena lapa parāda personīgo saiti un kodu un piedāvā parakstīto līgumu. Partneris, kura līgums ir beidzies, var pievienoties atkārtoti no sākumlapas. Pārbaudes notiek vēlreiz, un, ja iepriekšējo līgumu izbeidza Rediacc vai tā vēsture jāpārskata, vispirms lemj cilvēks.

## Ieteikumu sākumlapa un saite

Lapa **/account/partner-program** ir ieteikumu partnera sākumlapa. Tajā redzama personīgā saite un kods ar kopēšanas pogām, kā arī gatavs ziņojums, kurā atklāti pateikts, ka sūtītājs par to saņem samaksu. Partnerim tas jāpasaka visur, kur viņš dalās ar saiti vai kodu. Viņš nesūta nepieprasītus e-pastus un neveic nepieprasītus zvanus. Šo lapu redz tikai organizācijas īpašnieks vai administrators. Atlīdzības, uzteikuma un izmaksu noteikumus nosaka parakstītā līguma versija, tāpēc jaunas summas partnerim ir spēkā tikai pēc jauna paraksta. Parakstīt aicina paziņojuma josla, un parakstītās kopijas var lejupielādēt šeit.

Uzņēmums tiek ieskaitīts, ja tas reģistrējas, izmantojot saiti, vai ievada kodu savā abonementa lapā. Kodu pieņem termiņā, kas norādīts šajā lapā, skaitot no šī uzņēmuma pirmās reģistrācijas, un tikai pirms tā pirmā maksājuma. Uzņēmums skaitās kā viens klients pat ar vairākiem kontiem, piemēram, ja tiem ir viens īpašnieks, viens uzņēmuma e-pasta domēns vai viens PVN reģistrācijas numurs. Ja ar vienu uzņēmumu mūs iepazīstina divi partneri, ņem vērā agrāko iepazīstināšanu. Klients redz paziņojumu, kurā nosaukts partneris. Iepazīstināšanu sarakstā redzams statuss un līdz šim nopelnītā atlīdzība, bez klienta privātām ziņām.

| Statuss | Nozīme |
|---|---|
| Reģistrējies | Klientam ir konts. Vēl nekas nav nopelnīts |
| Nopircis | Ir pasūtījums. Atlīdzība pienākas pēc maksājuma |
| Maksā | Klients maksā pa daļām, un atlīdzība aug ar katru maksājumu |
| Samaksāts | Klients ir samaksājis |
| Netiek ieskaitīts | Atlīdzības nav. Rindā norādīts iemesls, piemēram, ka cits partneris bija pirmais |

Apturēts vai izbeigts partnera konts saglabā savu sarakstu, un lapā paskaidrots, kas notiek ar saiti.

Par dažām iepazīstināšanām atlīdzību nevar saņemt, jo partnerim ir arī pienākums pret klientu. Tāpēc pirms pirmā maksājuma lapa uzdod dažus jautājumus, piemēram, vai partneris klienta vārdā lemj par pirkumu vai par samaksu to konsultē. Atbilde „jā” nav apsūdzība. Cilvēks to izskata un aprunājas ar partneri. Ja kaut kas mainās, atbildes var sniegt vēlreiz. Reizi gadā lapa arī jautā, vai lielākā daļa uzņēmējdarbības ienākumu nāk no Rediacc. Šīs atbildes dēļ atlīdzība netiek zaudēta.

## Ienākumi un izraksti

Lapā **/account/partner-program/earnings** redzams, kas ir nopelnīts, kas būs nākamajā izrakstā, kas pārnests uz priekšu un kas izmaksāts, kā arī nākamā izraksta datums. Par katru mēnesi ir viens izraksts, un nauda pienāk vēlākais nākamā mēneša pēdējā dienā. Katru izrakstu var apskatīt vai lejupielādēt PDF formātā, un labojums ir norādīts ar iemeslu.

Atlīdzības aprēķina ASV dolāros un izmaksā eiro. Izrakstā izmantots Eiropas Centrālās bankas pēdējais kurss pirms izraksta dienas. Pēc tam summa eiro nemainās.

Ieteikumu partnerim summa, kas ir mazāka par lapā norādīto mazāko izmaksu, tiek pārnesta uz priekšu un nepazūd. To izmaksā vismaz reizi gadā ar decembra izrakstu vai ar nākamo izrakstu, ja partneris to lapā palūdz. Tirdzniecības aģentam mazākās summas nav.

Ja klients saņem naudu atpakaļ, ieteikumu partnera atlīdzība var būt mazāka. Par vienu klientu tā nekad nav lielāka par noteiktu daļu no naudas, ko Rediacc patur. Šo daļu nosaka līgums, un neliela atmaksa bieži neko nemaina. Izrakstā redzams, cik saņemts, atdots un paturēts, un kāda tādā gadījumā ir lielākā iespējamā atlīdzība. Tirdzniecības aģenta komisijas maksa ir mazāka tikai tad, ja par atmaksas iemeslu neatbild Rediacc.

Katrs izraksts ir arī rēķins, ja vien partneris ienākumu lapā neizvēlas sūtīt savus rēķinus. Tad, sākot ar nākamo izrakstu, partneris nosūta rēķinu PDF formātā uz contact@rediacc.com un ievada tā numuru izraksta lapā. Maksājums gaida šo numuru.

**Kaut kas nav pareizi** izrakstā nosūta īsu ziņu cilvēkam. To var izdarīt līdz tur norādītajam datumam, arī pēc izmaksas. Tas neaptur izrakstā norādītās summas izmaksu. Atbildi gaida tikai tā daļa, par kuru jautāts.

**Iebilst pret rēķinu** ir cita darbība, un nepareizas summas gadījumā tā nav vajadzīga. Likums ļauj partnerim iebilst pret izrakstu kā rēķinu. Tad dokuments uzreiz vairs nav rēķins, un šajā lapā to atsaukt nevar. Summa tik un tā tiek izmaksāta. Partneris izraksta savu rēķinu un ievada tā numuru izraksta lapā.

## Nodokļu un izmaksu rekvizīti

Kartītē ienākumu lapā ir juridiskais nosaukums, adrese un valsts, PVN reģistrācijas vai nodokļu maksātāja numurs, atzīme, vai tiek piemērots PVN, konta turētājs, IBAN un neobligāts BIC. Izmaksai šiem rekvizītiem jābūt pilnīgiem. Saglabājot tiek prasīta identitātes pārbaude. Pēc tam no nodokļu maksātāja numura un IBAN redzamas tikai pēdējās četras rakstzīmes, un tukši atstāts lauks saglabā iepriekšējo vērtību. Par katru bankas konta vai tā turētāja maiņu organizācijas īpašnieki un administratori saņem arī e-pastu.

Bankas kontam jābūt uz paša partnera vai tā uzņēmuma vārda. Kontu uz cita vārda vispirms izskata cilvēks no Rediacc, un partneris saņem e-pastu. Nauda paliek partnerim. Pirmais maksājums uz jaunu kontu gaida vismaz divas un ne vairāk kā septiņas dienas, un pirms tā nosūtīšanas Rediacc piezvana partnerim. Tas aizsargā partnera naudu.

## Kalkulators

Lapa **/account/partner-program/calculator** parāda, cik partneris nopelna ar pasūtījumu. Tajā norāda plānu, licenču skaitu, ikmēneša vai ikgadēju maksājumu un neobligātu atlaidi. Rezultātā redzama pirmā gada cena, atlīdzība un lielākā summa, ko pasūtījums var dot. Ieteikumu partneris redz arī prēmijas pakāpes. Partneris, kuram ir abas lomas, izvēlas, kuru aprēķinu rādīt. Tālākpārdevēji savus piedāvājumus aprēķina piedāvājumu veidotājā. Partneris, kurš ir parakstījis līgumu, redz parakstītās līguma versijas summas. Lielu pasūtījumu no iepazīstināta klienta pārdod tieši Rediacc, un tas dod augstāko atlīdzību, ja vien tālākpārdevējs šo klientu nav reģistrējis pirmais.

## Tirdzniecības aģenti

Tirdzniecības aģenti pievienojas ar uzaicinājumu. Lapā **/account/partner-program/agent** redzams pašreizējais solis:

1. **Piesakieties**, norādot darbinieku skaitu un kur to var pārbaudīt, ceļu (ieteikumu partneris, kura klienti ir samaksājuši, vai uzņēmums ar pieredzi), abas valstis un atbildes uz to jautājumiem, uzņēmuma ziņas, un atbildiet uz dažiem jautājumiem par pieredzi un atsauksmēm. Aģenti ir uzņēmumi ar vismaz 3 darbiniekiem. Mazāks uzņēmums redz ceļu uz ieteikumu programmu, un nekas netiek saglabāts. Katru pieteikumu izlasa cilvēks.
2. Piedalieties [intervijā](#agent-interview).
3. Līdz norādītajam datumam pieņemiet uzaicinājumu: izlasiet un parakstiet līgumu. Tad paraksta arī Rediacc, un PDF var lejupielādēt. Abas valodas un jautājums par vārdu darbojas tāpat kā [ieteikumu programmā](#join-the-referral-program).

Aktīvs aģents redz kartīti ar personīgo saiti un kodu, ienākumus, saites uz izrakstiem un kalkulatoru, klientus, materiālus, kas jāizlasa pirms sarunām ar klientiem, un līgumu. Parakstītās kopijas var lejupielādēt. Reizi gadā ar īsu deklarāciju jāapstiprina, ka darbs joprojām ir neatkarīgs. Jauna līguma versija tiek parādīta izlasīšanai un parakstīšanai.

Dažreiz klients atnāk, pateicoties aģenta darbam, bet bez saites vai koda, vai arī piedalījušies arī citi. Aģents par šo klientu var ziņot tajā pašā lapā, arī pēc līguma beigām. Tajā prasa nosaukumu, konta e-pasta adresi, pirmā kontakta dienu un to, ko aģents darīja. Pirms ziņojuma nosūtīšanas aģents par to informē klienta kontaktpersonu. Lēmumu pieņem cilvēks un norāda iemeslu. Ja klients pieder citam partnerim, aģents var saņemt daļu.

## Aģenta intervija

Lapa **/account/partner-program/interview** ir uzaicinātam kandidātam, un uz to ved saite aģenta lapā. Sveiciena lapa paskaidro, kas notiek, un pirms jebkura jautājuma ir piekrišanas teksts. Atbildēt var mutiski vai rakstiski. Abos veidos jautājumi ir vieni un tie paši, un abi tiek vērtēti vienādi.

Sarunā ar kandidātu runā MI, nevis cilvēks. Vispirms ir mikrofona pārbaude, un sarunu var jebkurā brīdī pārtraukt un turpināt rakstiski. Rakstītais melnraksts tiek saglabāts rakstīšanas laikā, un nosūtītas atbildes mainīt nevar.

Atbildes izlasa un lēmumu pieņem cilvēks. Punktu vērtējuma nav. Atbildes glabā kā tekstu līdz lapā norādītajam datumam, un skaņu neglabā. Tajā pašā lapā tās var lejupielādēt vai dzēst. Ja par pieteikumu vēl nav nolemts, to atkal izskata cilvēks, kurš var uzaicināt kandidātu uz jaunu interviju. Pēc sarunas kandidāts līdz lēmuma pieņemšanai var izlasīt pierakstīto tekstu un norādīt, kas tajā nav pareizi.

## Līguma uzteikšana

Parakstītu līgumu var izbeigt jebkura puse. Īpašnieks vai administrators to uzteic portālā ar pogu **Uzteikt līgumu** ieteikumu sākumlapā vai aģenta lapā. Portāls vispirms parāda beigu datumu un var prasīt identitātes pārbaudi. Derīgs ir arī uzteikums vēstulē vai e-pastā, un to reģistrē cilvēks no Rediacc. Līdz beigu datumam viss turpinās kā iepriekš. Uzteikuma termiņš un noteikumi par laiku pēc beigām ir līgumā, kas arī vēlāk ir pieejams PDF formātā. Tirdzniecības aģents, kurš uzteic līgumu, var zaudēt maksājumu līguma beigās, tāpēc šo līguma sadaļu ieteicams izlasīt vispirms.

Pēc līguma beigām jaunus klientus ar saiti un kodu vairs neieskaita, iepazīstināšanu saraksts paliek redzams un nopelnītās atlīdzības saglabājas. Vēlāk var atgriezties, un dažreiz vispirms lemj cilvēks.

Kontu nevar slēgt, kamēr tam ir spēkā līgums, tam pienākas nauda vai tas vēl var nopelnīt atlīdzību par iepazīstinātu klientu. Pēc ieteikumu līguma beigām īpašnieks var šīs atlīdzības sagaidīt vai atteikties no tām un slēgt kontu uzreiz. Atteikšanos nevar atsaukt. No tirdzniecības aģenta komisijas maksas atteikties nevar, tāpēc šis konts paliek atvērts, līdz komisijas maksa vairs nevar pienākt.

## Līderu saraksts un tā pamešana

Lapā **/account/partner-program/leaderboard** redzams personīgais progress un nozīmītes. Kad piedalās pietiekami daudz partneru, parādās salīdzinājums, pēc tam kopīgie atskaites punkti un vēlāk pirmie desmit partneri, katrs ar klientu skaita diapazonu. Vārds redzams tikai tad, ja partneris ir atbildējis „jā”. Visi pārējie redzami kā „Partneris”. Šo sarakstu ievieš tikai pēc iepriekšēja paziņojuma ar priekšskatījumu. Lapā nekad nav redzamas summas vai tas, kas ir klienti.

Jautājumu par vārdu uzdod parakstīšanas brīdī. Partneris izvēlas rādāmo vārdu, un tas var atšķirties no uzņēmuma nosaukuma. Atbildi šajā lapā var jebkurā laikā mainīt ar vienu klikšķi, un tas neko nemaina ne līgumā, ne atlīdzībā. Cilvēks no Rediacc var vārdu noņemt, piemēram, ja tas pieder citam uzņēmumam. Tad lapā redzams iemesls, un partneris var izvēlēties citu vārdu.

**Pamest līderu sarakstu** paslēpj partneri no pārējiem. To var izdarīt jebkurā laikā, un tas notiek uzreiz. Līgums un atlīdzības nemainās, un ar **Atgriezties** var pievienoties atkal.

## Partneru tērzēšana

Lapā **/account/partner-program/chat** MI atbild uz jautājumiem par produktu un partneru programmu, izmantojot publisko dokumentāciju un pārdošanas ceļvežus, un dod saites uz avotiem. Tas var kļūdīties, tāpēc norādītās lapas ieteicams pārbaudīt. Vislabāk jautāt angļu valodā. Nerakstiet tērzēšanā klientu nosaukumus un noslēpumus. Lapā norādīts, kā teksts tiek apstrādāts. Tērzēšana ir paredzēta aktīviem partneriem.

## Iesakiet un pelniet

Lapa **/account/refer** ir paredzēta uzņēmumu klientiem. Aktīvs partneris tā vietā dalās ar partnera saiti. Programma aprakstīta lapā [Abonements un licencēšana](/lv/docs/subscription-licensing#refer-and-earn).

## Saistītās lapas

- [Partneru klienti, darījumi un piedāvājumi](/lv/docs/partner-portal-customers)
- [Partneru administrēšana](/lv/docs/admin-portal-partners)
- [Abonements un licencēšana](/lv/docs/subscription-licensing)
