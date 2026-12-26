---
title: "Συμπλέγματα Kubernetes"
description: "Δηλώστε, δημιουργήστε, κλιμακώστε, δημιουργήστε στιγμιότυπα και καταργήστε συμπλέγματα με το rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: el
sourceHash: "cb5828c9e951fc17"
---

# Συμπλέγματα Kubernetes

Ένα σύμπλεγμα είναι ένα ονοματισμένο σύνολο από ομάδες κόμβων (node pools) σε ιδιωτικό δίκτυο. Πρώτα δηλώνεται στη διαμόρφωση και κατόπιν δημιουργείται. Η σελίδα αυτή καλύπτει τις εντολές του κύκλου ζωής. Για το μοντέλο και τα fork, δείτε το [Kubernetes](/el/docs/kubernetes).

## Δημιουργία συμπλέγματος

1. Δηλώστε το σύμπλεγμα και τις ομάδες κόμβων του. Δεν δημιουργείται ακόμη τίποτα:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Η περιγραφή μιας ομάδας κόμβων είναι `name:role:count[:size]`. Οι ρόλοι είναι `ceph`, `k8s-server`, `k8s-agent` και `hyperconverged`. Ένα σύμπλεγμα έχει έναν διακομιστή ελέγχου: αν έχουν δηλωθεί περισσότεροι, εγκαθίσταται μόνο ο πρώτος. Οι υπερσυγκλίνοντες (hyperconverged) κόμβοι εκτελούν μαζί τον αποθηκευτικό χώρο και το Kubernetes, και πρέπει να τους επιλέξετε ρητά, επειδή τα δύο ανταγωνίζονται για τη μνήμη.

2. Δημιουργήστε τα μηχανήματα, εγκαταστήστε τον πράκτορα Rediacc σε καθένα και εγκαταστήστε τα στοιχεία, πρώτα το Ceph:

   ```bash
   rdc cluster create prod
   ```

Οι πάροχοι cloud δημιουργούν τα μηχανήματα μέσω του OpenTofu, όπως κάνει το `rdc machine provision`. Το `--provider kvm` δημιουργεί ένα τοπικό δοκιμαστικό σύμπλεγμα (δείτε τα [Πειραματικά VM](/el/docs/experimental-vms)).

## Έλεγχος και αλλαγή συμπλέγματος

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Οι ομάδες `k8s-agent` κλιμακώνονται επί τόπου. Η επέκταση μιας ομάδας με αυτόν τον τρόπο λειτουργεί προς το παρόν μόνο με `--provider kvm`. Σε πάροχο cloud, δημιουργήστε πρώτα το μηχάνημα και προσθέστε το με `rdc cluster join`. Η επέκταση μιας ομάδας `ceph` γίνεται απευθείας με το cephadm.

## Λήψη kubeconfig

```bash
rdc cluster kubeconfig prod
```

Το kubeconfig λαμβάνεται μέσω SSH όταν ζητηθεί και αποθηκεύεται τοπικά στην προσωρινή μνήμη με δικαιώματα μόνο για τον κάτοχο. Δεν αποθηκεύεται ποτέ στο αρχείο διαμόρφωσης.

## Στιγμιότυπο συμπλέγματος

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Το στιγμιότυπο καλύπτει την ίδια στιγμή κάθε datastore που στηρίζεται σε Ceph και δεν σταματά τίποτα. Είναι συνεπές ως προς την κατάρρευση (crash-consistent): αν μια συγκεκριμένη εγγραφή πρέπει να περιληφθεί, συγχρονίστε την πρώτα. Τα datastore στο τοπικό backend αναφέρονται ως εκτός του στιγμιοτύπου.

## Σχετικά

- [Kubernetes](/el/docs/kubernetes)
- [Πλατφόρμα Kubernetes](/el/docs/kubernetes-platform)
- [Ρύθμιση μηχανήματος](/el/docs/setup)
