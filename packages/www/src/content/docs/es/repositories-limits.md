---
title: Límites de recursos de los repositorios
description: "Limita la memoria, la CPU, la E/S de disco y el número de procesos de un repositorio, y dale un volumen en RAM."
category: Guides
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: es
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Límites de recursos de los repositorios

Un repositorio no tiene por defecto ningún límite de memoria, CPU ni E/S, así que un repositorio muy activo puede quitar recursos al host y a todos los demás repositorios que haya en él. Un límite acota el repositorio en conjunto: sus contenedores, los `up()` y `down()` de su Rediaccfile y su volumen en RAM.

## Definir límites

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Opción | Significado |
|---|---|
| `--memory-max` | Tope de memoria (`10G`). Al llegar al tope, se mata por OOM uno de los contenedores del repositorio y ninguno de fuera de él |
| `--memory-high` | Punto de estrangulamiento por debajo del tope, a partir del cual la memoria se recupera con más insistencia |
| `--cpu-max` | Tope de CPU en núcleos (`4`, `2.5`) o como porcentaje (`250%`) |
| `--io-max` | Tope de disco: cualquier subconjunto de `rbps=`, `wbps=` (bytes por segundo), `riops=`, `wiops=` (operaciones por segundo) |
| `--pids-max` | Tope de procesos |
| `--ram-volume` | Tamaño del volumen en RAM (ver abajo) |
| `--clear-limits` | Elimina todos los límites y el volumen en RAM |
| `--force` | Permite un tope de memoria inferior al uso actual del repositorio |

- El valor `max` elimina un solo límite, por ejemplo `--memory-max max` o `--io-max wbps=max`.
- Un cambio se aplica al repositorio en ejecución sin reiniciar.
- Cuando se alcanza el tope, solo se mata el contenedor que tiene el proceso más grande. Los demás contenedores y todos los demás repositorios siguen en marcha.
- `rdc machine status` muestra el uso de memoria frente al tope, las muertes por OOM y el volumen en RAM, y nombra todos los repositorios sin tope de memoria.

## Quién puede cambiar los límites

Los contenedores, el Rediaccfile y las sesiones de terminal del repositorio no pueden leer ni cambiar sus límites. Un agente de IA que cambie los límites de un repositorio grand necesita `REDIACC_ALLOW_GRAND_REPO`, igual que para una concesión de ruta. Un fork no necesita nada.

Un fork hereda los límites y el volumen en RAM de su original, así que un fork de un repositorio con límites nunca se ejecuta sin ellos.

## Volumen en RAM

`--ram-volume 8G` da al repositorio un disco en RAM en `.ram` dentro de su montaje. Los contenedores enlazan una ruta dentro de él como cualquier ruta del repositorio, por ejemplo `./.ram/data:/var/lib/data`.

Sus páginas cuentan para el tope de memoria, así que el tope debe ser al menos 1 GB mayor que el tamaño del volumen. `--memory-max 10G --ram-volume 8G` se acepta, y `--memory-max 8G --ram-volume 8G` se rechaza.

| Evento | Qué se pierde |
|---|---|
| `repo down --unmount`, reinicio planificado | Lo que `down()` no guarde |
| Caída, corte de corriente, reinicio no planificado | Todo desde el último `down()` |
| Copia de seguridad o fork | El volumen no forma parte de la imagen. El `up()` de un fork restaura desde el último guardado del original |

Mientras el volumen está montado, `up()` y `down()` reciben `REDIACC_RAM_DIR`. El patrón: en `up()`, restaura los datos guardados en `$REDIACC_RAM_DIR` solo cuando falta `$REDIACC_RAM_DIR/.restored`, y después crea esa marca. En `down()`, detén los servicios y después copia los datos a un directorio de guardado en el repositorio.

## Salida de red de un fork

`--egress <policy>` define a qué puede llegar un fork en la red: `none`, `registry`, `open` o una lista de hosts separados por comas. Las imágenes de un fork las descarga su propio demonio de Docker, de registros de contenedores conocidos, con cualquier política salvo `none`. `--egress-shells bound|exempt` elige si los shells de terminal y de VS Code siguen esa política.

