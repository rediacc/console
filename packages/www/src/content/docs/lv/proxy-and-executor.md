---
title: Starpniekserveris un izpildītājs
description: Kā pārlūka un plānā klienta komandas tiek izpildītas caur komandu pakalpojumu, kas pierāda savu identitāti, pirms tam kaut kas tiek nosūtīts
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: lv
sourceHash: "fdd407b762b26c62"
---

# Starpniekserveris un izpildītājs

Pēc noklusējuma `rdc` darbojas operatora ierīcē ar tās konfigurāciju un SSH atslēgām un pieslēdzas serveriem tieši. Starpniekservera modelis to sadala divās daļās: plānā klientā un **komandu pakalpojumā** (izpildītājā), kas veic darbu. Gan [tīmekļa konsoles](/lv/docs/web-console) poga Izpildīt, gan CLI karodziņš `--proxy` ir plānie klienti un lieto vienu un to pašu protokolu.

## Komandas nolūks

Plānais klients nosūta komandas identifikatoru (tās ceļu CLI līgumā, piemēram, `repo up`) un parametrus. Komandu pakalpojums atrod komandu tajā pašā līgumā un izpilda to pa savu SSH savienojumu. Izvade tiek straumēta atpakaļ klientam.

Komandu pakalpojums ir CLI, kas palaists kā serveris ar `rdc serve`, vienā no diviem izvietojumiem:

