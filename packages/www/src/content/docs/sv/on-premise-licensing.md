---
title: Licensiering i egen drift
description: Hur en server i egen drift licensieras med ett delegeringscertifikat, och hur du lägger in, förnyar och felsöker det.
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: sv
sourceHash: "1b2e28f4417b433d"
---

# Licensiering i egen drift

En server i egen drift utfärdar licenser lokalt under ett delegeringscertifikat som signeras av den överordnade tjänsten. Certifikatet bemyndigar serverns egen signeringsnyckel och håller den inom gränserna för abonnemangets plan. Den kryptografiska utformningen beskrivs i [Licenskedja och delegering](/sv/docs/license-chain). Den här sidan tar upp driften.

## Ett abonnemang, en installation

Ett abonnemang har högst ett aktivt delegeringscertifikat. Varje installation upprätthåller sina gränser mot sin egen lokala liggare, så ett andra certifikat skulle mångdubbla kvoten utan något sätt att stämma av den. Separata miljöer som staging, katastrofåterställning eller en annan region behöver ett abonnemang var. Det går inte att skapa ett andra aktivt certifikat: servern nekar, anger det befintliga certifikatet och ger valet att förnya (vilket bevarar kedjan) eller återkalla och skapa nytt (vilket nollställer den).

## Så kommer certifikatet fram

Installationen genererar signeringsnycklarna på maskinen, och det inloggade kontot utfärdar ett certifikat för just den nyckeln. Installationen kräver en inloggning som får utfärda delegeringscertifikat. En äldre inloggning eller en medlem utan den behörigheten uppmanas att köra `rdc auth login` igen som ägare eller administratör med 2FA. Certifikat kan också skapas i portalen under **Certifikat**. För maskiner utan väg till kontoservern, se [Egen drift: offline och CLI](/sv/docs/on-premise-offline).

## Byt eller förnya ett certifikat

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Kommandot lämnar över certifikatet till den körande servern, som verifierar det och svarar. En server med utgående HTTPS till kontoservern förnyar automatiskt när certifikatet närmar sig att gå ut, med en token enbart för förnyelse som skapades vid installationen. Om en förnyelse misslyckas behålls det aktuella certifikatet tills det går ut, och ett nytt försök görs senare.

## När ett certifikat nekas

Servern nekar ett certifikat vid uppstart om det är felaktigt utformat, har utfärdats för en annan nyckel eller inte är signerat av Rediacc. Servern lägger då certifikatet åt sidan, fortsätter att köras och signerar inga licenser: en begäran om en licens besvaras med 503 `DELEGATION_CERT_REFUSED`, och `rdc server status` visar `cert REFUSED (reason)`. Statusen visar också Free-planen, men i det läget kan servern bara skicka vidare begäranden om gratislicenser till Rediacc, vilket kräver en internetanslutning. Reparera det genom att köra `rdc server cert apply` med ett giltigt certifikat.

Ett utgånget certifikat förblir inläst, men servern signerar inga licenser med det. En begäran om en licens besvaras med 503 `DELEGATION_CERT_EXPIRED`. Maskinerna avvisar också de licenser som utfärdades tidigare under samma certifikat. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` och schemalagda säkerhetskopieringar stannar tills ett giltigt certifikat har lagts in och licenserna har förnyats. `repo up`, `repo exec`, `repo down` och autostart efter en omstart fungerar fortfarande, och tjänster som körs fortsätter.

| Orsak | Förklaring |
|---|---|
| `malformed` | Filen är inte ett giltigt certifikat |
| `bad-signature` | Inte signerat med den konfigurerade överordnade nyckeln |
| `wrong-key` | Utfärdat för en annan nyckel än den här serverns |
| `expired` | Giltigheten har redan gått ut |
| `not-newer` | Inte nyare än det certifikat som gäller |
| `other-subscription` | Tillhör ett annat abonnemang |
| `chain-ahead`, `chain-fork` | Stämmer inte med serverns lokala liggare över utfärdanden |
| `no-upstream-key` | Servern har ingen överordnad nyckel att verifiera med |

## Säkerhetsegenskaper

Delegeringsmodellen skyddar mot förfalskade licenser (servern signerar bara inom planens gränser), delning av certifikat mellan installationer (ett förnyat certifikat passar bara kedjan hos den server som begärde det), kringgående av kvoten med flera installationer (ett certifikat per abonnemang) och återgång av kedjan. Förnyelsetoken ger bara rätt att förnya.

Den skyddar inte mot en läckt privat nyckel från en server i egen drift, som kan signera licenser tills certifikatet går ut. Återkalla certifikatet, utfärda ett nytt för en ny nyckel och behandla licenser som signerats med den gamla nyckeln som misstänkta. Den överordnade huvudnyckeln är roten för förtroendet.

## Relaterat

- [Installation i egen drift](/sv/docs/on-premise)
- [Egen drift: offline och CLI](/sv/docs/on-premise-offline)
- [Licenskedja och delegering](/sv/docs/license-chain)
- [Abonnemang och licensiering](/sv/docs/subscription-licensing)