Un fork al que nadie ha dado una política tiene `registry`: el propio fork no llega a nada exterior, y solo su demonio de Docker descarga imágenes. Para permitir que el fork llame al exterior, indica las direcciones que necesita: `rdc repo policy set orders:test --egress api.example.com`. Un programa del fork que consulte un registro por sí mismo necesita también ahí el host de ese registro. Un fork puede seguir resolviendo nombres a través de los servidores de nombres de su máquina, y puede leer las métricas de la máquina con un token. `--egress none` también pone fin a la resolución de nombres.

Un fork contiene los datos y las contraseñas reales de la aplicación, así que importa quién puede abrir su red:

| Qué | Una persona en un terminal | Un agente de IA, un script |
|---|---|---|
| Nombres sueltos y direcciones sueltas para los contenedores | Sí | Sí, hasta 16, salvo que una persona haya definido `none` |
| Todo Internet (`open`) o un rango como `10.0.0.0/8` | Sí | No |
| Internet para su propio terminal (`--egress-shells exempt`) | Sí | Sí |
| Dejar que funcionen los servicios de correo, las tareas programadas y los workers (`--workers run`) | Sí | No |
| Cerrar la red, retener los workers | Sí | Sí |

Un agente también puede indicar la dirección de un servicio de correo real. `rdc repo policy get orders:test` y `rdc machine status <machine>` muestran quién indicó qué dirección, y cuándo.

Un nombre debe ser el de un solo host: `com`, `github.io` o `127.1` se le rechazan a un agente. Un nombre dado por un agente abre como máximo 32 direcciones públicas, y se vuelve a resolver cada pocos minutos. La política funciona por dirección. Un nombre situado detrás de un frontal compartido, como una CDN, abre también los demás sitios que hay allí.

Un fork tampoco llega al resto de su propia máquina: ni a otro repositorio, ni al router, ni a un servidor de correo del host. Una aplicación que llama a su propio nombre público, por ejemplo una página de inicio de sesión en `auth-test.example.com`, necesita ese nombre en la política. Si el nombre lleva a esta máquina y lo dio un agente, solo se abren los puertos 80 y 443. Una máquina situada detrás de un router propio (NAT) no conoce su dirección pública, así que allí se abren todos los puertos de esa dirección. El fork puede entonces usar todo lo que cualquier aplicación de esta máquina ofrece al público en la web, incluida la aplicación real.

La política cubre los contenedores. El terminal del fork tiene un ajuste propio: `--egress-shells bound`, que es el predeterminado, lo mantiene bajo la misma política. Déjalo así cuando un agente de IA trabaje en el fork.

Un contenedor de un fork usa `--network host` o `none`. Las demás redes de Docker se rechazan mientras su red esté limitada.

## Los workers de un fork

Un fork retiene los servicios que envían correo, ejecutan tareas programadas o procesan una cola. `renet compose up` los deja fuera, y Docker rechaza cualquier otra forma de arrancar uno. Si un `up()` necesita uno de ellos, por ejemplo con `renet compose exec worker`, falla y nombra el servicio. Un comando propio sí se ejecuta en la imagen de un worker, como una migración: `renet compose run worker bin/migrate`. Un servicio se reconoce de dos maneras:

- Tiene la etiqueta `rediacc.park`.
- Su nombre contiene una de estas como palabra completa: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. También cuenta un plural o un número detrás de la palabra, como en `mail-worker-2` o `webhooks`. Lo mismo vale para `mail` seguido de otra palabra, como en `mail-sender`. Una parte de una palabra no cuenta: `micronaut` sigue funcionando.

Un servicio que no se reconoce no se retiene, aunque envíe correo por sí mismo. Ponle la etiqueta `rediacc.park` para señalarlo. Al revés, un servicio que solo tiene el nombre de un worker, como un intermediario de mensajes llamado `queue`, necesita la etiqueta `rediacc.park: none` para arrancar.

`rdc repo policy set orders:test --workers run` deja que funcionen en ese único fork a partir de su siguiente arranque, y `--workers held` los vuelve a retener. Su red sigue como dice su política, así que un servicio de correo que funcione bajo `registry` sigue sin llegar a ningún servidor de correo. Solo una persona en un terminal puede ordenar `run`. El comando rechaza a un agente de IA, a un script y `--yes`.

En un clúster de Kubernetes, el siguiente arranque reanuda los CronJobs y los workers que Rediacc había detenido. Un CronJob que otra persona había suspendido sigue suspendido, y el comando lo nombra. La política de red de un fork no cubre un clúster: `--egress` no tiene ningún efecto sobre sus pods.

