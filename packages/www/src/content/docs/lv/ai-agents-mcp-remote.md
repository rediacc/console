---
title: "Attālais MCP serveris"
description: "Savienojiet claude.ai, datorā neko neinstalējot: attālais MCP serveris, pierakstīšanās, ko ļauj atļauja, pilnvaru derīguma ilgums, reģioni un ierobežojumi."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: lv
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Lai savienotu claude.ai vai līdzīgu MI lietotni, portālā izveidojiet atļauju, norādiet lietotnei tās URL un pierakstieties. Datorā nekas nav jāinstalē. Attālais MCP serveris ļauj aģentam piekļūt vienai konfigurācijai, neinstalējot `rdc` aģenta ierīcē. Katrs aģents savienojas ar atļaujas URL `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Atļaujā norādīta viena konfigurācija, derīguma termiņš un tvērums: tikai lasīšanas karodziņš, atļauto rīku saraksts un ierīču un repozitoriju nosaukumu šabloni. Rīku izsaukumi izpildās organizācijas izpildītājā. Rediacc mitinātais izpildītājs savā darba atmiņā atver atļaujas ierīces un repozitorijus ar to noslēpumiem, kā arī konfigurācijas SSH atslēgu un iestatījumus. Tas var tos turēt atvērtus starp izsaukumiem, līdz beidzas atļauja ([sīkāk](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Aģenta savienošana

1. Konta portālā izveidojiet atļauju konfigurācijai un nokopējiet tās URL.
2. Pievienojiet URL MCP klientam.
3. Pierakstieties, kad klients to prasa (OAuth), vai nosūtiet atļaujas aģenta pilnvaru (bearer).

Abas piekļuves datu formas identificē atļauju. Atļaujas id, kas ir URL, to tikai nosauc.

| Forma | Lietojums | Tiek sūtīts kā |
|---|---|---|
| OAuth piekļuves pilnvara | Interaktīvi klienti, piemēram, claude.ai | `Authorization: Bearer <token>` |
| Aģenta pilnvara (bearer) `rmcp_<grantId>.<secret>` | Aģenti bez saskarnes | `Authorization: Bearer` vai `x-api-key` |

Piekļuves datus vaicājuma virknē noraida ar 400. Ja OAuth pilnvaras nav, tās termiņš ir beidzies vai tā izsniegta citai atļaujai, atbilde ir 401 ar galveni `WWW-Authenticate`, kas norāda uz atļaujas aizsargātā resursa dokumentu, tāpēc klients atsvaidzina pilnvaru vai pierakstās no jauna. Nezināma atļauja, nepareizs noslēpums un citas atļaujas pilnvara visos gadījumos saņem vienu un to pašu 401 bez paskaidrojuma.

## OAuth

Serveris ir OAuth 2.1 autorizācijas serveris ar PKCE (tikai S256). Klienti reģistrējas ar Client ID Metadata Document vai dinamisku klienta reģistrāciju. Atklāšana sākas adresē `/.well-known/oauth-authorization-server` un katrai atļaujai adresē `/.well-known/oauth-protected-resource/g/<grantId>`.

Klients nosūta `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Autorizācija izdodas tikai tai atļaujai, ko nosauc resurss, un pilnvara darbojas tikai šīs atļaujas URL.

| Pilnvara | Derīguma ilgums |
|---|---|
| Piekļuves pilnvara | Īsākais no 1 stundas un atļaujai atlikušā laika |
| Atsvaidzināšanas pilnvara | Īsākais no 30 dienām un atļaujai atlikušā laika |

Pilnvara nekad nav derīga ilgāk par savu atļauju. Atsvaidzināšanas pilnvaras tiek nomainītas, un, ja vienu iesniedz divreiz, atļaujas OAuth sesija tiek atsaukta.

## Tvērums

Atļauja apkalpo vienu tajā nosaukto konfigurāciju. Rīka izsaukumu, kas nosauc citu konfigurāciju, noraida ar `REDIACC_GRANT_SCOPE`, pirms kaut kas izpildās. Lietotājs ar vairākām konfigurācijām autorizē vienu atļauju katrai konfigurācijai. Rīks, kas nav atļauto sarakstā, vai rakstīšanas rīks atļaujā, kas ir tikai lasīšanai, nav redzams rīku sarakstā, un izsaukums tiek noraidīts.

Aģentam, kas drīkst strādāt ar oriģināliem, tik un tā vajag piekrišanu katrai izmaiņai. Tas parāda saiti un kodu personai, kura piešķīra atļauju, un šī persona ar savu piekļuves atslēgu apstiprina tieši to komandu. Izmaiņām kopijās piekrišana nav vajadzīga.

Oriģināla dzēšanai vajag vairāk. Piešķirot atļauju, cilvēks var ielikt atzīmi, ka aģents drīkst viņam to lūgt. Tad katru reizi viņš redz atsevišķu lapu, apstiprina ar savu piekļuves atslēgu un ieraksta lietotnes nosaukumu. Kad lietotne tiek dzēsta, tā uzreiz apstājas, un ierīce glabā tās disku vismaz septiņas dienas. Līdz tam `rdc repo undelete` to atgūst un `rdc repo up` to palaiž; portālā tās ierīces lapā tā ir norādīta sadaļā „Dzēstās”. Pēc tam to var atgūt tikai no rezerves kopijas, ja tāda ir. Atļauja bez šīs atzīmes nekad nedzēš oriģinālu, un organizācija to var aizliegt visiem saviem dalībniekiem. Pašu uzturētā serverī šīs atzīmes nav, un neviens pievienots aģents nedzēš oriģinālu.

## Reģioni

Atļaujas id sākas ar tās reģionu, piemēram, `eu_`. Ja atļauju pieprasa cita reģiona serverī, atbilde ir 421 un pareizais URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Beigušās atļaujas un ierobežojumi

Atļauja, kurai beidzies derīgums, kura atsaukta vai kura zaudējusi atslēgu konfigurācijas atslēgas nomaiņas dēļ, joprojām atbild uz `initialize` un rīku saraksta pieprasījumu. Pēc tam katrs rīka izsaukums atgriež `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` vai `REDIACC_KEY_ROTATED` kopā ar `reauthUrl`, ko lietotājs atver, lai autorizētu no jauna.

Katra atļauja pieļauj 60 izsaukumus minūtē un 5 vienlaicīgus izsaukumus. Izsaukums, kas pārsniedz kādu no šiem ierobežojumiem, atgriež `REDIACC_RATE_LIMITED` ar `retryAfterSeconds`.

## Saistītās lapas

- [MCP servera iestatīšana](/lv/docs/ai-agents-mcp)
- [Rīku uzziņa](/lv/docs/ai-agents-mcp-tools)
- [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety)
