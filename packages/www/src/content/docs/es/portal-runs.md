---
title: Ejecuciones del portal
description: La página Ejecuciones, con todos los comandos que se han lanzado en las máquinas de la organización, los chips de filtro, la barra de pasos y el enlace a los detalles de cada ejecución.
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: es
sourceHash: "b93a538922a4ffca"
sourceCommit: "d86b56316d33410a7b2c8044bcf09199594ab3aa"
---

# Ejecuciones del portal

Ejecuciones es el historial de comandos que se encuentra en **/account/console/runs**. Cada comando que lanza el ejecutor de la organización deja una fila, así que la página no necesita que se indique ninguna máquina. Una ejecución fallida y otra que terminó al instante aparecen en la lista igual que las demás.

## Chips de filtro

Cuatro chips acotan la lista. Siempre hay uno activo, y al cambiarlo la lista vuelve a empezar por la ejecución más reciente:

- El primer chip muestra las ejecuciones que ha iniciado el usuario con la sesión abierta. Está seleccionado al entrar.
- **Equipo** muestra las ejecuciones del equipo del usuario.
- **En curso** muestra las ejecuciones que siguen en marcha.
- **Fallidas** muestra las ejecuciones que acabaron en error.

El cuadro de texto situado sobre la tabla filtra las filas cargadas por comando, máquina o repositorio.

## La lista de ejecuciones

Las filas llegan de la más reciente a la más antigua, de 25, 50 o 100 por página, y se recorren con **Anterior** y **Siguiente**. La página no muestra un total, porque contar todas las ejecuciones de la organización costaría más de lo que aporta la lista. La página actual se vuelve a leer cada pocos segundos, de modo que una fila en curso sigue al ejecutor sin recargar.

Cada fila muestra:

- **Comando**, la ruta del comando, por ejemplo una ejecución de `repo up`.
- **Máquina**, en la que se ejecutó, vacía si la ejecución no indicó ninguna.
- **Estado**, como una insignia: En curso, Desacoplada, Correcta, Advertencias, Fallida, Cancelada o Perdida. Perdida significa que el ejecutor dejó de informar de la ejecución, así que se desconoce su resultado.
- **Iniciado**, como tiempo relativo.
- **Pasos**, una barra apilada para una ejecución que informó de pasos cronometrados. Al abrirla, enumera los pasos de más lento a más rápido.
- **Detalles del trabajo**, un enlace a la [página propia de la ejecución](/es/docs/portal-run-detail).

Cuando ninguna ejecución coincide con el chip y el texto, la tabla lo dice en lugar de mostrar filas. Las ejecuciones se conservan 30 días y después se eliminan, por lo que el historial más antiguo no aparece.