| Qué le ocurre al fork | Su política de red y sus workers |
|---|---|
| Se vuelve a hacer un fork de él, o se envía con push a otra máquina | La copia nueva empieza con `registry` y `held` |
| Se mueve con `rdc repo migrate` | Ambos van con él. Cuando ninguna persona ordena el traslado, los workers siguen retenidos y una red abierta no lo acompaña. Si una persona ha definido uno de los dos en cada una de las dos máquinas, cuenta el ajuste más restrictivo |
| Se promociona | La aplicación es un original y ejecuta sus workers. Sus datos antiguos pasan a ser un fork con `registry` y `held` |

## Forks creados con una versión anterior

Un fork creado con una versión anterior todavía no tiene ninguna política, y puede que alguien trabaje con él todos los días. Cuando se actualiza una máquina, cada fork se examina una vez:

| El fork en ese momento | Qué ocurre |
|---|---|
| Está en ejecución | Se queda como está: abierto, con sus workers |
| Lo detuvo una caída o un reinicio, y tiene arranque automático | Lo mismo |
| Está detenido | Recibe `registry` y `held` en su siguiente arranque, que indica que antes estaba abierto |
| Está detenido, y su propia licencia o su registro en la máquina dice que es una aplicación | Nada, salvo que su imagen muestre que se copió de la aplicación. `rdc` lo nombra, y pregunta en su siguiente arranque en un terminal |

Una máquina que se reinicia no examina nada. Un fork que arranca por sí solo se ejecuta como antes hasta que `rdc` vuelve a trabajar con esa máquina.

Hasta que una persona decida sobre un fork así, `rdc machine status` y `rdc repo list` lo nombran. Decide sobre él una vez:

- `rdc repo policy set orders:test --egress open --workers run` lo mantiene abierto.
- `rdc repo policy set orders:test --egress registry --workers held` lo sella.

## Fork o aplicación restaurada

De un repositorio creado con `rdc repo fork` se sabe que es un fork. Una copia de seguridad tiene el mismo aspecto tanto si se convierte en una copia como en la propia aplicación. Una copia empieza limitada, como un fork, y la copia de seguridad de un fork siempre se convierte en una. Para la copia de seguridad de una aplicación, `rdc backup restore` mira primero si la aplicación sigue en su máquina:

| La aplicación | En un terminal | En un script |
|---|---|---|
| Sigue en su máquina | Se pregunta. Intro significa una copia | Una copia, para que nada envíe su correo dos veces |
| Ya no está en ella | Se pregunta. Intro significa la propia aplicación | La propia aplicación |
| Está en una máquina que no responde | Se pregunta. Intro significa la propia aplicación | La propia aplicación, con un aviso |

`--lineage fork` o `--lineage original` lo dice de antemano. Cuando la máquina no responde, la consola web pide esa elección, y un agente de IA es rechazado. Un agente de IA solo puede decir `fork`. La propia aplicación arranca con la red abierta y con todos sus workers.

Un repositorio que se restauró o se subió antes a un tag de una aplicación existente, como `orders:old`, puede ser cualquiera de las dos cosas. Hasta que alguien diga qué es, conserva su red y sus workers, y cada arranque muestra un aviso. Dilo una vez:

- `rdc repo policy set orders:old --lineage original` para una aplicación real.
- `rdc repo policy set orders:old --lineage fork` para una copia.

Solo una persona en un terminal puede decirlo. El comando rechaza a un agente de IA, a un script y `--yes`, y en ese caso no cambia nada. Declararlo una copia permite además que los agentes de IA lo cambien o lo eliminen como cualquier otro fork, por eso el comando pregunta antes de hacerlo.

Antes de eso, una persona también puede limitar su red con `--egress`. Lo que se definió para un fork sigue en vigor cuando una máquina pierde el registro que tenía de él: un fork que retenía sus workers los sigue reteniendo.

`rdc machine status <machine>` muestra la política de cada fork, si sus workers funcionan, y quién lo dijo y cuándo. Nombra todos los repositorios que todavía esperan una respuesta. Estas reglas rigen para lo que se ordena a través de `rdc`. Quien es root en la máquina no está sujeto a ellas, así que el acceso root corresponde solo a las personas que pueden decidir esto.

## Relacionado

- [Repositorios](/es/docs/repositories)
- [Almacenamiento y tamaño](/es/docs/repositories-storage)
- [Servicios](/es/docs/services)
