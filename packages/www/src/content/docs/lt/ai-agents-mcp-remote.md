---
title: Nuotolinis MCP serveris
description: "Prijunkite claude.ai nieko neįdiegdami kompiuteryje: nuotolinis MCP serveris, prisijungimas, ką leidžia leidimas, žetonų galiojimas, regionai ir ribos."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: lt
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Norėdami prijungti claude.ai ar panašią DI programėlę, portale sukurkite leidimą, nurodykite programėlei jo URL ir prisijunkite. Kompiuteryje nieko diegti nereikia. Nuotolinis MCP serveris leidžia agentui pasiekti vieną konfigūraciją, kai agento įrenginyje `rdc` neįdiegta. Kiekvienas agentas jungiasi prie leidimo (grant) URL `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Leidime nurodoma viena konfigūracija, galiojimo pabaiga ir apimtis: tik skaitymo požymis, leidžiamų įrankių sąrašas, įrenginių ir saugyklų pavadinimų šablonai. Įrankių iškvietimai vykdomi organizacijos vykdytojuje. Rediacc debesijoje veikiantis vykdytojas savo darbinėje atmintyje atveria leidime nurodytus įrenginius ir saugyklas su jų paslaptimis, taip pat konfigūracijos SSH raktą ir nustatymus. Jis gali juos laikyti atvertus ir tarp iškvietimų, iki leidimo pabaigos ([išsamiau](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Agento prijungimas

1. Paskyros portale sukurkite konfigūracijos leidimą ir nukopijuokite jo URL.
2. Įtraukite URL į MCP klientą.
3. Prisijunkite, kai klientas paprašys (OAuth), arba siųskite leidimo agento bearer žetoną.

Abi prisijungimo duomenų formos identifikuoja leidimą. Leidimo identifikatorius URL adrese tik parodo, apie kurį leidimą kalbama.

| Forma | Paskirtis | Siunčiama kaip |
|---|---|---|
| OAuth prieigos žetonas | Interaktyvūs klientai, pavyzdžiui, claude.ai | `Authorization: Bearer <token>` |
| Agento bearer žetonas `rmcp_<grantId>.<secret>` | Agentai be naudotojo sąsajos | `Authorization: Bearer` arba `x-api-key` |

Prisijungimo duomenys užklausos eilutėje atmetami su 400. Jei OAuth žetono nėra, jis nebegalioja arba išduotas kitam leidimui, grąžinama 401 su antrašte `WWW-Authenticate`, kurioje nurodytas leidimo apsaugoto ištekliaus dokumentas, todėl klientas atnaujina žetoną arba prisijungia iš naujo. Nežinomas leidimas, neteisinga paslaptis ir kito leidimo bearer žetonas gauna tą patį 401 be papildomos informacijos.

## OAuth

Serveris yra OAuth 2.1 autorizacijos serveris su PKCE (tik S256). Klientai registruojasi per Client ID Metadata Document arba dinamine kliento registracija. Aptikimas prasideda adresu `/.well-known/oauth-authorization-server`, o kiekvienam leidimui adresu `/.well-known/oauth-protected-resource/g/<grantId>`.

Klientas siunčia `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Autorizacija užbaigiama tik tam leidimui, kurį nurodo resource, o žetonas veikia tik to leidimo URL.

| Žetonas | Galiojimo trukmė |
|---|---|
| Prieigos žetonas | 1 valanda arba likęs leidimo galiojimo laikas, atsižvelgiant į tai, kas trumpiau |
| Atnaujinimo žetonas | 30 dienų arba likęs leidimo galiojimo laikas, atsižvelgiant į tai, kas trumpiau |

Žetonas niekada negalioja ilgiau už savo leidimą. Atnaujinimo žetonai keičiami naujais, o tą patį pateikus du kartus, leidimo OAuth seansas atšaukiamas.

## Apimtis

Leidimas aptarnauja tik tą vieną konfigūraciją, kuri jame nurodyta. Įrankio iškvietimas, kuriame nurodoma kita konfigūracija, atmetamas su `REDIACC_GRANT_SCOPE` dar nieko neįvykdžius. Naudotojas, turintis kelias konfigūracijas, autorizuoja po vieną leidimą kiekvienai. Įrankio, kurio nėra leidžiamų sąraše, arba rašymo įrankio tik skaitymui skirtame leidime įrankių sąraše nėra, o iškviestas jis atmetamas.

Agentui, kuriam leidžiama dirbti su originalais, vis tiek reikia sutikimo kiekvienam pakeitimui. Jis parodo leidimą suteikusiam asmeniui nuorodą ir kodą, o šis savo prieigos raktu patvirtina būtent tą komandą. Kopijų pakeitimams sutikimo nereikia.

Originalui ištrinti reikia daugiau. Suteikdamas leidimą, žmogus gali pažymėti langelį, kad agentas galėtų jo to prašyti. Tada kiekvieną kartą jis mato atskirą puslapį, patvirtina savo prieigos raktu ir įveda programos pavadinimą. Ištrinama programa iškart sustoja, o įrenginys saugo jos diską bent septynias dienas. Iki tol `rdc repo undelete` ją susigrąžina, o `rdc repo up` paleidžia; portale jos įrenginio puslapis ją rodo skiltyje „Ištrintos“. Po to ją susigrąžinti galima tik iš atsarginės kopijos, jei tokia yra. Leidimas be šios varnelės niekada neištrina originalo, o organizacija gali tai uždrausti visiems savo nariams. Jūsų pačių prižiūrimame serveryje šios varnelės nėra, ir joks prijungtas agentas neištrina originalo.

## Regionai

Leidimo identifikatorius prasideda jo regionu, pavyzdžiui, `eu_`. Į užklausą dėl leidimo kito regiono serveryje atsakoma 421 ir nurodomas teisingas URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Nebegaliojantys leidimai ir ribos

Leidimas, kuris nebegalioja, buvo panaikintas arba neteko rakto pakeitus konfigūracijos raktą, vis tiek atsako į `initialize` ir pateikia įrankių sąrašą. Tada kiekvienas įrankio iškvietimas grąžina `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` arba `REDIACC_KEY_ROTATED` su `reauthUrl`, kurį naudotojas atveria, kad suteiktų prieigą iš naujo.

Kiekvienam leidimui galioja riba: 60 iškvietimų per minutę ir 5 vienu metu vykdomi iškvietimai. Iškvietimas, viršijantis bet kurią ribą, grąžina `REDIACC_RATE_LIMITED` su `retryAfterSeconds`.

## Susiję puslapiai

- [MCP serverio sąranka](/lt/docs/ai-agents-mcp)
- [Įrankių žinynas](/lt/docs/ai-agents-mcp-tools)
- [DI agentų saugumas](/lt/docs/ai-agents-safety)
