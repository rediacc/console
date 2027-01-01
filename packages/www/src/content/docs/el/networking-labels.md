---
title: "Ετικέτες δρομολόγησης"
description: "Δρομολογήστε την κίνηση προς κοντέινερ με αυτόματες ετικέτες rediacc, δικούς σας τομείς, ετικέτες Traefik και middlewares."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: el
sourceHash: "9f0afa574613391c"
---

# Ετικέτες δρομολόγησης

Οι ετικέτες Docker στο `docker-compose.yml` λένε στον proxy πώς να δρομολογεί προς ένα κοντέινερ. Οι ετικέτες `rediacc.*` προστίθενται αυτόματα, και τις ετικέτες `traefik.*` τις προσθέτετε με το χέρι για δικούς σας τομείς, TLS και middlewares. Για το μοντέλο δρομολόγησης, δείτε τη [Δικτύωση](/el/docs/networking).

## Αυτόματες ετικέτες

Το `renet compose` προσθέτει αυτές τις ετικέτες. Δεν τις γράφετε ποτέ με το χέρι.

| Ετικέτα | Σημασία |
|---|---|
| `rediacc.service_name` | Ταυτότητα της υπηρεσίας |
| `rediacc.service_ip` | Διεύθυνση που έχει εκχωρηθεί στην υπηρεσία |
| `rediacc.network_id` | Αναγνωριστικό του περιβάλλοντος του αποθετηρίου |
| `rediacc.repo_name` | Όνομα του αποθετηρίου |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Θύρες στις οποίες ακούει η υπηρεσία |

Ένα κοντέινερ που έχει μόνο αυτές τις ετικέτες δεν παίρνει διαδρομή από το διαδίκτυο. Οι εσωτερικές υπηρεσίες, όπως οι βάσεις δεδομένων και οι προσωρινές μνήμες, πρέπει να μένουν σε αυτή την κατάσταση. Για να δώσετε σε μια υπηρεσία αυτόματη διαδρομή HTTPS, προσθέστε την ετικέτα `rediacc.service_port` με τη θύρα HTTP της.

## Δικός σας τομέας με μία ετικέτα

Η `rediacc.domain` ορίζει έναν τομέα χωρίς να γράψετε κανόνες Traefik. Μια τιμή χωρίς τελείες είναι σύντομο όνομα, στο οποίο προστίθεται ο βασικός τομέας του μηχανήματος. Μια τιμή με τελείες χρησιμοποιείται όπως είναι.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Όταν έχει οριστεί όνομα μηχανήματος, η υπηρεσία παίρνει δύο διαδρομές: `cloud.example.com` και `cloud.server-1.example.com`.

## Ετικέτες Traefik

Η `traefik.enable=true` λέει στον proxy να χρησιμοποιήσει τους κανόνες του ίδιου του κοντέινερ αντί για αυτόματη διαδρομή. Η σύνταξη είναι η τυπική του [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Ετικέτα | Σκοπός |
|---|---|
| `traefik.http.routers.<name>.rule` | Κανόνας δρομολόγησης, συνήθως ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS μέσω IPv4) και `websecure-v6` (HTTPS μέσω IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` για αυτόματα πιστοποιητικά |
| `traefik.http.services.<name>.loadbalancer.server.port` | Θύρα στην οποία ακούει η εφαρμογή μέσα στο κοντέινερ |

Το `<name>` είναι οποιοδήποτε αναγνωριστικό, το ίδιο σε όλες τις ετικέτες μιας διαδρομής.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Για τις δημόσιες διαδρομές HTTPS πρέπει πρώτα να έχει διαμορφωθεί η υποδομή του μηχανήματος. Δείτε τα [Πιστοποιητικά TLS](/el/docs/networking-tls) και το [DNS και θύρες](/el/docs/networking-dns-ports).

## Middlewares

Τα middlewares αλλάζουν τα αιτήματα και τις απαντήσεις. Δηλώστε ένα με ετικέτες και συνδέστε το στον router.

Για να ενεργοποιήσετε το HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Για να επιτρέψετε μεγάλες μεταφορτώσεις (εδώ 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Πολλά middlewares συνδέονται αλυσιδωτά με κόμματα: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Τα υπόλοιπα περιγράφονται στην [αναφορά middleware του Traefik](https://doc.traefik.io/traefik/middlewares/overview/).

## Σχετικά

- [Δικτύωση](/el/docs/networking)
- [Πιστοποιητικά TLS](/el/docs/networking-tls)
- [DNS και θύρες](/el/docs/networking-dns-ports)
