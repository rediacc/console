---
title: "Hub"
description: "Δώστε σε κάθε χρήστη ένα απομονωμένο περιβάλλον κοντέινερ με έλεγχο ταυτότητας και δικό του Docker daemon, που ξεκινά κατ' απαίτηση και αφαιρείται όταν αδρανεί, ενώ ο χώρος εργασίας παραμένει."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: el
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Το Hub παρέχει περιβάλλοντα σε κοντέινερ ανά χρήστη πίσω από σύνδεση OAuth2. Οι χρήστες ανοίγουν ένα URL, συνδέονται με οποιονδήποτε πάροχο OAuth2 και μπαίνουν σε ένα προσωπικό κοντέινερ. Τα κοντέινερ ξεκινούν κατ' απαίτηση, κάθε χρήστης αποκτά έναν απομονωμένο Docker daemon, και ένα αδρανές κοντέινερ αφαιρείται, ενώ ο χώρος εργασίας του παραμένει.

Το Hub διαμορφώνεται εξ ολοκλήρου μέσω ετικετών σε μία υπηρεσία του `docker-compose.yml` ενός αποθετηρίου. Εκτελείται ως υπηρεσία στον host και εγκαθίσταται στο μηχάνημα με `sudo renet hub install`, μια εντολή του πράκτορα Rediacc στο μηχάνημα.

## Πώς λειτουργεί

1. Ένας χρήστης ανοίγει το `code.example.com` ή οποιοδήποτε άλλο διαμορφωμένο πρόθεμα.
2. Χωρίς cookie συνεδρίας, το Hub τον ανακατευθύνει στον πάροχο OAuth2.
3. Μετά τη σύνδεση, το Hub βρίσκει το κοντέινερ του χρήστη. Αν δεν υπάρχει, δημιουργεί έναν αποκλειστικό Docker daemon και ξεκινά το κοντέινερ.
4. Τα αιτήματα προωθούνται μέσω proxy σε αυτό το κοντέινερ.
5. Μετά το χρονικό όριο αδράνειας, το κοντέινερ αφαιρείται και ο daemon του χρήστη σταματά για να απελευθερωθεί μνήμη. Ο χώρος εργασίας και ο προσωπικός φάκελος παραμένουν. Η επόμενη επίσκεψη δημιουργεί νέο κοντέινερ. Τα αρχεία στον χώρο εργασίας και στον προσωπικό φάκελο είναι εκεί. Τα προγράμματα που εκτελούνταν, οι συνεδρίες τερματικού και οτιδήποτε εγκαταστάθηκε αλλού στο κοντέινερ δεν υπάρχουν πια.

## Ρύθμιση ενός Hub

1. Προσθέστε την υπηρεσία του Hub στο `docker-compose.yml` του αποθετηρίου. Η ετικέτα `rediacc.install_as=systemd` την εκτελεί ως υπηρεσία του host, κάτι που απαιτούν οι daemon ανά χρήστη:

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   Κάθε διαδρομή χρειάζεται τον δικό της router του Traefik που δείχνει στη θύρα του Hub, 7112.

2. Βάλτε τις ρυθμίσεις OAuth2 και τη `HUB_DOMAIN` στο `hub/.env` (δείτε [Hub OAuth](/el/docs/hub-oauth)). Ορίστε εκεί και τη `HUB_ALLOWED_GROUPS` με τις ομάδες των οποίων τα μέλη επιτρέπεται να συνδεθούν, χωρισμένες με κόμμα: χωρίς αυτήν το Hub απορρίπτει κάθε σύνδεση.
3. Ξεκινήστε το αποθετήριο μία φορά με `rdc repo up`. Έπειτα εγκαταστήστε την υπηρεσία του host στο μηχάνημα, ως root. Εκτελέστε την εντολή στον φάκελο του αρχείου compose, επειδή από εκεί διαβάζει τις ρυθμίσεις του αποθετηρίου:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   Το `sudo env` παίρνει μαζί του τις ρυθμίσεις που έχει ήδη το shell, επειδή το `sudo` από μόνο του τις απορρίπτει. Όταν λείπει μια ρύθμιση χωρίς την οποία το Hub δεν μπορεί να ξεκινήσει, η εντολή την κατονομάζει και δεν γράφει τίποτα. Διαφορετικά ξεκινά και το Hub.

## Εντολές

| Εντολή | Σκοπός |
|---|---|
| `sudo renet hub install <compose-file>` | Δημιουργία της υπηρεσίας του host για τις υπηρεσίες `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Αφαίρεση της υπηρεσίας. Τα data-root των χρηστών διατηρούνται. |
| `sudo renet hub gc <workspace-dir>` | Αφαίρεση εγκαταλελειμμένων data-root ανά χρήστη (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Κατάσταση όλων των κοντέινερ σε JSON |
| `sudo renet hub stop <username>` | Διακοπή του κοντέινερ ενός χρήστη |
| `sudo renet hub signout <username>` | Άμεσος τερματισμός της σύνδεσης ενός χρήστη. Με `--all` στη θέση του ονόματος χρήστη τερματίζονται όλες οι συνδέσεις. |

## Flags εκκίνησης

| Flag | Προεπιλογή | Σημασία |
|---|---|---|
| `--idle-timeout` | `30m` | Αφαίρεση των κοντέινερ που αδρανούν περισσότερο από αυτό. Ο χώρος εργασίας και ο προσωπικός φάκελός τους παραμένουν. |
| `--max-containers` | `30` | Μέγιστο πλήθος ταυτόχρονων κοντέινερ |
| `--checkpoint` | ανενεργό | Δεν έχει καμία επίδραση σε αυτή την έκδοση: ένα αδρανές κοντέινερ αφαιρείται και ο χώρος εργασίας του παραμένει |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Εικόνα που χρησιμοποιείται όταν καμία ετικέτα δεν ορίζει άλλη |
| `--port` | `7112` | Θύρα ακρόασης του Hub |

## Σχετικά

- [Διαμόρφωση του Hub](/el/docs/hub-configuration): πρότυπα, όρια, hook και λειτουργίες
- [Hub OAuth](/el/docs/hub-oauth): ρύθμιση παρόχου
- [Λειτουργία του Hub](/el/docs/hub-operations): πίνακας ελέγχου, αρχείο ελέγχου και καθαρισμός
- [Δικτύωση](/el/docs/networking)
- [Περιβάλλοντα ανάπτυξης κώδικα](/el/docs/development-environments)
