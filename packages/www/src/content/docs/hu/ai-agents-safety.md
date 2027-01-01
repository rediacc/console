---
title: AI-ügynökök biztonsága és védőkorlátai
description: >-
  Hogyan akadályozza meg a Rediacc, hogy az AI kódoló asszisztensek titkokat
  szivárogtassanak ki, hitelesítő adatokat írjanak felül vagy több jogosultságot
  szerezzenek: egy döntés minden felületre, hozzájárulás és az irányelv felső
  határa, valamint hashláncolt auditnapló.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: hu
sourceHash: "deb45322557afc46"
---

Ha a Claude Code, a Cursor, a Gemini CLI, a Copilot CLI vagy hasonló asszisztens vezérli az `rdc` parancsot, a CLI ezt észleli, és szigorúbb szabályokat alkalmaz, mint a billentyűzetnél ülő embernél. A védőkorlátok akkor is érvényesek, ha az ügynök megpróbálja kimagyarázni magát alóluk.

## Mit tehetnek és mit nem tehetnek az ügynökök

- **Megengedett:** a konfiguráció olvasása kitakart titkokkal (`config show`, `config field get`), valamint a `config field set`, ha csak nyilvános mezők változnak, vagy ha a parancs a helyes `--current` értéket is megadja.
- **Elutasítva, emberi alternatívával:** bármilyen `--reveal` (használja a `--digest` kapcsolót), és a `term connect <machine>` adattár nélkül (forkoljon egy adattárat, és a forkhoz kapcsolódjon).
- **Elutasítva, felülbírálás nélkül:** a `config edit` bármilyen formában, a `config field rotate`, egy konfiguráció biztonsági mentésének visszaállítása és a `vault disable`. Ugyanígy az irányelv, a fiókkiszolgáló, a konfigurációtárhoz való kapcsolat, egy AI-szolgáltató címe, egy felhőszolgáltató-modul forrása vagy az rdc által a gépekre telepített program útvonalának módosítása is. Ezeket ember végzi el terminálban.
- **Hozzájárulás nélkül elutasítva:** grand (éles) adattár módosítása, annak módosítása, hogy ki jelentkezhet be egy gépre (`config access`, `machine access`), valamint a fürt vagy datastore életciklus-műveletei.

Minden elutasítás bekerül az [auditnaplóba](/hu/docs/ai-agents-safety-audit). A teljes konfigurációs dokumentum szerkesztésére nincs ügynöki út, mert a konfiguráció minden adattár lemezkulcsát tartalmazza.

## Hogyan ismeri fel a rendszer az ügynököket

A CLI ügynöknek tekinti a folyamatot, ha a `REDIACC_AGENT`, a `CLAUDECODE`, a `GEMINI_CLI` vagy a `COPILOT_CLI` értéke `1`, vagy a `CURSOR_TRACE_ID` be van állítva a saját környezetében, illetve Linuxon bármely szülőfolyamat környezetében. Így a saját változóit törlő ügynököt is felismeri. Az észlelés nem kapcsolható ki, a távoli MCP-hívások pedig mindig ügynöki hívásnak számítanak.

## Egy döntés: hozzájárulás és az irányelv felső határa

A CLI, mindkét MCP-kiszolgáló, az `rdc --proxy` és a webkonzol ugyanazt a döntést használja, ezért ugyanazt utasítják el és engedik meg. Az ügynök csak ott cselekedhet, ahol mindkét feltétel teljesül.

1. **Az irányelv felső határa.** A szervezeti irányelv, a csapat irányelvével szűkítve, dönti el, hogy a hívó mely parancsokat, gépeket és adattárakat használhatja, és engedélyezett-e egyáltalán a grand adattárak módosítása és a fürtműveletek. Irányelvbejegyzés nélkül a tulajdonosok és az adminisztrátorok cselekedhetnek, a tagok nem. A parancsszolgáltatáson keresztül egy eredeti alkalmazás módosításához ekkor egy ember passkey-je is kell az adott egyetlen lépéshez. Ilyen módosítást egyetlen csatlakoztatott MI sem végez, és ember nélkül futó feladat sem. Egy tárolt konfiguráció szervezeti irányelvét csak tulajdonos és adminisztrátor írhatja, a csapatadminisztrátor az adott csapat irányelvét is írhatja, a helyi konfigurációs fájlnak pedig saját irányelve is lehet, amelyet az `rdc` csak embernek enged módosítani ([Biztonsági modell](/hu/docs/security-model#policy)).
2. **Az emberi hozzájárulás.** A felső határon belül egy ember nevezi meg azt a grand adattárat vagy fürtöt, amelyet az ügynök módosíthat.
   - **Helyi ügynökök:** exportálja a terminálban a `REDIACC_ALLOW_GRAND_REPO` (adattárnevek vagy `*`) vagy a `REDIACC_ALLOW_CLUSTER_OPS` (fürtnevek vagy `*`) változót, majd indítsa el az ügynököt. Az ügynök által munkamenet közben beállított változó nem számít.
   - **Távoli ügynökök:** a hozzájárulások az engedély részei ([Távoli MCP-kiszolgáló](/hu/docs/ai-agents-mcp-remote)).

A hozzájárulás soha nem tágítja a felső határt. A forkokhoz nem kell hozzájárulás, a CLI által nem azonosítható adattár pedig grandnak számít.

Az ellenőrzés Windowson gyengébb, mint Linuxon és macOS-en. Ha a CLI nem tudja ellenőrizni a hozzájárulást, elutasítja, és jelzi, hogy az ellenőrzés nem volt elérhető; ezt az `rdc` újratelepítése megoldja.

A grand adattár romboló módosítása, például a `repo delete`, előbb mindig rákérdez: az MCP-kliens megerősítő kérdést jelenít meg, a CLI-ben pedig az ember a `--confirm-grand <repo>` kapcsolóval futtatja újra a parancsot.

Minden elutasítás stabil hibakódot hordoz, például `POLICY_DENIED`, `GRAND_REPO_DENIED` vagy `AGENT_OPT_IN_MISSING`, így a szkript a kód alapján ágazhat el ([JSON-kimenet](/hu/docs/ai-agents-json-output)).

## A viselkedési modell korlátai

A védőkorlátok viselkedésiek, nem kriptográfiaiak. A konfigurációs fájllal azonos felhasználóként futó ügynök közvetlenül elolvashatja és módosíthatja a fájlt, a benne lévő helyi irányelvet is. Kriptográfiai kikényszerítéshez használja a [titkosított konfigurációtárat](/hu/docs/config-storage), ahol a kiszolgáló elutasítja azt az írást, amelynek a `--current` előfeltétele nem egyezik.

## Amit a Rediacc nem különít el

A védőkorlátok a Rediacc saját erőforrásait védik, nem azokat a külső szolgáltatásokat, amelyek hitelesítő adatai az adattárban találhatók. A fork lemásolja a szülő lemezét, a `.env` fájlokat is. Lásd: [Titkok, kitakarás és forkok](/hu/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Kapcsolódó oldalak

- [Titkok és kitakarás](/hu/docs/ai-agents-safety-secrets)
- [Auditnapló](/hu/docs/ai-agents-safety-audit)
- [MCP-kiszolgáló beállítása](/hu/docs/ai-agents-mcp)
- [Biztonsági modell](/hu/docs/security-model)
