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
sourceHash: "93eb3b20ceede45c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Instantáneas de copia de seguridad

Una instantánea es una copia completa y cifrada de un repositorio en un momento dado. Los datos que el almacén de copias ya tiene nunca se suben dos veces. Las propiedades siguientes se derivan de eso.

## Propiedades

- **Solo los cambios cuestan algo.** La primera ejecución sube todos los datos escritos. Las siguientes suben solo los datos que cambiaron y que el almacén aún no tiene.
- **Los datos idénticos se guardan una sola vez.** Las instantáneas comparten sus datos sin cambios, y también un repositorio y sus [forks](/es/docs/tutorial-forking).
- **Las restauraciones no se ralentizan con la antigüedad.** Cada instantánea se restaura directamente, sin reproducir una cadena de incrementos. El espacio que nunca se escribió sigue vacío, así que una restauración ocupa solo el disco que necesitan los datos.
- **Cada instantánea es independiente.** No hace falta conservar ninguna copia completa, y ningún incremento roto invalida los posteriores.
- **La verificación comprueba cada fragmento guardado contra su suma de verificación.** Consulta [Verificar y reparar](/es/docs/backup-restore-verify).
- **Una ejecución interrumpida se reanuda.** Los datos que ya llegaron no se vuelven a enviar.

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
| `--accept-identity-change` | Toma la imagen como nueva línea base tras un cambio de la identidad de cifrado del repositorio o una reducción del repositorio. Una ejecución programada nunca lo lleva |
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
