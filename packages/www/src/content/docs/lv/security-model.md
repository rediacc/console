---
title: "Drošības modelis"
description: "Kas ko var redzēt konfigurāciju krātuvē, kāds ir atslēgu tvērums, kā apstiprina bīstamas komandas un ko iespējams atkopt."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: lv
sourceHash: "202e6d7d5c694fd0"
---

# Drošības modelis

Šajā lapā aprakstīts, ko aizsargā konfigurāciju krātuve, kura atslēga ko atver, kā apstiprina bīstamas komandas un ko iespējams atkopt. Par iestatīšanu skatiet [Konfigurāciju krātuve](/lv/docs/config-storage); par sesijām un pilnvarām skatiet [Konta drošība un API](/lv/docs/account-security).

## Pamatnoteikums

Viena organizācijas atslēga šifrē visu komandu konfigurācijas vai, ja ir ieslēgta [komandu izolācija](/lv/docs/config-storage#team-isolation), katrai komandai ir sava atslēga. Serveris glabā tikai šifrētu tekstu. Tam nekad nav nevienas no šīm atslēgām, dalībnieka atbloķēšanas noslēpuma vai dalībnieka privātās atslēgas, tāpēc tas nevar atšifrēt konfigurāciju. Mitinātais komandu pakalpojums, kamēr tas strādā, savā darba atmiņā atver konfigurācijas daļas. MI tērzēšanai tā ir visa konfigurācija, bet no MI pakalpojumu sniedzēju atslēgām tikai izmantotā. [Ko tas atver un uz cik ilgu laiku](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Kas ko var redzēt

![Atslēgu hierarhija](/img/security-key-hierarchy.svg)

![Kas var redzēt konfigurācijas saturu](/img/security-who-can-see.svg)

| Uzbrucēja rīcībā | Redz konfigurācijas saturu | Kāpēc |
|---|---|---|
| Tikai datubāzes kopija | Nē | Konfigurāciju dati datubāzē netiek glabāti |
| Datubāze un objektu krātuve | Nē | Ar servera paša slāņiem bez dalībnieka atbloķēšanas atslēgas nepietiek |
| Pilnībā kompromitēts serveris | Ne no glabātajiem datiem | Serverī nav ne organizācijas atslēgas, ne atbloķēšanas noslēpuma, ne privātās atslēgas. Serveris, kas pasniedz izmainītu tīmekļa lietotni, var izmantot atslēgu, kamēr konfigurācija ir atbloķēta ([Ko nevar novērst neviens risinājums](/lv/docs/security-model-console#what-no-design-can-stop)) |
| Noņemta dalībnieka ierīce | To, kas jau bija saņemts | Nākamā atslēgas maiņa viņam neko nedod |
| Noplūduši aģenta piekļuves dati | Augstākais vienu konfigurāciju kā šis lietotājs | Skatiet [Drošības modelis: aģenti un politika](/lv/docs/security-model-agents) |

Serveris joprojām redz metadatus (konfigurāciju id, komandas, versijas, laikspiedolus, izmērus) un var atteikt vai aizkavēt pieprasījumus un dzēst konfigurācijas. Katrs glabātais datu objekts ir piesaistīts savai krātuvei, konfigurācijai, komandai un versijai, tāpēc serveris nevar nemanāmi to samainīt vai rediģēt, un CLI noraida versiju, kas vecāka par jau redzētu.

## Atslēgu tvērums

![Atslēgu tvērums](/img/security-key-scope.svg)

- Pēc noklusējuma katrai organizācijai ir viena konfigurāciju krātuve un viena organizācijas atslēga. Tad komandas ir servera puses piekļuves kontrole, nevis atsevišķas atslēgas. Ar [komandu izolāciju](/lv/docs/config-storage#team-isolation) katrai komandai ir sava krātuve un atslēga.
- Katram dalībniekam ir personīgā atslēga, kas dod piekļuvi organizācijas atslēgai, un šo personīgo atslēgu atver jebkurš no dalībnieka atbloķēšanas veidiem: atbloķēšanas atslēga vai atkopšanas kods.
- Katrai konfigurācijai ir sava satura atslēga, tāpēc atļauja vienai konfigurācijai neatver citu.
- Ierīces noslēpums reģistrē vienu ierīci bez grafiskās vides un darbojas kā dalībnieks, kas to izveidoja.

## Apstiprinājumi un piekļuves atslēgas

Katrai bīstamai komandai vajag vienu pieskārienu apstiprināšanas atslēgai, un organizācija var atļaut izņēmumus uz noteiktu laiku. Lomas un režīmi aprakstīti lapā [Drošības modelis: apstiprinājumi, atslēgas maiņa un atkopšana](/lv/docs/security-model-approvals). Katrs dalībnieks patur atkopšanas kodu un otru atbloķēšanas atslēgu.

## Politika

Organizācijas politika, ko sašaurina komandas politika, nosaka griestus tam, ko drīkst darīt aģents. To glabā šifrētu, tāpēc serveris to nevar izlasīt. To raksta tikai īpašnieki un administratori (un komandu administratori savai komandai) ar 2FA, paaugstinātu sesiju un apstiprinājumu. Sīkāk skatiet [Drošības modelis: aģenti un politika](/lv/docs/security-model-agents#policy).

## Aģenti un attālais MCP

Attālais MCP URL norāda atļauju un nesatur nevienu atslēgu. Piekļuves dati tiek sūtīti galvenē, un piekļuves dati URL adresē tiek noraidīti. Atļauja pēc noklusējuma beidzas pēc 7 dienām. Noplūduši piekļuves dati rīkojas kā šis lietotājs ar šo vienu konfigurāciju, līdz atļauja beidzas vai tiek atsaukta. Sīkāk skatiet [Drošības modelis: aģenti un politika](/lv/docs/security-model-agents#agents-and-remote-mcp).

## Atslēgas maiņa

Organizācijas atslēgas maiņa nomaina atslēgu katrai konfigurācijai, un noņemtie dalībnieki nesaņem neko ([sīkāk](/lv/docs/security-model-approvals#key-change)).

## Ko iespējams atkopt

Pazaudētu ierīci vai pazaudētas atbloķēšanas atslēgas var atkopt ar otru atbloķēšanas atslēgu vai atkopšanas komplektu. Dalībnieku, kas pazaudējis visu, īpašnieks vai administrators pievieno no jauna. Ja pēdējais atslēgas turētājs pazaudē visu, atkopt neko nevar. Skatiet [atkopšana](/lv/docs/security-model-approvals#what-is-recoverable).

## Saistītās lapas

- [Drošības modelis: aģenti un politika](/lv/docs/security-model-agents)
- [Drošības modelis: apstiprinājumi, atslēgas maiņa un atkopšana](/lv/docs/security-model-approvals)
- [Drošības modelis: konsole, ierīces un pārlūks](/lv/docs/security-model-console)
- [Konfigurāciju krātuve](/lv/docs/config-storage)
- [Konta drošība un API](/lv/docs/account-security)
