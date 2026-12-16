---
title: Instantáneas de copia de seguridad
description: Cómo funcionan las instantáneas del almacén de fragmentos, cuánto cuestan frente a la cuota y qué no prometen.
category: Guides
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: es
sourceHash: "5855f1495a5b6d85"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Instantáneas de copia de seguridad

Una instantánea corta la imagen del repositorio en celdas de tamaño fijo. Cada celda es un hueco, es decir, nunca se escribió nada en ella, o se guarda bajo una clave que es el SHA-256 de su texto cifrado. Las propiedades siguientes se derivan de eso.

## Propiedades

- **Solo los cambios cuestan algo.** La primera ejecución sube todas las celdas escritas. Las siguientes leen solo las extensiones que cambiaron y suben las celdas que el almacén no tiene.
- **Los datos idénticos se guardan una sola vez.** Las instantáneas que comparten una celda comparten el objeto, y también un repositorio y sus [forks](/es/docs/tutorial-forking).
- **Las restauraciones no se ralentizan con la antigüedad.** Una instantánea se resuelve en una lista completa de celdas que se obtiene directamente. Los huecos siguen siendo huecos, así que una imagen dispersa se restaura dispersa.
- **Cada instantánea es independiente.** No hace falta conservar ninguna copia completa, y ningún incremento roto invalida los posteriores.
- **La verificación es volver a calcular los hashes.** Consulta [Verificar y reparar](/es/docs/backup-restore-verify).
- **Una ejecución interrumpida se reanuda.** Las celdas que ya llegaron no se vuelven a enviar.

## Comandos

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Opción | Efecto |
|--------|--------|
| `--dry-run` | Solo planifica. Sigue necesitando la licencia y un servidor de cuentas |
| `--cold` | Detiene los contenedores durante la congelación. Consulta [Instantáneas en frío](/es/docs/backup-restore-cold). No se puede combinar con `--dry-run` |
| `--reseed` | Desconfía del ancla local y sube el inventario completo. Vuelve a cobrar cuota |
| `--accept-identity-change` | Toma la imagen como nueva línea base tras un cambio de identidad LUKS o una reducción. Una ejecución programada nunca lo lleva |
| `--bwlimit <rate>` | Límite de subida, sin límite por defecto |
| `--read-bwlimit <rate>` | Límite de lectura de la imagen desde el disco (`50M` por defecto, `0` = sin límite) |
| `--parallelism <n>` | Fragmentos subidos a la vez (4 por defecto) |
| `--hash-parallelism <n>` | Procesos de cálculo de hashes (1 por defecto, `0` = uno por CPU, hasta 16) |
| `--cpu-limit <percent>` | Techo de CPU, 1-100 (50 por defecto) |

## Coste

La cuota cuenta los bytes únicos físicos almacenados tras la deduplicación, así que treinta instantáneas de un repositorio que cambia despacio cuestan casi como una. `rdc backup usage` muestra los bytes almacenados frente a la cuota. Los cupos de cada plan están en la [página de precios](/es/pricing). Una máquina con una licencia gratuita no tiene copia alojada, y los comandos de copia de seguridad la rechazan con un mensaje para mejorar el plan.

## Qué no promete una instantánea

- **Un repositorio cada vez.** Dos repositorios dependientes no se capturan como un par coordinado.
- **No es replicación continua.** Se pueden perder las escrituras posteriores a la última instantánea.
- **No es WORM certificado.** Las celdas se escriben solo para crear, la concesión de una máquina no puede borrar, y el borrado ocurre en el servidor según la retención. Eso impide que una máquina comprometida destruya sus copias, pero no es una certificación de cumplimiento.

## Relacionado

- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Destinos de copia de seguridad](/es/docs/backup-destinations)
- [Retención y almacenamiento](/es/docs/backup-restore-retention)
