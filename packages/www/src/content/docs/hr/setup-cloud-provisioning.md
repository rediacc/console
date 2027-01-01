---
title: "Stvaranje strojeva u oblaku"
description: "Stvarajte i uklanjajte poslužitelje kod pružatelja usluga u oblaku iz rdc CLI-ja, uz postavljanje i konfiguraciju proxyja."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: hr
sourceHash: "c11ae943b94e8040"
---

# Stvaranje strojeva u oblaku

Umjesto ručnog stvaranja poslužitelja, jednom registrirajte pružatelja usluga u oblaku i pustite da `rdc machine provision` stvori virtualni stroj, registrira ga i postavi. Stvaranje se izvodi alatom [OpenTofu](https://opentofu.org/), koji mora biti instaliran na radnoj stanici.

## Priprema

1. Instalirajte OpenTofu s [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Registrirajte SSH ključ u konfiguraciji, kako bi mu novi poslužitelji vjerovali:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Izvezite API token pružatelja u varijablu okruženja. Token se nikada ne prosljeđuje u naredbenom retku.

## Dodavanje pružatelja

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Opcija | Opis |
|--------|-------------|
| `--provider <source>` | Poznati pružatelj, kao što su `linode/linode` ili `hetznercloud/hcloud`. Testirano ih je samo nekoliko. Postavke za AWS, Azure i Google Cloud još nisu testirane |
| `--source <source>` | OpenTofu izvor prilagođenog pružatelja, uz `--resource`, `--ipv4-output` i `--ssh-key-attr` za mapiranje |
| `--token-env <var>` | Varijabla okruženja koja sadrži API token |
| `--region <region>`, `--type <type>`, `--image <image>` | Zadane vrijednosti za nove strojeve |
| `--ssh-user <user>` | SSH korisnik, zadano `root` |

Obavezna je jedna od zastavica `--provider` ili `--source`. `rdc provider list` prikazuje registrirane pružatelje, a `rdc provider remove <name>` briše jednoga.

## Stvaranje stroja

```bash
rdc machine provision prod-2 --provider my-linode
```

Naredba:

1. Stvara virtualni stroj.
2. Čeka SSH.
3. Registrira stroj u konfiguraciji.
4. Instalira Rediacc agenta i njegove ovisnosti.
5. Konfigurira proxy i DNS, uzimajući osnovnu domenu od srodnih strojeva, osim ako nije zadan `--base-domain`.

`--region`, `--type` i `--image` nadjačavaju zadane vrijednosti pružatelja za jedan stroj. `--no-infra` preskače korak za proxy i DNS, a `--debug` ispisuje detaljan izlaz.

## Uklanjanje stroja

```bash
rdc machine deprovision prod-2
```

Naredba uništava virtualni stroj i uklanja ga iz konfiguracije. Traži potvrdu, osim ako nije zadan `--force`, i radi samo za strojeve stvorene naredbom `machine provision`. `--archive-repos` arhivira unose konfiguracije za repozitorije smještene na stroju, uz sačuvane vjerodajnice i mogućnost obnove.

Naredba najprije ispisuje repozitorije na stroju. Odbija se, i uz `--force`, kad neki od njih trenutačna konfiguracija ne navodi ili kad se popis ne može pročitati, jer bi se repozitorij iz druge konfiguracije izgubio. Stroj koji više ne postoji ili više ne odgovara uklanja se iz konfiguracije naredbom `rdc machine remove prod-2`, koja ništa ne uništava. Ako poslužitelj još postoji, zatim ga izbrišite kod pružatelja usluge.

## Povezano

- [Postavljanje stroja](/hr/docs/setup) za poslužitelje stvorene ručno
- [Postavljanje javnog prometa](/hr/docs/setup-infrastructure) za korak s proxyjem i DNS-om
- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore) za zaštitu repozitorija prije uklanjanja stroja
