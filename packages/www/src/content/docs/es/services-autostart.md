---
title: Inicio automático en el arranque
description: "Monta los repositorios e inicia sus servicios automáticamente cuando arranca una máquina."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: es
sourceHash: "fb5985e3fa2c7bbb"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Inicio automático en el arranque

Sin el inicio automático, los repositorios deben montarse e iniciarse a mano tras reiniciar una máquina. Con el inicio automático activado, la máquina monta el repositorio, inicia su daemon de Docker y ejecuta `up()` en el arranque. Al apagar, ejecuta `down()`, detiene los daemons y cierra los volúmenes cifrados.

Activar el inicio automático guarda un archivo de clave del repositorio en el disco de la máquina. Cualquiera con acceso root a la máquina puede entonces montar el repositorio sin la frase de contraseña. Sopesa eso antes frente al modelo de amenazas.

## Activar y desactivar

```bash
rdc repo admin autostart enable my-app    # asks for the repository passphrase
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

La frase de contraseña sigue funcionando mientras el inicio automático está activado. Desactivarlo elimina la clave guardada.

## Tras una transferencia entre máquinas

Tras `repo push`, `repo pull` o una migración, el archivo de clave de la máquina nueva ya no coincide. Cuando el inicio automático está activado, `rdc repo up` lo detecta y regenera el archivo de clave, imprimiendo `Refreshing keyfile credential for <guid>`. La frase de contraseña nunca cambia. Cuando el inicio automático está desactivado, la comprobación se omite, y un fallo no bloquea el despliegue.

## Recuperación tras el arranque

Un reconciliador periódico recupera los repositorios que caen después del arranque. Consulta [Inicio automático y recuperación](/es/docs/autostart-recovery).

## Relacionado

- [Servicios](/es/docs/services)
- [Inicio automático y recuperación](/es/docs/autostart-recovery)
- [Repositorios](/es/docs/repositories)
