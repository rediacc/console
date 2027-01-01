---
title: Titkok, kitakarás és forkok AI-ügynökök esetén
description: Hogyan akadályozza meg a --current előfeltétel, a kitakart helyőrzők és az adattáranként kezelt titkok, hogy egy AI-ügynök hitelesítő adatokat olvasson vagy cseréljen le, és mit örököl mégis egy fork.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: hu
sourceHash: "3b6944cdcea76b02"
---

Az érzékeny módosítások a `passwd(1)` szabályát követik: egy titok megváltoztatásához bizonyítani kell, hogy ismeri a jelenlegi értéket. Az emberek és az ügynökök ugyanazon a kapun mennek át, és billentyűzetes kerülőút nincs. A titkok olvasáskor is ki vannak takarva, így egy ügynök nyomon követhet egy értéket anélkül, hogy látná.

## A `--current` előfeltétel

1. A hívó a jelenlegi értéket nyílt szövegként a `--current -` kapcsolóval, a standard bemeneten adja át.
2. A CLI kiszámítja a hash-ét, és összeveti a tárolt érték kivonatával.
3. Ha egyeznek, a módosítás megtörténik. Ha nem egyeznek, a rendszer elutasítja és auditnaplóba írja.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

A `-` a standard bemenetről olvassa be az értéket, így az nem kerül be a shell előzményeibe és a folyamatlistába. Egy hívás egy értéket olvas be, ezért először a régit kell eltávolítani, majd a `--current null` jelzi, hogy nincs érték. Adattáranként kezelt titok esetén a két parancs: `rdc repo secret unset <repo> --key <KEY> --current -` és `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Az az ügynök, amely soha nem ismerte a régi értéket, nem tud átmenni a kapun. A kapu megakadályozza a csendes titokcserét, megakadályozza a nyílt szöveg kipróbálgatását (a kivonatot tartalmazó válaszban nincs nyílt szöveg), és kiszűri, ha valaki éles környezet shelljéből állít be tesztértéket.

Ha a régi érték nélkül szeretne cserélni, egy ember interaktív terminálban futtatja az `rdc config field rotate --pointer <pointer> --new -` parancsot, vagy az `rdc repo secret set` parancsnak megadja a `--rotate-secret` kapcsolót. Az ügynököknek és a terminál nélküli szkripteknek továbbra is szükségük van a `--current` kapcsolóra.

Az érzékenyként kezelendő mezők listáját az `rdc config field list --sensitive --output json` parancs adja meg. Minden mutatósablont és annak típusát (`secret`, `credential`, `pii` vagy `identifier`) visszaadja.

### Javaslat a következő lépésre

A sikertelen előfeltétel a JSON-borítékban egy `errors[].next` objektumot ad vissza. Az ügynök a `next.options[].run` értékét szó szerint továbbítja az embernek, és nem talál ki saját parancsot. A csereopciót az embernek kell futtatnia, az ügynöktől a rendszer megtagadja. A mezők felépítése a [JSON-kimenet](/hu/docs/ai-agents-json-output#structured-next-action-hints) oldalon található.

## Kitakarás

Az olyan olvasások, mint a `config show`, a `config field get` és a `config edit --dump --redacted`, a titkos mezők helyett helyőrzőket adnak vissza:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

A 8 karakteres utótag egy rövid kivonat. Két értéket megkülönböztet, és nem fordítható vissza. A `--reveal` csak embernek működik, interaktív terminálban. Az ügynököktől a rendszer megtagadja, és minden engedélyezés és elutasítás bekerül az auditnaplóba.

A [webportál csevegése](/hu/docs/ai-console) is kitakarja a titkokat az eszközök kimenetében, mielőtt a modell elolvasná. A kitakaró ismeri a beszélgetés során megnyitott titkok pontos értékét (a `secret` vagy `credential` típusú konfigurációs mezőkét és a regisztrált adattártitkokét), a szokásos írásmódjaikra is kibontva, és kitakarja azokat az értékeket is, amelyek ismert titokmintákra illeszkednek, például kulcs-érték párokat, parancssori kapcsolókat és URL-ekben lévő hitelesítő adatokat. A modell minden érték helyén egy helyőrzőt olvas.

Egy második ellenőrzés a teljes kimenő promptot átvizsgálja az ismert értékek után. Ha egy érték átcsúszott az első maszkon, itt cserélődik le, és az esemény `secret_redacted_late` néven számolódik.

A csevegést olvasó személy továbbra is a valódi kimenetet látja. Minden kitakart érték egy kis címkeként jelenik meg, amelyen ez olvasható: „AI elől elrejtve: ”, utána a titok neve. A címkére kattintva az érték ott megjelenik. Az érték a kimenetnek abból a példányából származik, amelyet az oldal már tartalmaz, lekérés nem történik.

A csevegés maga is jelzi a korlátot: az ismert titkok rejtve vannak az AI elől, de ez nem ígéret arra, hogy minden titok rejtve van. Az a titok, amelyhez a kitakarónak nincs sem értéke, sem mintája, nyílt szövegként jut el a modellhez, ezért a hitelesítő adatokat lehetőleg tartsa távol a fájloktól és a parancsok kimenetétől ([adattáranként kezelt titkok](/hu/docs/repositories-secrets)). A hat karakternél rövidebb titkok nem mindig vannak kitakarva.

## Amit a Rediacc nem különít el

A fork a szülő adattár pontos másolataként indul. A kód, az adatok és a `.env` fájlok a forkban azonosak. Ezért az adattárban lévő, hosszú élettartamú, külső szolgáltatáshoz tartozó hitelesítő adatot (fizetési kulcsot, felhőhozzáférési kulcsot) a forkban dolgozó ügynök elolvashatja, és a külső szolgáltatás nem tudja megkülönböztetni a forkot az éles környezettől.

| Határ | Felelős |
|---|---|
| Adattár adatai, hozzáférési kör, ügynökök korlátai, auditnapló, titkok beillesztése telepítéskor | Rediacc |
| A titkokat használó alkalmazáskód és a lemezképbe égetett hitelesítő adatok | Az adattár fejlesztője |

A beépített védelem az [adattáranként kezelt titkok](/hu/docs/repositories-secrets) rendszere. Ezek az adattár lemezétől elkülönítve tárolódnak, és nem másolódnak a forkba, ezért a fork üres titoktérképpel indul. Ugyanaz a `--current` kapu védi őket. Egy adattár compose-fájlja nem hivatkozhat egy másik adattár titkaira.

Két gyakorlattal zárhatók be a fennmaradó rések:

1. Az éles hitelesítő adatokat tartsa távol az adattár saját fájljaitól. A lemezképbe felvett `.env` fájl vagy az `up()` során egy kötetre írt hitelesítő adat minden forkba átmásolódik. A meglévőket helyezze át az adattáranként kezelt titkok közé.
2. Ahol az alkalmazás engedi, korlátozza a fork kimenő hálózati forgalmát. Az új fork a `registry` irányelvet kapja: maga a fork semmit sem ér el kifelé, és csak a Docker-démonja tölt le lemezképeket. Maga a fork továbbra is fel tud oldani neveket a gépe névszerverein keresztül, a `none` pedig ezt is megszünteti. Az `rdc repo policy set <fork> --egress` paranccsal szűkítheti `none` értékre, vagy bővítheti egy gazdagéplistára ([Fork kimenő forgalma](/hu/docs/repositories-limits#fork-egress)).

## Kapcsolódó oldalak

- [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety)
- [Auditnapló](/hu/docs/ai-agents-safety-audit)
- [Titkosított konfigurációtár](/hu/docs/config-storage)
