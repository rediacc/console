---
title: "Referenca za poslužitelj"
description: "Gdje se nalaze datoteke repozitorija, koje pozadinske usluge održavaju repozitorije pokrenutima i svakodnevni zadaci na poslužitelju Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: hr
sourceHash: "8a22892414c7dfef"
---

# Referenca za poslužitelj

Ova stranica opisuje što poslužitelj Rediacc nudi kad zadatak traži više od svakodnevnih naredbi `rdc`: gdje su datoteke repozitorija, što održava repozitorije pokrenutima i kako obaviti česte zadatke. Većina se posla obavlja s radne stanice pomoću alata `rdc`. Cjelokupni dizajn opisuje stranica [Arhitektura](/hr/docs/architecture), a dva dijela sustava Rediacc stranica [CLI i agent na poslužitelju](/hr/docs/cli-and-server-agent).

## Struktura direktorija

Spremište podataka sadrži sve repozitorije na stroju, prema zadanim postavkama na `/mnt/rediacc`. Datoteke repozitorija mogu se čitati samo dok je montiran, a ljuska otvorena naredbom `rdc term connect my-app` počinje unutar njega. Svaka usluga ima vlastiti direktorij:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker slike, volumeni i podaci spremnika također se spremaju unutar repozitorija, pa se šifriraju zajedno s njim i prenose s njim u sigurnosne kopije i forkove.

## Systemd usluge

Rediacc agent radi na stroju kao pozadinske usluge i u redovnom radu ne traži pažnju. One:

- Pokreću po jedan izolirani Docker daemon za svaki montirani repozitorij.
- Usklađuju rute obrnutog proxyja s pokrenutim spremnicima.
- Pri pokretanju sustava montiraju repozitorije s automatskim pokretanjem i svakih nekoliko minuta ponovno pokreću svaki takav repozitorij koji je pao.

`rdc machine status server-1` ih prikazuje, a `rdc machine health server-1` prijavljuje uslugu koja ne radi. Nakon nadogradnje `rdc machine restart-services server-1` prebacuje ih na novu verziju. Pogledajte [Automatsko pokretanje pri podizanju sustava](/hr/docs/services-autostart).

## Česti zadaci

### Izvršavanje naredbe u spremniku

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Ponovno stvaranje usluga nakon izmjene konfiguracije

Ponovno pokrenite `rdc repo up` s radne stanice:

```bash
rdc repo up my-app
```

Izmijenjeni se spremnici ponovno stvaraju. Unutar ljuske repozitorija `renet compose -- up -d`, pokrenut iz direktorija koji sadrži `docker-compose.yml`, radi isto za jednu uslugu.

### Kako pronaći koji daemon pokreće spremnik

```bash
rdc machine status server-1
```

Izvješće navodi svaki repozitorij s njegovim spremnicima. `rdc repo status my-app` sužava ga na jedan repozitorij.

### Stvaranje i pokretanje repozitorija

1. Stvorite ga. Repozitoriji su prema zadanim postavkama šifrirani:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. U repozitorij dodajte `docker-compose.yml` i datoteku `Rediaccfile`.
3. Pokrenite ga:

   ```bash
   rdc repo up my-app
   ```

## Savjeti

- Compose pokrećite iz direktorija koji sadrži `docker-compose.yml`.
- Nakon postavljanja nikad ne mijenjajte adresni utor usluge u `.rediacc.json`.
- Povremeno pokrenite `rdc machine prune server-1 --dry-run` kako biste pronašli zaostale resurse.
- Prije rizičnih izmjena napravite snimku stanja (`rdc backup snapshot`).
- Ako izgubite lozinku repozitorija, gubite njegove podatke.

## Povezano

- [Referenca za poslužitelj: naredbe](/hr/docs/server-reference-commands)
- [Referenca za poslužitelj: pohrana](/hr/docs/server-reference-storage)
- [Umrežavanje](/hr/docs/networking)
- [Hub](/hr/docs/hub)
