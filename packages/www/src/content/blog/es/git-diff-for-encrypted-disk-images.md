---
title: "Mira qué cambió un agente de IA o un compañero en una aplicación en marcha antes de aceptarlo"
description: "rdc repo diff lista cada archivo que cambió un fork, con la gramática de git status, para que un cambio en una aplicación en marcha pase por revisión antes de llegar a producción."
author: Rediacc
publishedDate: 2026-05-28T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: es
audience: "Equipos que dejan que agentes de IA o compañeros modifiquen copias de producción y necesitan revisar el resultado antes de que pase a producción"
readerProblem: "Cuando un agente o un compañero termina de trabajar en una copia de una aplicación en marcha, nadie sabe decir con exactitud qué archivos, ajustes o datos cambiaron."
benefit: "Una lista de archivos al estilo git con todo lo que cambió un fork, con un coste que depende del tamaño del cambio y no del tamaño de la aplicación."
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
sourceHash: "fc0fb91df64386a7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **En resumen.** Los equipos que dejan que un agente de IA o un compañero trabaje en una copia de producción se topan al final con la misma pregunta: ¿qué cambió exactamente? `rdc repo diff` la responde con la lista de archivos que cualquier usuario de git ya sabe leer (A, M, D, R), y su coste depende del cambio, así que una aplicación de 1 GB y otra de 100 GB con las mismas modificaciones tardan lo mismo.

## El problema

Un fork de una aplicación en marcha es el sitio seguro para un cambio arriesgado: un agente de IA prueba un arreglo, un compañero ensaya una actualización, una restauración se aterriza para comprobarla. Lo difícil viene después. Antes de que nada vuelva a producción, alguien tiene que saber qué tocó ese trabajo.

Sin un diff, las opciones son malas. Montar las dos copias y comparar cada archivo a mano, algo que tarda más cuanto más crece la aplicación. Fiarse del resumen del propio agente, que es una afirmación y no una prueba. O saltarse la revisión y promover, que es justo como un "arreglo pequeño" acaba publicando una configuración cambiada que nadie vio.

## Qué cambia

- **Un paso de revisión para la infraestructura en marcha.** El fork es la rama; el diff es la revisión. El conjunto de cambios se ve antes de aceptarlo.
- **Una salida conocida.** Archivos añadidos, modificados, eliminados y renombrados con la gramática de `git status --short`, además de tamaños por archivo y diffs de texto cuando se piden.
- **El coste sigue al cambio.** El comando compara lo que las dos copias no comparten, así que un cambio pequeño en una aplicación grande sigue siendo rápido.
- **Seguro de ejecutar en cualquier sitio.** El diff es de solo lectura y se ejecuta en la máquina que guarda las dos copias.

La [referencia de repo diff](/es/docs/repo-diff) recoge todas las opciones.

## Cómo se ve

Un agente hizo un fork de la aplicación `orders`, aplicó un arreglo en el fork y se detuvo. La revisión empieza con un solo comando:

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

Para el propio agente, el mismo resultado en JSON, de modo que pueda informar de su conjunto de cambios antes de pedir aprobación:

```bash
rdc repo diff orders:fix-checkout -o json
```

Otras vistas sirven para la misma revisión:

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### Revisión de agentes

Un agente que enseña su diff antes de promover es un agente al que un equipo puede dejar acercarse a producción. El radio de impacto se puede inspeccionar, no hay que creérselo. Quien revisa lee la lista, abre los diffs de texto que importan y aprueba o elimina el fork.

### Ensayo de recuperación

El mismo comando comprueba una restauración sin tocar producción. Restaura una copia de seguridad en una copia aparte y luego compárala con la aplicación en vivo. La lista muestra si la restauración recuperó el conjunto de archivos esperado y qué se ha desviado desde la copia de seguridad. Para una comprobación programada de que una copia de seguridad se puede restaurar, `rdc backup verify orders --restore-test` hace el viaje completo y elimina la copia ([verificar copias de seguridad](/es/docs/backup-restore-verify)).

## Pruebas

- **El tamaño no marca el tiempo.** El coste depende del número de bloques modificados, así que un repositorio de 1 GB y otro de 100 GB con las mismas modificaciones tardan lo mismo ([referencia de repo diff](/es/docs/repo-diff)).
- **Un archivo en un repositorio de 1 GB.** La salida de arriba procede de una ejecución real sobre un repositorio de prueba de 1 GB (aquí renombrado `orders`) con un único archivo editado. El diff informó exactamente de ese archivo.
- **Preciso por defecto.** Cada archivo marcado como cambiado se confirma comparando su contenido en ambos lados. `--fast` se salta esa confirmación cuando la velocidad importa más que algún falso positivo ocasional.

## Límites

- **Solo copias relacionadas.** Los dos lados deben compartir un ancestro, como un fork y su padre. No se pueden comparar dos repositorios sin relación, igual que un `git diff` entre historiales sin relación apenas significa nada.
- **Solo diffs de texto.** `--content` muestra un diff unificado para archivos de texto. Los archivos binarios informan `Binary files differ`.
- **Los renombrados siguen la identidad del archivo.** Un archivo que se elimina y se vuelve a crear con otro nombre aparece como una eliminación y una adición, no como un renombrado.
- **Muchos cambios lo ralentizan.** Un sistema de archivos que ha sufrido muchas escrituras aleatorias tarda más en recorrerse, segundos en lugar de milisegundos, aunque hayan cambiado pocos bytes. Aun así, sigue sin depender del tamaño de la aplicación.

## Siguiente paso

Haz un fork de una aplicación, cambia un archivo y ejecuta el diff siguiendo la [referencia de repo diff](/es/docs/repo-diff).
