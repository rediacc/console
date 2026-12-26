---
title: "Ovlasti i capabilities"
description: "Što funkcije u datoteci Rediaccfile smiju raditi, kako operater dodjeljuje više i koje oznake za capabilities spremnici mogu tražiti."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: hr
sourceHash: "cdaecf96720e54a1"
---

# Ovlasti i capabilities

`up()` i `down()` izvode se kao univerzalni korisnik (`rediacc`), a ne kao root, unutar sandboxa koji ograničava gdje mogu čitati i pisati. Okruženje se gradi za funkciju: varijable navedene na stranici [Usluge](/hr/docs/services), vrijednosti `REDIACC_SECRET_*` repozitorija i minimalni `PATH`. `sudo` nije dostupan ni u kojem slučaju. Stroj čija jezgra nema sandbox odbija `up()` i `down()` umjesto da ih izvede bez ograničenja.

## Što ne uspijeva i kako to popraviti

Kada neki redak treba više od zadanog, ne uspijeva uz pogrešku sandboxa. Dnevnik i CLI ispisuju odgovarajući redak iz datoteke Rediaccfile zajedno s naredbom za dodjelu ovlasti.

| Rediaccfile radi | Prikazuje se | Rješenje |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Uklonite `sudo`. Korak ili ne treba root ovlasti ili ih treba dodijeliti |
| `chown` ili `rm -rf` direktorija koji je u vlasništvu spremnika | `Operation not permitted` | Izvedite korak u jednokratnom spremniku kao root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Zapisuje `.env` ili druge datoteke u montiranom direktoriju | Radi, datoteke pripadaju univerzalnom korisniku | Nije potrebno |
| Čita zaštićenu sistemsku putanju ili blok-uređaj | `Permission denied` | Zatražite od operatera dodjelu za tu putanju |
| Izravno čita tajnu spremljenu kao datoteka | `Permission denied` | Koristite compose `secrets:` ili tajnu u env načinu |
| `nvidia-smi` bez dodjele uređaja | Uređaj nedostaje | Dodijelite uređaj, pogledajte [GPU-ovi](/hr/docs/gpu) |
| `sysctl -w` | `Permission denied` | Postavite to jednom na stroju kao administrator |

## Dodjela šireg pristupa

Pristup dodjeljuje samo operater, izvan repozitorija:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` dodaje jednu putanju, samo za čitanje osim ako je navedeno `:rw`. Stroj odbija putanju koja doseže drugi repozitorij, spremište podataka ili vlastitu konfiguraciju sustava Rediacc.
- `--root` izvodi funkcije kao root bez spuštanja ovlasti. Hladna sigurnosna kopija odbija takav repozitorij.
- Agent ne može dati `--root` osim ako je operater postavio `REDIACC_ALLOW_GRAND_REPO` prije pokretanja agenta.
- Fork počinje bez ikakve dodjele.

## Deklariranje potreba datoteke Rediaccfile

Potrebe se navode u retku komentara. To je samo zahtjev i ne dodjeljuje ništa:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` uspoređuje deklaraciju s dodijeljenim ovlastima. Kada neka nedostaje, `up()` se odbija prije izvođenja ijednog retka, a poruka ispisuje točnu naredbu za dodjelu. `down()` to nikada ne provjerava, pa uređeni komentar ne može blokirati operaterov `repo down`. `machine converge` preskače takav repozitorij kao `needs_lifecycle_grant`.

## Oznake za capabilities

Spremnici počinju s minimalnim skupom Linux capabilities. Usluga traži više pomoću compose oznake:

| Oznaka | Dodjeljuje | Namjena |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU kontrolna točka i obnova. Zastavica `--checkpoint` u ovoj se verziji ne prihvaća. Pogledajte [Pravila za migraciju uživo](/hr/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` i `/dev/net/tun` | WireGuard klijent unutar spremnika |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Svaka usluga koristi mrežu domaćina, stoga ograničite WireGuard tunel na mrežni imenski prostor unutar spremnika kako ne bi mijenjao usmjeravanje domaćina. Opcije kao što su `privileged: true`, `pid: host` i `ipc: host` odbijaju se bez obzira na oznake, a Docker daemon repozitorija na njih odgovara s `403`.

## Povezano

- [Usluge](/hr/docs/services)
- [GPU-ovi](/hr/docs/gpu)
- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