- **`--mode daemon`** darbojas organizācijas kontrolētā resursdatorā un reģistrējas kā jebkurš CLI (skatiet [Reģistrēšana un sinhronizēšana](/lv/docs/config-storage-sync)). SSH nekad neiziet no organizācijas tīkla, un neviena Rediacc sistēma neredz nevienu noslēpumu. Tam vajag, lai `REDIACC_TOKEN` būtu iestatīta konta pilnvara ar tvērumiem `proxy:exec` un `audit:write`, ko izveidojis īpašnieks vai administrators, un tas klausās adresē `127.0.0.1`, ja vien `--host` nenorāda citādi. Adrese, kas nav lokālā cilpas (loopback) adrese, tiek noraidīta, ja vien nav norādīti `--tls-cert` un `--tls-key`; tad dēmons apkalpo HTTPS, tāpēc nesēja pilnvaras nekad neceļo tīklā atklātā veidā.
- **`--mode container`** darbojas konteinerā, ko Rediacc mitina katrā reģionā, katrai organizācijai atsevišķā. Tas neglabā nevienu konfigurācijas atslēgu. Kamēr tas strādā, tas savā darba atmiņā atver konfigurācijas daļas: [ko tas atver un uz cik ilgu laiku](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Mitinātās sesijas

Mitinātais komandu pakalpojums nekad nesaņem organizācijas atslēgu.

1. **Pierādīta identitāte.** Pakalpojums paraksta savu sesijas piedāvājumu, un pārlūks vai CLI pārbauda parakstu ar klientā iebūvētām atslēgām. Pārrakstīts piedāvājums pārbaudi neiztur, un tam nekas netiek sūtīts.
2. **Piesaistīta sesija.** Vienai sesijai, organizācijai un mērķim sūtīts materiāls citā neatveras.
3. **Konfigurācijas daļu atslēgas.** Katrai komandai klients nosūta komandu, tās apstiprinājumu un to konfigurācijas daļu atslēgas, kuras pakalpojums tai atver. Pakalpojums šīs daļas tur, līdz komanda ir beigusies. MI tērzēšanai, ieplānotajām izpildēm un attālajam MCP ir [savi noteikumi](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Aizzīmogota izvade.** Izvade atgriežas šifrēta, tāpēc kontu serveris un perifērijas serveris pārnes tikai šifrētu tekstu.
5. **Ierobežojumi.** Sesija beidzas pēc 30 minūtēm dīkstāves, ne vēlāk kā pēc 8 stundām un tad, kad konfigurācija pārlūkā bloķējas.

Sesija pieder vienai atļaujai un vienai organizācijas komandai. Lietotājs, kas ir divās organizācijas komandās, saņem divas sesijas ar divām konfigurācijām, un vienas komandas konfigurācija nekad netiek pasniegta otrai. Atļauja ir spēkā 30 minūtes no pēdējās lietošanas. Ja izpildītājs sesiju vairs nepazīst (`EXECUTOR_SESSION_UNKNOWN`, piemēram, pēc restartēšanas), CLI atver jaunu un atkārto komandu vienu reizi.

Bīstamai komandai ir pievienots apstiprinājums, kas ar dalībnieka apstiprināšanas atslēgu parakstīts tieši šai komandai, un pakalpojums izpilda katru apstiprinājumu vienreiz. Darbs bez uzraudzības, piemēram, ieplānotas rutīnas un aģentu atļaujas, saņem tam apstiprinātās ierīces un repozitorijus kopā ar SSH atslēgu, iestatījumiem un konfigurācijas stāvokļa daļu.

## Konfigurācijas izmaiņas

Komanda, kas konfigurācijai pievieno repozitoriju, piemēram, `repo create` vai `repo fork`, saglabā izmaiņu konfigurāciju krātuvē, pirms skar ierīci. `repo delete` vispirms strādā ierīcē un konfigurāciju maina pēc tam. Ja šo izmaiņu nevar saglabāt, ieraksts paliek, un otrreizēja `rdc repo delete` izpilde bez `--proxy` to nokārto. Mitinātajam pakalpojumam nav nevienas atslēgas, ar ko varētu saglabāt konfigurāciju. Tas atdod izmaiņu, un pārlūks vai `rdc` to pārbauda un saglabā tajās robežās, ko dalībnieka komanda drīkst mainīt. Vienlaicīga izmaiņa no citas ierīces tiek sapludināta un mēģināta vēlreiz. Izmaiņa, kas veikta caur attālo MCP, gaida aizzīmogota, līdz cilvēks to apstiprina pārlūkā. Ja jaunu repozitoriju nevar saglabāt, komanda apstājas pirms jebkāda darba ierīcē un ziņo `CONFIG_WRITE_UNAVAILABLE` vai `CONFIG_WRITE_FAILED`, tāpēc neviens sējums vai atzarojums nepastāv bez konfigurācijas ieraksta. Noildze vai zudusi straume nekad nenoņem repozitorija ierakstu, kura darbs vēl var darboties. Mainoša komanda neizdodas ar `AUDIT_UNAVAILABLE` arī tad, ja tās audita notikumu nevar piegādāt.

## Ko var palaist caur starpniekserveri

Katrai komandai līgumā ir karodziņš `proxyCapable`, un komandu pakalpojums to ievēro neatkarīgi no tā, ko sūta klients.

| Komandas veids | Var caur starpniekserveri |
|---|:---:|
| Ierīces plakne, neinteraktīva (izvietošana, rezerves kopija, statuss, žurnāli) | Jā |
| Konfigurācijas plakne, līgumā atzīmētas attālinātai lietošanai (piemēram, `config show`, `config set`, `machine add`) | Jā |
| Konfigurācijas plakne, neatzīmētas (piemēram, `config edit`; tīmekļa konsole tās nosūta savam konfigurācijas redaktoram) | Nē |
| Interaktīva (termināļi, VS Code sesijas) | Nē, nav TTY |
| Pārraides klienta pusē, piemēram, `rdc repo sync` | Nē, izpildītājam nav piekļuves klienta failiem |

Tīmekļa konsole lasa to pašu karodziņu, lai izlemtu, vai komandai rādīt pogu Izpildīt.

## Apstiprināšana ar piekļuves atslēgu, izmantojot `--proxy`

Ja komandai vajag piekļuves atslēgu, piemēram, oriģinālās lietotnes maiņai, `rdc --proxy` parāda apstiprināšanas lapas saiti, QR kodu un salīdzināšanas kodu un gaida. Lapā redzams tas pats salīdzināšanas kods; pirms apstiprināšanas abus salīdzina. Apstiprinājums attiecas tieši uz šo komandu, kas pēc tam izpildās vienu reizi. Komanda, kas uzdod jautājumu, beidzas, neko nemainot. Atbilde „jā“ sāk jaunu izpildi ar savu apstiprinājumu. Dažas komandas šādi apstiprināt nevar, un tās tiek noraidītas, tostarp tās, kurās nav nosaukts serveris, piemēram, klastera vai datu krātuves komandas, kā arī `rdc repo migrate`. MI aģentam vai skriptam bez termināļa apstiprinājumu neprasa.

## Zināmās ierīces un piekļuve

Komandu pakalpojums noraida ierīci bez reģistrētas resursdatora identitātes (`SSH_HOST_KEY_UNPINNED`). Reģistrējiet to vienreiz ar `rdc machine scan-keys <machine>` vai apstipriniet nospiedumu tīmekļa konsolē. Ierīču caurlaides, avota adrešu ierobežojumi un to kļūdas ir aprakstītas lapā [Izpildītāja piekļuve un ierīču caurlaides](/lv/docs/proxy-and-executor-access).

## Darbi

Katra ierīces plaknes komanda ierīcē darbojas kā darbs, tāpēc pārtrūcis savienojums nekad neaptur darbu. Īsi darbi atgriež rezultātu tajā pašā pieprasījumā, bet ilgāki atgriež darba id, pēc kura vaicāt statusu vai gaidīt beigas. Skatiet [Darbi, biļetes un statusa vaicāšana](/lv/docs/proxy-and-executor-jobs).

## Saistītās lapas

- [Tīmekļa konsole](/lv/docs/web-console)
- [Konfigurāciju krātuve](/lv/docs/config-storage)
- [Drošības modelis](/lv/docs/security-model)
