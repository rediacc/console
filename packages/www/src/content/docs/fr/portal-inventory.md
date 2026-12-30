---
title: Inventaire du portail
description: "Voir d'un coup d'œil si chaque serveur va bien : une carte d'état par machine, et l'usage du stockage de sauvegarde, des machines et des crédits IA."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: fr
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Inventaire du portail

L'inventaire est la page d'accueil du portail, à l'adresse **/account/dashboard**. Il répond d'un coup d'œil à deux questions : quelle part du forfait est utilisée, et chaque machine est-elle en bonne santé.

## Bande d'utilisation

La bande au-dessus des cartes contient trois tuiles, dans cet ordre :

- **Stockage de sauvegarde** affiche l'espace de sauvegarde hébergé utilisé par rapport au quota du forfait. Lorsque des machines signalent des sauvegardes échouées au cours des dernières 24 heures, la tuile ajoute leur nombre et combien de machines ont répondu.
- **Machines** affiche les machines qui comptent par rapport au nombre que le forfait couvre, et combien sont nouvelles. Une nouvelle machine compte après 7 jours.
- **Crédits IA** affiche les crédits restants, ou `Avec votre propre fournisseur` lorsque l'organisation utilise son propre fournisseur de modèles.

Chaque tuile se remplit dès que sa réponse arrive, de sorte qu'une réponse lente ne bloque jamais les autres.

## Cartes machine

Sous la bande, chaque machine de la configuration déverrouillée a sa carte. Une carte de machine en ligne affiche :

- Les jauges **Datastore**, **Mémoire** et **Conteneurs**.
- Le système d'exploitation, le nombre de vCPU et la durée de fonctionnement.
- Les dépôts regroupés par état : en marche, montés ou arrêtés.
- **Sauvegardes** : le nombre de dépôts sauvegardés et vérifiés, l'ancienneté de la dernière exécution et un avertissement lorsqu'un dépôt en marche n'a pas de sauvegarde.
- Des pastilles pour les certificats et leur prochaine expiration, le dernier scrub du stockage et les licences valides.

Une machine qui ne répond pas apparaît sous la forme d'une carte « Hors ligne », avec un conseil pour vérifier qu'elle est allumée et joignable. Le bouton d'actualisation d'une carte relit uniquement cette machine. **Voir la machine** ouvre la page propre à la machine.

Les cartes exigent que la configuration soit déverrouillée. Tant qu'elle est verrouillée, la page affiche à la place l'avis de verrouillage. Lorsque le forfait n'inclut pas la console web, la page affiche un lien vers le forfait, et lorsque la configuration déverrouillée ne contient aucune machine, elle l'indique.

## La page d'une machine ou d'un dépôt

Les deux pages commencent par l'état des choses. Les chiffres viennent de la machine elle-même, quelques secondes après l'ouverture de la page.

En dessous se trouvent les actions les plus courantes, comme une copie, une sauvegarde avec test ou un coup d'œil au journal. Cette machine ou ce dépôt est déjà renseigné. Ensuite, la page d'une machine liste ses dépôts et la page d'un dépôt montre ses dernières exécutions. La liste complète des commandes s'ouvre depuis une ligne plus bas.

**Noms sans application** liste les dépôts que les paramètres indiquent pour une machine et que la machine n'a pas. **Retirer le nom** vérifie la machine une nouvelle fois et demande confirmation avant de changer quoi que ce soit.

## Demander plus

Chaque tuile d'utilisation comporte un bouton **Demander plus** pour les administrateurs de l'organisation. Il ouvre une boîte de dialogue où l'on indique la quantité souhaitée et, au choix, une note. L'envoi enregistre la demande, puis la tuile affiche la quantité en attente à la place du bouton. Une seule demande par type reste ouverte à la fois.
