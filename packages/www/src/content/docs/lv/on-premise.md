---
title: "Lokālā instalācija"
description: "Ar vienu komandu instalējiet Rediacc kontu serveri ierīcē, ko pārvalda operators, un uzturiet to atjauninātu."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: lv
sourceHash: "1dd0a3795414c4d9"
---

# Lokālā instalācija

Rediacc var darbināt kontu serveri, tīmekļa portālu un CLI izplatīšanu infrastruktūrā, ko pārvalda klients. `rdc server install` paveic visu darbu ierīcē, kas sasniedzama ar SSH: ierīces pārbaudes, Rediacc aģenta iestatīšanu, DNS, TLS, atslēgu ģenerēšanu, licencēšanu, palaišanu un īpašnieka kontu. Vajadzīgs reģistrēts konts (`rdc auth login`). Pēc tam serveris pats pārvalda savas licences plāna limitu robežās.

Katrai vērtībai ir karodziņš. Terminālī trūkstošo vērtību prasa ievadīt. Ar `--yes` neko nejautā, un trūkstoša vērtība tiek noraidīta. Katrs solis tiek reģistrēts, tāpēc atkārtota palaišana izlaiž paveikto.

## Instalēšana

Ierīcei jau jāpastāv: serverim datu centrā vai iekārtai lokālā tīklā. Mākoņa virtuālās mašīnas vispirms izveido ar `rdc machine provision`.

1. Instalējiet konfigurētā ierīcē vai reģistrējiet jaunu pēc adreses:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` un `--name` iestata SSH portu un reģistrētās ierīces nosaukumu.

2. Izveidojiet DNS ierakstus, ko instalēšana izdrukā. Tā uzskaita A un AAAA ierakstus servera domēnam un tā rezerves kopiju krātuves domēnam (`--store-domain`) un gaida, līdz abi domēni ir atrodami. Pati instalēšana DNS zonā neko neieraksta. `--no-dns-wait` tos izdrukā un turpina, un tas der lokālā tīkla nosaukumam.

3. Izvēlieties TLS metodi ar `--tls`:

   | Metode | Kas vajadzīgs |
   |---|---|
   | `letsencrypt` | Ports 443, kas sasniedzams no interneta. Let's Encrypt saņem adresi no `--cert-email`, bet paziņojumus par derīguma beigām nesūta. |
   | `cloudflare` | `--cf-token` DNS-01 pārbaudei |
   | `byo` | `--tls-cert` un `--tls-key` PEM sertifikātam, kas aptver abus domēnus. `--tls-ca` norāda CA, ko izmanto darbspējas pārbaude. |

4. Saglabājiet atkopšanas pakotni. Terminālī instalēšana beigās to vienreiz izdrukā: parakstīšanas atslēgas un objektu krātuves piekļuves datus. Tā nekad netiek ierakstīta žurnālā un nekad neietilpst `--output json` izvadē. Jebkurā laikā to var ierakstīt vēlreiz:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` ieraksta failu ar tiesībām tikai īpašniekam. Bez tā pakotne tiek izvadīta stdout. `--bws-project <id>` papildus nokopē atslēgas Bitwarden Secrets Manager projektā. Bez tā atslēgas atstāj ierīci tikai atkopšanas pakotnē.

Servera attēls pēc noklusējuma ir `ghcr.io/rediacc/server:latest`. `--image` izvēlas citu atsauci, `--image-file` nosūta `docker save` tar arhīvu, un `--local-image` saglabā `--image` attēlu no lokālā Docker un nosūta to. Pēdējiem diviem variantiem ierīcei nav jāpiekļūst reģistram.

## Stāvokļa pārbaude

```bash
rdc server status accounts.example.com
```

Komanda rāda darbspēju, plāna līmeni, sertifikātu un attēlu. `--machine` un `--repo` norāda mērķi, ja ierīcē, no kuras strādājat, nav šī domēna instalēšanas ieraksta.

## Piekļuves atslēgas un konfigurāciju krātuve


[Konfigurāciju krātuvei](/lv/docs/config-storage) vajadzīgas piekļuves atslēgas (passkeys), un pārlūks piekļuves atslēgu piesaista portāla domēnam. Serveris abas vērtības ņem no savas publiskās adreses, tāpēc instalācijai ar `--domain` papildu iestatījumi nav vajadzīgi. Tās var aizstāt ar diviem mainīgajiem servera `secrets.env` failā:

