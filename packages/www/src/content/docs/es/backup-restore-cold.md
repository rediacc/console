---
title: Instantáneas en frío
description: Detén un repositorio durante la congelación para que la imagen guardada sea coherente con la aplicación, y qué rechaza una ejecución en frío.
category: Guides
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: es
sourceHash: "2836918c2216fdac"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Instantáneas en frío

Una instantánea en caliente es coherente ante fallos: el estado tras un corte de corriente, sin tiempo de inactividad. La mayoría de las bases de datos y colas se recuperan a partir de ella. Una instantánea en frío detiene los contenedores del repositorio antes de la congelación, de modo que la aplicación abre la imagen sin tener que recuperarse primero. El modo en frío cambia una breve interrupción por esa garantía.

```bash
rdc backup snapshot my-app --cold
```

## Qué hace una ejecución en frío

Para cada repositorio seleccionado:

1. Detiene sus contenedores mediante el hook `down()` del Rediaccfile.
2. Vuelca el repositorio a disco.
3. Confirma que los contenedores se detuvieron.
4. Toma una copia instantánea del repositorio en ese momento.
5. Vuelve a iniciar los contenedores.

La subida empieza solo cuando todos los repositorios han vuelto a estar en marcha. La interrupción es la parada y el arranque, y no crece con el tamaño del repositorio, porque la copia tarda lo mismo sea cual sea el tamaño. Un repositorio sin contenedores en ejecución se captura sin interrupción.

Parada y arranque típicos por repositorio: 5-15 s para uno pequeño, 20-45 s para una aplicación web con caché, 60-120 s para una base de datos con colas y correo. Los repositorios se reinician de forma simultánea, así que el tiempo total de la ejecución depende del host.

## Qué rechaza una ejecución en frío

Una ejecución en frío nunca se degrada en silencio a caliente.

- **Contenedores que no se detuvieron.** Se rechaza el repositorio. No poder confirmarlo cuenta como no detenido.
- **Una licencia ilegible.** Ese repositorio se omite sin detenerlo. Si ninguna es legible, la ejecución se rechaza antes de detener nada.
- **Una segunda ejecución en frío en el mismo datastore.** Un bloqueo ocupado la rechaza de plano.

Si una ejecución se interrumpe mientras los contenedores están detenidos, se vuelven a iniciar antes de salir, y la recuperación de la máquina los reinicia si la ejecución ya no existe.

## Comprobar el resultado

Si `up()` falla después de la instantánea, los contenedores se reinician directamente y un vigilante sigue reintentando hasta que estén en marcha, sea cual sea su política de reinicio.

1. Ejecuta `rdc machine status <machine> --containers` y compáralo con el conjunto esperado.
2. Lee la última línea del registro de la ejecución, `Cold backup: post-snapshot restart summary`. Un `failed_repos` no vacío nombra los repositorios que hay que revisar.

## Programaciones que se solapan

Una ejecución que supera su intervalo de programación no pone en cola otra. Las activaciones del temporizador durante la ejecución se descartan, sin alarma ni recuperación posterior, y `Persistent=true` no las reproduce. Comprueba `systemctl show <unit> -p ActiveEnterTimestamp` en un servicio que lleva activándose más de lo esperado. Para ejecutar todos los ciclos, usa `OnUnitInactiveSec` en lugar de `OnCalendar`, que inicia cada ejecución cuando termina la anterior y deja que la hora del día se desplace.

## Elegir entre caliente y frío

| | Caliente | Frío |
|---|-----|------|
| Coherencia | Coherente ante fallos | Coherente con la aplicación |
| Tiempo de inactividad | Ninguno | Parada y arranque por repositorio |
| Frecuencia | Cada hora o más a menudo | Diaria o semanal |

Ambos escriben en el mismo almacén de fragmentos, y los datos que ambos contienen se guardan una sola vez. Un repositorio puede tener una estrategia en caliente cada hora y otra en frío cada semana. Las estrategias se describen en [Copias de seguridad programadas](/es/docs/backup-restore-schedules).

## Relacionado

- [Instantáneas de copia de seguridad](/es/docs/backup-restore-snapshots)
- [Inicio automático y recuperación](/es/docs/autostart-recovery)
