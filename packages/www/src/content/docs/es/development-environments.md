---
title: Entornos de desarrollo que arrancan en segundos
description: Haz un fork de un repositorio de producción para obtener un entorno de desarrollo aislado y desechable en segundos, con los mismos datos y servicios.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: es
sourceHash: "18f994c9e44e7db7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Entornos de desarrollo que arrancan en segundos

Los entornos de staging se alejan de producción por cambios manuales, versiones que no coinciden y datos obsoletos. Un [fork](/es/docs/repositories) lo evita: es una copia de un repositorio que comparte con su origen los datos sin cambios, de modo que el entorno arranca en segundos a partir de los datos reales y de las definiciones de servicio reales, y apenas ocupa disco adicional hasta que diverge.

> Esta página describe un caso de uso, no un caso de éxito de un cliente.

## Qué le da un fork a un desarrollador

- **Paridad con producción.** El fork tiene los archivos, las bases de datos y las definiciones de compose del original en el momento de bifurcar.
- **Velocidad.** Hacer un fork tarda más o menos lo mismo en un repositorio de 1 GB que en uno de 100 GB. `--up` monta e inicia los servicios en el mismo paso.
- **Aislamiento.** El fork tiene su propio daemon de Docker y sus propias direcciones privadas. Lo que se haga en él no puede tocar el original.
- **Bajo coste.** Los bloques compartidos se guardan una sola vez, así que solo ocupan espacio los cambios.
- **Credenciales seguras.** Los [secretos del repositorio](/es/docs/repositories-secrets) no se copian a los forks, de modo que una copia de desarrollo no puede actuar como el principal de producción frente a servicios externos.

Las credenciales escritas en archivos dentro del repositorio se copian con los datos. Consulta [Lo que Rediacc no aísla](/es/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Crear y descartar un entorno

1. Haz un fork del repositorio e inícialo:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Lee las rutas del proxy en la salida, o ejecuta `rdc machine status server-1 --containers`. Las rutas del fork cuelgan del subdominio del original, por ejemplo `api-fork-feature-x.my-app.server-1.example.com`.
3. Trabaja en el fork. `rdc repo diff my-app:feature-x` muestra qué archivos cambiaron.
4. Elimínalo cuando termines:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Los mismos comandos se pueden ejecutar desde un script o un trabajo de CI, ya que `rdc` es una herramienta de línea de comandos. Añade `--no-wait` a `--up` cuando el siguiente paso no necesite los servicios listos.

## Conservar un estado que merece la pena

Un fork que resulta útil se puede congelar en un commit con nombre y volver a obtener más adelante. Consulta [Ramificación al estilo git](/es/docs/repo-branching).

## Relacionado

- [Repositorios](/es/docs/repositories)
- [Ramificación al estilo git](/es/docs/repo-branching)
- [rdc repo diff](/es/docs/repo-diff)
- [Recuperación con viaje en el tiempo](/es/docs/time-travel-recovery)
- [Actualizaciones sin riesgo](/es/docs/risk-free-upgrades)
