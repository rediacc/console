---
title: "Drošības modelis: aģenti un politika"
description: "Ko var sasniegt aģenta atļauja un attāls MCP URL, cik ilgi tie darbojas un kā tos ierobežo organizācijas un komandas politika."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: lv
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Drošības modelis: aģenti un politika

MI aģents savienojas ar Rediacc caur attālu MCP URL. Šajā lapā aprakstīts, ko šis URL var sasniegt un kura politika to ierobežo. Plašākais modelis ir lapā [Drošības modelis](/lv/docs/security-model).

## Aģenti un attālais MCP

![Attālā MCP plūsma](/img/security-remote-mcp-flow.svg)

Aģenta atļauja ir atslēgu turētājs aiz attālā MCP URL. Tā atver vienu konfigurāciju vai tikai tās ierīces un repozitorijus, kas norādīti atļaujā. Atļauja, kurā norādītas ierīces un nav norādīts neviens repozitorijs, sasniedz repozitorijus, kas atrodas šajās ierīcēs. Tajā nekad nav organizācijas atslēgas. Aģents lasa augstākais to, ko lasa tā cilvēks. Mitinātais komandu pakalpojums var turēt atvērtās daļas savā darba atmiņā starp izsaukumiem, līdz beidzas atļauja ([sīkāk](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Darbības laiks.** URL pēc noklusējuma darbojas 7 dienas un ne ilgāk par 30 dienām, tad beidzas tā termiņš vai to atsauc. Klientam ar beigušos atļauju jāautorizējas no jauna.
- **Tvērums.** Atļauja sasniedz vienu konfigurāciju vienā reģionā (eu, us vai asia). URL, ko iesniedz citā reģionā, tiek atteikts, nosaucot pareizo reģionu, un nekad netiek pārsūtīts. Lokālajām instalācijām ir viens reģions.
- **Apstiprinājums.** Aģents rīkojas tikai tur, kur to atļauj gan cilvēka piekrišana, gan politikas augšējā robeža. Daži soļi gaida cilvēka apstiprinājumu, bet citi soļi var notikt bez jautājuma.
- **Ierobežojumi.** Aģents nevar rediģēt politiku, lasīt noslēpumu vērtības vai paplašināt savu atļauju.
- **Ietekmes apmērs.** URL viens pats neatver neko. Noplūduši piekļuves dati darbojas šī lietotāja vārdā savā vienā konfigurācijā, līdz atļauja beidzas vai tiek atsaukta. Atsauciet to konta portālā.

Rīku izvade nonāk pie lietotāja pievienotā modeļa sniedzēja, kuru Rediacc neizvēlas. Skatiet [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety).

### Lokālā instalācija

Lokālajās instalācijās šajā ceļā nav nevienas mitinātas sastāvdaļas. Mitinātā pakalpojuma robežu aizstāj piekļuve resursdatoram, un rīku izsaukumi darbojas klienta paša komandu pakalpojumā.

## Politika

![Politikas augšējā robeža](/img/security-policy-ceiling.svg)

Aģents rīkojas tikai tur, kur to atļauj gan cilvēka piekrišana, gan organizācijas politika kopā ar komandas politiku.

Politika ir atsevišķs aizzīmogots ieraksts. Serveris to nevar izlasīt, un atkārtoti iesniegts vai apmainīts ieraksts neiztur integritātes pārbaudi.

- **Kas to raksta.** Organizācijas politiku raksta tikai organizācijas īpašnieks vai administrators. Komandas politiku raksta šīs komandas administrators, īpašnieks vai administrators.
- **Kā.** Ierakstīšanai vajadzīga 2FA, paaugstināta sesija un apstiprinājums.
- **Kas to lasa.** Katrs dalībnieks un katrs komandu pakalpojums, kas apkalpo dalībniekus.
- **Bloķējumi.** Iestatījums, ko organizācija bloķē, komandas politikā tiek ignorēts.
- **Bez politikas.** Konfigurācija bez politikas ieraksta izmanto noklusējumu pēc lomas: īpašnieki un administratori drīkst rīkoties, dalībnieki nedrīkst. Caur komandu pakalpojumu pat īpašnieks vai administrators maina oriģinālo lietotni tikai ar piekļuves atslēgu šim vienam solim. To prasa tīmekļa konsolē, arī asistenta kartītē, un `rdc --proxy` parāda saiti uz apstiprināšanas lapu. Pieslēgts MI nemaina nevienu oriģinālu.

## Saistītās lapas

- [Drošības modelis](/lv/docs/security-model)
- [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety)
- [Drošības modelis: konsole, ierīces un pārlūks](/lv/docs/security-model-console)
