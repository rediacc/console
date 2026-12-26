---
title: "Darbi, biļetes un statusa vaicāšana"
description: "Kā ierīču plaknes komandas darbojas kā darbi, kā klienti pieslēdzas atkārtoti un kas notiek ar turpmākajiem soļiem"
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: lv
sourceHash: "5d54f2b562339fb8"
---

# Darbi, biļetes un statusa vaicāšana

Katra ierīču plaknes komanda ierīcē darbojas kā darbs. Pārtrūcis savienojums darbu nekad neaptur, un jebkurš klients var turpināt sekot darbam pēc tā ID. Par izpildes modeli skatiet [Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor).

## Pieslēgšanās logs

Izpildītājs darba notikumus straumē līdz 20 sekundēm un, kamēr jaunu notikumu nav, ik pēc 10 sekundēm sūta dzīvības signālu (heartbeat).

- Darbs, kas beidzas šajā logā, atgriež rezultātu tajā pašā pieprasījumā.
- Ilgāks darbs vispirms parāda rindu, kurā nosaukta ierīce un darbi, kas pārklājas, un tad atgriež `state: running` ar darba ID.

Pēc tam klients vaicā notikumus pēc pēdējās redzētās rindas, pēc tukšām atbildēm palielinot pauzes, un var atcelt darbu. Abiem izsaukumiem piemēro to pašu politiku kā komandai, kas darbu sāka.

## Darbu pārvaldība no CLI

Katrs izsaukums CLI konfigurācijas mapē ieraksta biļeti.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` beidzas ar darba izejas kodu. Ja darbs bija veiksmīgs, bet kāds turpmākais solis neizdevās vai vēl gaida, komanda beidzas ar kodu 1. Nospiežot Ctrl-C sekošanas laikā, jūs atvienojaties, bet darbs turpinās.

## Turpmākie soļi

Tas, kas jāizdara pēc darba beigām, piemēram, rezultāta ierakstīšana konfigurācijā vai saraksta izdrukāšana, ir **solis**, kas reģistrēts biļetē un ierīcē. Solis izpildās vienreiz, tur, kur vispirms pamana darba beigas: pašā komandā, `rdc job wait`, nākamās komandas izdrukātajā paziņojumā vai izpildītāja vaicājumā.

- Veiksmes solis izpildās tikai tad, ja darbs bija veiksmīgs. Neveiksmes solis, piemēram, atgriešana iepriekšējā stāvoklī, izpildās tikai tad, ja darbs neizdevās vai tika atcelts.
- Darbs, kas beidzas pieslēgšanās logā, pabeidz savus soļus arī tad, ja klients atvienojies.
- Soļi izpildās tikai tai konfigurācijai, kas darbu sāka. Jebkura cita konfigurācija rāda `N steps pending for config <name>`.
- Nākamās komandas paziņojums gaidošos soļus izpilda līdz 20 sekundēm, tikai interaktīvā teksta režīmā. Ar `-o json`, `-q` vai MCP tas neko neizpilda un stderr izvadā izdrukā `steps pending: rdc job wait <id>`.
- Solis, kas izpildās pēc tam, kad tā komanda ir beigusies, neko nedara, ja tas, kam solis bija paredzēts, kopš tā laika ir mainījies. Pirms kaut ko neatgriezeniski dzēst, tas pajautā cilvēkam pie termināļa; ja neviens cilvēks nevar atbildēt, tas to nedzēš un nosauc izpildāmo komandu.
- Kamēr soļi gaida, pakalpojums turpina darboties, bet kavējas DNS nosaukumi, sertifikātu sinhronizācija, URL saraksts pēc `repo up`, atzarojuma, migrācijas vai atjaunošanas rezerves kopiju grafiki un bāzes ieraksts nākamajai nosūtīšanai. `rdc job list` rāda `steps pending`.

## Darbi, kas pārklājas

Ja palaišana pārklājas ar darbu, kas vēl darbojas tajā pašā repozitorijā vai ierīcē, tiek izdrukāts brīdinājums ar komandu, kas tam pieslēdzas. Ja pārklāšanās politika palaišanu noraida, komanda beidzas ar kodu 15 (`BUSY`), un atteikumā uzskaitīti darbi, kas pārklājas.

## Komandas, kas nav darbi

Interaktīvās komandas (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), klienta puses pārsūtīšanas (`repo sync upload`, `download` un `status`, `backup upload` un `download`), `job` komandas, `serve`, `cluster kubeconfig` un `machine access push` nedarbojas kā darbi. `machine provision` un `deprovision` lokālie OpenTofu posmi darbojas klientā. Visas pārējās ierīču plaknes komandas ir darbi.

## Glabāšana

| Darbs | Cik ilgi glabā |
|---|---|
| Pabeigts tikai lasīšanas darbs | 1 stundu |
| Jebkurš cits pabeigts darbs | 7 dienas |
| Darbs ar neizpildītu soli | 7 dienas |
| Darbs, kas vēl darbojas | Nekad netiek dzēsts |

Darbu krātuvē (spool) glabājas ne vairāk kā 2000 pabeigtu darbu un 256 MiB. Vispirms dzēš vecākos, bet darbus ar neizpildītiem soļiem izlaiž. Tīrīšana notiek, kad sākas kāds darbs, ne biežāk kā reizi stundā.

## Saistītās lapas

- [Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor)
- [Tīmekļa konsole](/lv/docs/web-console)
- [Izpildītāja piekļuve un ierīču caurlaides](/lv/docs/proxy-and-executor-access)
