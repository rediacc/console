---
title: "Kriminālistika: pierādījumi no kompromitēta repozitorija iekšienes"
description: "Reģistrējiet tīkla plūsmas un sensitīvu failu atvēršanu katrā repozitorijā izvēlētā tveršanas līmenī un glabājiet to kā parakstītus, ķēdē saistītus pierādījumus, kas saglabājas pēc kompromitēšanas."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: lv
sourceHash: "a4fb641949a85020"
---

# Kriminālistika

Ja repozitorijā esoša programmatūra ir kompromitēta, kriminālistika atbild uz diviem jautājumiem: kad dati tika izņemti un kuri dati. Rediacc nevar novērst ievainojamību trešās puses programmatūrā, tāpēc tas reģistrē pierādījumus, kas saglabājas pēc kompromitēšanas. Ierīcē esošs vācējs glabā ierakstus ārpus repozitorija, un tie tiek nosūtīti uz krātuvi, ko klienta administratori nevar mainīt. Rediacc mitinātajos kontos šī krātuve ir plānota un vēl nav pieejama, tāpēc ieraksti tur netiek glabāti.

Ieraksti pierāda apjomu, galamērķi un laiku, nevis saturu. [Reaģēšana uz incidentiem](/lv/docs/incident-response) šos ierakstus izmanto, un [incidentu ziņojumi](/lv/docs/incident-reports) tos pārvērš parakstītos dokumentos uzraudzības iestādei.

## Kas tiek reģistrēts

Datus tver katram repozitorijam atsevišķi.

| Ieraksts | Saturs |
|---|---|
| Tīkla plūsma | Laiks, process, galamērķa adrese un ports, protokols, izejošie un ienākošie baiti, DNS nosaukums, ASN un valsts, ja zināmi |
| Faila atvēršana | Laiks, process un ceļš, ja ceļš ir sensitīvo sarakstā |
| Dzīvības signāls | Parakstīts marķieris katrā pakā, lai apturēts vācējs būtu redzams kā pārrāvums, nevis kā klusums |

Noklusējuma sensitīvo sarakstā ir `.env` faili, atslēgas, sertifikāti, paroļu datubāzes un datubāzu izraksti (dump). Repozitorijs var sarakstu papildināt vai aizstāt. Pārsūtīto datu un failu saturs nekad netiek reģistrēts.

## Tveršanas līmeņa iestatīšana

Katram repozitorijam ir viens līmenis. Augstāks līmenis reģistrē visu, ko reģistrē zemākais.

| Līmenis | Reģistrē |
|---|---|
| `basic` | Kopsavilkumu ik pēc 5 minūtēm katram galamērķim, portam un protokolam |
| `standard` | Plūsmas ierakstu katru minūti ar procesu un DNS nosaukumu |
| `full` | Standarta līmenis un arī failu atvēršana sensitīvos ceļos |

```bash
rdc forensics level mail standard
```

Līmenis nevar būt augstāks par to, ko ietver plāns, un plāns bez kriminālistikas kvotas neko nereģistrē. Kriminālistika ir tikai maksas plāniem, un pēc pārejas uz augstāku plānu vēsture sākas no nulles. Plāna kriminālistikas kvota ir ceturtā daļa no tā rezerves kopiju krātuves kvotas ([Cenas](/lv/pricing)).

Repozitorijs, kura izejošā datplūsma krietni pārsniedz tā paša parasto līmeni, uz 24 stundām automātiski pārslēdzas uz `full` ([Kriminālistika: atklāšana](/lv/docs/forensics-detection)).

## Kvota un glabāšana

Kad kvota ir pilna, vispirms tiek dzēsti vecākie ieraksti. Jaunākās 7 dienas ir bloķētas un nekad netiek dzēstas. Ja bloķētie ieraksti vien pārsniedz kvotu, jaunas pakas tiek noraidītas, un līmenis pazeminās uz `basic`, ja prognozētais datu apjoms neietilptu. Īpašniekiem un administratoriem tiek paziņots, kad sasniegti 80 procenti no kvotas, kad līmenis pazeminās uz `basic` un kad pakas tiek noraidītas.

Deklarēta incidenta ierakstus patur, līdz pagājušas 30 dienas pēc incidenta slēgšanas ([Reaģēšana uz incidentiem](/lv/docs/incident-response)).

## Integritāte

Ierakstus nosūta pakās ik pēc 30 sekundēm. Katru paku paraksta ierīce un saista ķēdē ar iepriekšējo, tāpēc izņemta vai rediģēta paka ķēdi pārtrauc. Ierīce var pievienot ierakstus, bet nevar tos pārrakstīt vai dzēst. Ja savienojums pazūd, pakas gaida ierīcē. Dienas audita faili ķēdē tiek saistīti tāpat.

`rdc forensics verify` un poga **Pārbaudīt pierādījumus** izmeklēšanas lapā pārrēķina ķēdes un uzskaita visus pārrāvumus un labojumus.

## Ko Rediacc var nolasīt

Kontu serveris nolasa galamērķus, portus, procesu nosaukumus, DNS nosaukumus, baitu skaitu un sensitīvo failu ceļus, jo tas vajadzīgs laika līnijai un anomāliju atklāšanai. Ienākošo klientu adreses tiek glabātas saīsinātas un pēc 30 dienām pilnībā dzēstas, un ķēdi joprojām var pārbaudīt. Izejošos galamērķus glabā pilnībā, jo tie ir pierādījumi.

Klienti ierakstus skata izmeklēšanā, kurai vajadzīgs maksas plāns, īpašnieka vai administratora loma un nesena atkārtota autentifikācija. Katra apskate tiek ierakstīta audita žurnālā. Rediacc atbalsts kriminālistikas datus redz tikai ar laikā ierobežotu atļauju, ko piešķir klients. Apstrādes noteikumi ir [datu apstrādes līgumā](/lv/data-processing-agreement).

## Saistītās lapas

- [Kriminālistika: atklāšana](/lv/docs/forensics-detection)
- [Reaģēšana uz incidentiem](/lv/docs/incident-response)
- [Incidentu ziņojumi](/lv/docs/incident-reports)
