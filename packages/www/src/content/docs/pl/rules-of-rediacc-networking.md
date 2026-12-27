---
title: "Zasady sieci"
description: "Adresy usług, nazwy usług, trasy, przekierowanie portów i pamięć masowa wewnątrz repozytorium Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: pl
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Zasady sieci

Każde repozytorium ma własnego demona Docker i własny prywatny zakres adresów, a każda usługa dostaje z niego jeden adres. Te zasady opisują, jak usługi się odnajdują, jak dociera do nich ruch z zewnątrz i gdzie leżą ich dane.

## Adresy i izolacja

- **Jeden adres na usługę.** Usługi wiążą się z `0.0.0.0` lub `localhost`, a każda i tak trafia na własny adres. Wiązanie z `${SERVICE_IP}` nadal działa, ale nie jest wymagane.
- **Kontrole stanu** mogą używać `localhost` lub `${SERVICE_IP}`.
- **Konflikty portów między repozytoriami nie mogą wystąpić.**
- **Repozytoria nie mają do siebie dostępu.** Połączenia z adresami spoza własnego zakresu repozytorium są blokowane. Dotyczy to też forka: jego połączenia z adresami oryginału trafiają do własnych usług forka, więc czyta on własną kopię danych, a nigdy danych oryginału.
- **Zwykłe `docker run` nie ma sieci.** Demon repozytorium wyłącza sieć mostkowaną, więc kontener uruchomiony ręcznie nie ma dostępu do sieci. Użyj `renet compose` albo podaj `--network host` dla jednorazowego kontenera.

## Nazwy usług

Usługi łączą się ze sobą po nazwie usługi z compose, na przykład `db` lub `redis`. Każda nazwa rozwiązuje się na właściwy adres wewnątrz repozytorium. Własne nazwy DNS Dockera nie działają w sieci hosta.

Nie zapisuj `${DB_IP}` ani surowych adresów w plikach i bazach danych. Fork przekierowuje adresy oryginału, ale tylko o jedno pokolenie: fork forka nadal ma adresy, które prowadzą donikąd. Nazwy zawsze rozwiązują się poprawnie.

## Trasy

Nazwa usługi z compose to pierwsza część adresu URL trasy.

| Repozytorium | URL |
|------------|-----|
| Oryginał | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Z tokenem Cloudflare forki korzystają z certyfikatu wildcard oryginału i nie potrzebują nowego. Bez tokena każdy adres forka dostaje [własny certyfikat](/pl/docs/networking-tls). Domeny niestandardowe korzystają z etykiet Traefik i należą do oryginalnego repozytorium, więc nie działają z forkami. Konfigurację domen i TLS opisuje [Konfiguracja ruchu publicznego](/pl/docs/setup-infrastructure).

Porty inne niż HTTP przekierowuj etykietami:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Pamięć masowa

- Wszystko, co przechowuje Docker, w tym obrazy, nazwane woluminy i warstwy kontenerów, znajduje się w zaszyfrowanym repozytorium. Jest objęte kopią zapasową i forkiem razem z repozytorium.
- Dla przejrzystości zalecane są montowania bind pod `${REDIACC_WORKING_DIR}`. Nazwane woluminy też są bezpieczne.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Migawki obejmują całe repozytorium, razem z danymi montowanymi przez bind.
- Magazyn danych to pula o stałym rozmiarze. `rdc machine status <machine> --system` pokazuje wolne miejsce. Aby ją powiększyć, zobacz [Powiększanie magazynu danych](/pl/docs/setup-datastore#grow-a-datastore).

## Powiązane

- [Zasady Rediacc](/pl/docs/rules-of-rediacc)
- [Sieć](/pl/docs/networking)
- [Usługi](/pl/docs/services)