| Mainīgais | Vērtība |
|---|---|
| `WEBAUTHN_ORIGIN` | Adrese, ar kuru cilvēki atver portālu, piemēram, `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Domēns, kam piesaistītas piekļuves atslēgas: šīs adreses resursdators vai tā vecākdomēns |

Ar aizstājošu vērtību, kas nevar darboties, serveris nestartē, un žurnālā nosaukta labojamā vērtība. IP adresē vai ar parastu HTTP pārlūki piekļuves atslēgas nepiedāvā. Tad serveris darbojas bez konfigurāciju krātuves un žurnālā ieraksta iemeslu.

Ja vēlāk maina domēnu, esošās piekļuves atslēgas kļūst nelietojamas. Dalībnieki atkal pierakstās konfigurāciju krātuvē ar savu atkopšanas komplektu un pievieno jaunu piekļuves atslēgu.

## Atjaunināšana

| Komponente | Komanda |
|---|---|
| CLI | `rdc update` |
| Rediacc aģents ierīcē | `rdc machine setup <machine>` |
| Servera attēls un veidne | `rdc server upgrade <domain>` |

`rdc server upgrade` atzaro repozitoriju kā punktu, uz kuru var atgriezties, ievieto jauno attēlu, no jauna piemēro veidni, ja iebūvētā ir jaunāka, un restartē serveri. Tā pieņem `--image`, `--image-file` un `--local-image` tāpat kā instalēšana.

## Attālais MCP galapunkts


Serveris mitina arī [attālo MCP galapunktu](/lv/docs/ai-agents-mcp-remote) ceļā `/mcp`, tāpēc aģents savienojas ar `/mcp/g/<grantId>` servera paša domēnā, nevis ar `mcp.<region>.rediacc.cloud` adresi. Šeit darbojas tas pats apstrādātājs, kas mākonī, ar paša servera datubāzi un ar tiem pašiem limitiem: 60 izsaukumi minūtē un 5 vienlaicīgi izsaukumi katrai atļaujai.

Rīku izsaukumi darbojas organizācijas pārvaldītā dēmonā, kas palaists ar `rdc serve --mode daemon` un `REDIACC_TOKEN`, kura vērtība ir pilnvara ar tvērumiem `proxy:exec` un `audit:write`, ko izveidojis īpašnieks vai administrators (skatiet [Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor)). Serveris to sasniedz ar savu `EXECUTOR_URL` iestatījumu vai ar organizācijā saglabātu izpildītāja URL, ja viena instalācija apkalpo vairākas. URL jābūt HTTPS vai HTTP tikai uz lokālās cilpas (loopback) adresi, un saglabāts CA sertifikāts piesaista dēmona sertifikātu. Organizācija bez lietojama dēmona saņem `EXECUTOR_NOT_MAPPED` vai `EXECUTOR_ENDPOINT_REFUSED`, nevis nonāk citas organizācijas dēmonā. Komandai vajadzīgā licence tiek izsniegta tās personas vārdā, kura to izsauca.

Atšķirības no mākoņa:

- Cloudflare šeit nav iesaistīts. Noslēpumi, ko mākonī glabā kā Worker noslēpumus, ir vides mainīgie vai konfigurācija servera resursdatorā, tāpēc piekļuve šim resursdatoram aizstāj Worker noslēpumu robežu.
- Abas pieprasījumu parakstīšanas atslēgas katrā procesā ir nejaušas. Pierakstīšanos vai apstiprinājumu, kas notiek pārstartēšanas laikā, prasa vēlreiz.
- OAuth klientiem, kas reģistrējas ar metadatu dokumentu, vajag, lai serveris to ielādē, tāpēc resursdators bez interneta piekļuves tos nevar reģistrēt. Aģenta nesēja pilnvara joprojām darbojas.

## Saistītās lapas

- [Lokālās instalācijas licencēšana](/lv/docs/on-premise-licensing): deleģēšanas sertifikāti un pagarināšana
- [Lokālā instalācija bezsaistē un CLI](/lv/docs/on-premise-offline): instalēšana no tīkla izolētās ierīcēs un CLI no servera
- [Licenču ķēde un deleģēšana](/lv/docs/license-chain)
- [Laidienu kanāli](/lv/docs/release-channels)
