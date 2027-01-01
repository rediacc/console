---
title: "Asennus"
description: "Asenna, päivitä ja palauta rdc CLI aiempaan versioon Linuxissa, macOS:ssä ja Windowsissa."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: fi
sourceHash: "9f70969f6bd1600f"
---

# Asennus

`rdc` on ainoa käsin asennettava työkalu, ja se toimii työasemalla. Palvelimen Rediacc-agentin asentaa `rdc machine setup`. Valitse yksi alla olevista asennustavoista ja tarkista sitten asennus komennolla `rdc --version`.

## Asennusskripti

Linux ja macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Ohjelma asennetaan hakemistoon `$HOME/.local/bin`. Jos hakemisto puuttuu `PATH`-muuttujasta, lisää se komentotulkin profiiliin.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Ohjelma asennetaan hakemistoon `%LOCALAPPDATA%\rediacc\bin`, ja asennusohjelma tarjoutuu lisäämään sen `PATH`-muuttujaan.

## Paketinhallinnat

Kaikki pakettivarastot ovat osoitteen `releases.rediacc.com/<format>/<channel>/` alla. Jos haluat käyttää edge-kanavaa, kirjoita sanan `stable` tilalle `edge`.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, RHEL-yhteensopivat)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** vaatii Node.js-version 24.15 tai uudemman:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Nämä paketinhallinnat asentavat vain CLI:n. Palvelinten käyttöjärjestelmät luetellaan sivulla [Vaatimukset](/fi/docs/requirements). Rocky ja Alma 10 voivat ajaa CLI:tä, mutta eivät toimia palvelimina.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tagit: `:stable` (myös `:latest`), `:edge` ja `:<version>`, joka kiinnittää version pysyvästi.

## Päivitä ja palaa aiempaan versioon

| Tehtävä | Komento |
|------|---------|
| Päivitä | `rdc update` |
| Tarkista asentamatta | `rdc update --check-only` |
| Näytä versio, kanava ja tila | `rdc update --status` |
| Palaa edelliseen versioon | `rdc update --rollback` |

## Julkaisukanavat

`stable` saa julkaisun, kun se on ollut seitsemän päivää `edge`-kanavalla. `edge` saa jokaisen main-haaraan yhdistetyn muutoksen. Esikatseluversiot käyttävät `pr-N`-kanavaa. Kanava koskee yhtä lailla asennusskriptejä, pakettivarastoja, Docker-tageja ja komentoa `rdc update`. Eri vaihtoehtojen edut ja haitat kuvataan sivulla [Julkaisukanavat](/fi/docs/release-channels).

Asennusskriptit käyttävät oletuksena `edge`-kanavaa tai nykyiseen konfiguraatioon jo tallennettua kanavaa. Valitse toinen kanava asettamalla muuttuja sille komentotulkille, joka ajaa skriptin:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Pull requestin esikatselusivustolta asennettu CLI määritetään automaattisesti kyseiselle esikatselulle: päivitykset ja tilikomennot käyttävät `pr-N`-kanavaa ja sen palvelinta.

## Palvelimen agentin päivitykset

Konetta muuttavat komennot, kuten käyttöönotot, varmuuskopiot ja `rdc machine setup`, asentavat koneelle ensin CLI:n versiota vastaavan Rediacc-agentin. Päivitys ei keskeytä liikennettä: reitit toimivat edelleen viimeisimmillä asetuksillaan, avoimet yhteydet säilyvät, eikä sovellusten kontteihin kosketa. Pelkästään lukevat komennot eivät koskaan vaihda agenttia, vaan varoittavat, jos versiot eroavat.

Agentin päivityksen jälkeen välityspalvelimen reitit päivitetään. Tämän vaiheen voi ohittaa valitsimella `--skip-router-restart` tai asettamalla `REDIACC_SKIP_ROUTER_RESTART=1`.

## Käyttötiedot

`rdc` lähettää käyttötietoja, esimerkiksi mikä komento ajettiin, kauanko se kesti ja epäonnistuiko se, vasta kun ihminen on vastannut kyllä. Se kysyy lupaa kerran päätteessä, komennon `rdc auth login` tai `rdc config init` yhteydessä. Kaikki tiedot luetellaan [telemetriakäytännössä](/fi/telemetry-policy). Vastauksen voi muuttaa milloin tahansa:

| Tehtävä | Komento |
|------|---------|
| Vastaa ei | `rdc telemetry off` |
| Näytä kysymys uudelleen ja vastaa siihen | `rdc telemetry on` |
| Näytä, onko lähetys päällä vai pois, ja miksi | `rdc telemetry status` |

Vastaus koskee saman käyttäjätilin jokaista konfiguraatiota ja jokaista `rdc`-komentoa. Se tallennetaan vain laitteelle, eikä sitä koskaan synkronoida. Puuttuva tai lukukelvoton vastaus tulkitaan kielteiseksi: silloin `rdc` ei avaa yhtään yhteyttä käyttötietoja varten. Skriptiltä, CI-työltä tai tekoälyagentilta ei koskaan kysytä, eikä `rdc telemetry on` toimi niillä. Ympäristömuuttujat `REDIACC_TELEMETRY_DISABLED=1` ja `CI` pitävät käyttötiedot pois päältä myös myöntävän vastauksen jälkeen.

Palvelimen Rediacc-agentti lähettää käyttötietoja vain, kun organisaation omistaja on sallinut sen portaalin organisaatioasetuksissa. Kun `rdc` käynnistää agentin, myös laitteen vastauksen on oltava kyllä. Samalla asetussivulla voi poistaa käytöstä käyttötiedot organisaation kaikilta tietokoneilta sekä Rediaccin ylläpitämän konsolin tilastot.

Laitteen asetus ei koske näitä:

- Muut ihmiset, muut käyttäjätilit ja muut laitteet. Jokaisella on oma vastauksensa.
- Rediaccin ylläpitämässä konsolissa tai välityspalvelimen kautta ajettavat komennot. Telemetriakäytäntö kertoo, mitä niissä tallennetaan.
- Jo käynnissä oleva työ. Koneella oleva työ pitää asetuksen, jolla se käynnistyi, ja käynnissä oleva komento voi vielä lähettää viimeisen suorituskykyprofiilinsa.

Ajastetut varmuuskopiot ja muut koneen ajastimet toimivat ilman `rdc`-työkalua eivätkä lähetä käyttötietoja.

## Suljetut maat

Euroopan unionin lainsäädäntö sulkee tämän ohjelmiston Venäjältä, Valko-Venäjältä ja Pohjois-Korealta. Tarkistuksessa katsotaan sen hetkisen verkko-osoitteen maata. Keneltäkään ei kysytä kansalaisuutta, eikä VPN:ää tai Toria etsitä.

| Paikka | Lataus ja päivitykset | Uusi tili | Maksuton lisenssi | Maksullinen tilaus |
|------|------|------|------|------|
| Venäjä, Valko-Venäjä, Pohjois-Korea | Ei | Ei | Ei | Ei |
| Iran, Syyria, Kuuba, Ukrainan miehitetyt alueet | Kyllä | Kyllä | Kyllä | Ei |

Estettyyn pyyntöön vastataan HTTP-tilakoodilla 451 ja lyhyellä tekstillä. Dokumentaatio ja julkinen lähdekoodi ovat avoinna kaikkialla.

Asiakas, joka matkustaa Venäjälle, Valko-Venäjälle tai Pohjois-Koreaan:

- Käynnissä olevat sovellukset jatkavat toimintaansa. Asennetut lisenssit pysyvät voimassa omaan päättymispäiväänsä asti, ja muissa maissa olevat palvelimet uusivat omansa tavalliseen tapaan.
- Kirjautuminen olemassa olevalle tilille toimii.
- `rdc update` sekä uuden lisenssin hakeminen ja lisenssin uusiminen evätään, ja viesti kertoo syyn.

Jos epääminen oli virhe, esimerkiksi väärän verkko-osoitteen takia, kirjoita osoitteeseen contact@rediacc.com.

## Aiheeseen liittyvää

- [Vaatimukset](/fi/docs/requirements)
- [Pika-aloitus](/fi/docs/quick-start)
- [Julkaisukanavat](/fi/docs/release-channels)
- [Työkalut](/fi/docs/tools)
