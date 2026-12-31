---
title: "nginx2root y los RCE de PHP: parchear un servidor de producción en una tarde, primero en un fork"
description: "Dos versiones de seguridad críticas en dos días. De 43 contenedores, 6 estaban realmente expuestos. La actualización arriesgada se ensayó en una copia con datos reales, y producción quedó parcheada esa misma tarde."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - nginx
  - php
  - case-study
featured: true
language: es
audience: "Equipos que ejecutan sus propias aplicaciones web y tienen que parchear rápido cuando sale un CVE crítico"
readerProblem: "Un aviso crítico convierte cada contenedor en una emergencia, y la actualización más arriesgada hay que probarla con datos que nadie se puede permitir romper."
benefit: "Parchear primero los contenedores realmente expuestos y ensayar la actualización arriesgada en una copia completa de producción antes de que producción cambie."
proofSource:
  - packages/www/src/content/blog/en/patching-nginx2root-and-php-fork-first.md
  - packages/www/src/content/docs/en/repositories-storage.md
  - packages/www/src/content/docs/en/tutorial-forking.mdx
sourceHash: "36e9d58066f15650"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **En resumen.** Cuando nginx y PHP publicaron correcciones críticas en la misma semana, un equipo que ejecuta sus propias aplicaciones web se encontró con una lista de 43 contenedores y una sola tarde. Separar lo vulnerable de lo expuesto redujo la emergencia a 6 contenedores, la actualización más arriesgada se ensayó primero en una copia completa de producción y todo quedó parcheado esa misma noche sin perder datos.
>
> - **43 contenedores** revisados en minutos preguntando a cada uno qué ejecuta.
> - **13** tenían una versión antigua. Solo **6** estaban al alcance de un atacante.
> - La actualización más arriesgada, ocho versiones de migraciones de base de datos, se ejecutó primero en una **copia con datos reales**.
> - Un disco que se llenó a mitad de una descarga se amplió en caliente en **3,9 segundos**, con la aplicación atendiendo.

## El problema

El 18 de noviembre, nginx publicó correcciones para **nginx2root** (CVE-2026-123007 y otros cuatro fallos de ejecución remota de código relacionados). El fallo principal está en el control de flujo de HTTP/2, tiene una puntuación de 9,2 según CVSS 4.0 y afecta a nginx desde la 1.9.5 hasta la 1.31.8 con HTTP/2 activado. Los demás necesitan HTTP/3 detrás de un proxy, el proxy de correo o el resolver usado con `mirror`. Ese mismo día apareció una prueba de concepto pública.

El 19 de noviembre, PHP publicó 8.5.13, 8.4.28, 8.3.37 y 8.2.36. Los peores fallos, en la gestión de sesiones y en la caché de zonas horarias, pueden acabar en ejecución de código. Un segundo grupo afecta solo a PHP-FPM.

Dos avisos en dos días en un servidor con muchas aplicaciones es una trampa conocida. Cada contenedor con nginx o PHP parece una emergencia, y la actualización con más riesgo es la que menos tiempo tiene para probarse.

## Qué cambia

- **Priorizar por exposición, no por versión.** Vulnerable significa que el código tiene el fallo. Expuesto significa que un atacante puede llegar a él. Solo los contenedores expuestos son el trabajo de esta noche.
- **Un ensayo con datos reales.** Un fork es una copia completa de una aplicación con sus datos, hecha en segundos y aislada de producción. Una actualización arriesgada se ejecuta primero ahí; producción solo ve pasos que ya han funcionado.
- **Un punto de vuelta atrás antes de cada cambio.** Un fork hecho justo antes de la actualización es el camino de vuelta si la actualización sale mal.

## Cómo se ve

### 1. Preguntar a cada contenedor qué ejecuta

Los tags de las imágenes no dicen qué PHP llevan dentro, y un paquete de distribución puede informar de la misma versión de nginx antes y después de una corrección de seguridad. Así que se preguntó directamente a cada contenedor en marcha, un repositorio cada vez:

```bash
rdc term connect orders -c 'for c in $(docker ps --format "{{.Names}}"); do
  echo "$c: $(docker exec "$c" sh -c "nginx -v 2>&1; php -v 2>/dev/null | head -1")"
done'
```

![Triage funnel: 43 containers, 13 with nginx or PHP, 13 on an old version, 6 exposed](/img/blog-cve-triage-funnel.svg)

13 contenedores tenían nginx o PHP, y los 13 eran anteriores a la corrección. Parecían 13 emergencias.

### 2. Separar lo vulnerable de lo expuesto

![Traffic path: visitors use HTTPS and HTTP/2 to the reverse proxy, which forwards plain HTTP/1.1 to each app](/img/blog-cve-traffic-path.svg)

El proxy inverso que está delante de las aplicaciones termina TLS y HTTP/2 y habla con cada aplicación por HTTP/1.1 simple. Las configuraciones de nginx dentro de las aplicaciones no tenían HTTP/2, ni HTTP/3, ni `mirror`, ni proxy de correo, así que nginx2root no tenía por dónde entrar. Esos contenedores pasaron a "parchear esta semana".

Los fallos de PHP viajan dentro de peticiones web normales. Tres aplicaciones web públicas ejecutaban PHP como módulo de Apache, daban a internet e iban una versión de parche por detrás. Sus 6 contenedores fueron los primeros. Como ninguna usaba PHP-FPM, los fallos exclusivos de FPM no aplicaban.

### 3. Encontrar la corrección oficial

Los artículos de la web no se ponían de acuerdo sobre qué imágenes estaban corregidas. El registro lo zanja: las imágenes oficiales basadas en PHP guardan `PHP_VERSION` en la configuración de la imagen, que se puede leer sin descargarla. Para una corrección que llega como paquete de distribución, la compilación del paquete dentro de la imagen es la única respuesta fiable (`dpkg-query -W nginx`), porque la cadena de versión no cambia.

### 4. Ensayar la actualización arriesgada en un fork

Las versiones de parche pequeñas tenían poco riesgo. Una aplicación, el sistema `accounting`, necesitaba un salto de ocho versiones con migraciones de base de datos sobre datos financieros reales. Esa recibió un ensayo:

![Fork-first rollout: rollback point, test fork, upgrade and check, then production](/img/blog-cve-fork-first-rollout.svg)

```bash
rdc repo fork accounting --tag cve-test
rdc repo up accounting:cve-test --no-start   # mount only, start nothing yet
```

Antes de arrancar el fork, se desactivaron en el archivo compose su planificador y sus colas de trabajos, para que una copia de datos reales no pudiera enviar correos reales a clientes reales. Después el fork ejecutó la actualización completa: las migraciones terminaron sin problemas, el endpoint de salud respondió y la página de inicio de sesión cargó en la URL propia del fork. Además, la nueva imagen resultó llevar el paquete de nginx parcheado, la única pregunta que las notas de la versión no podían responder.

Si la imagen hubiera seguido llevando el paquete antiguo, el plan era eliminar el fork y esperar a la siguiente compilación, sin reiniciar nunca producción por una actualización que no arreglaba nada.

### 5. Producción, una aplicación cada vez

Cada aplicación siguió la misma rutina: hacer un fork como punto de vuelta atrás, fijar el tag exacto corregido, descargar, desplegar con `rdc repo up <app> -y`, ejecutar el paso de actualización propio de la aplicación y luego verificar desde dentro (versiones, migraciones) y desde fuera (la URL pública).

Cuando la descarga de una imagen falló con `no space left on device`, el repositorio se amplió con la aplicación atendiendo:

```bash
rdc repo expand website --size 12G
# Repository expanded (3.9s)
```

## Pruebas

Medido en nuestro propio servidor de producción el 20 de noviembre:

| Medida | Resultado |
|---|---|
| Contenedores revisados | 43 |
| Con una versión antigua de nginx o PHP | 13 |
| Realmente expuestos | 6 |
| Aplicaciones parcheadas esa tarde | 4 |
| Tiempo hasta que los contenedores de cada aplicación volvieron a estar en marcha | De 6 a 66 s |
| Ampliación del repositorio en caliente, de 8 GB a 12 GB | 3,9 s |
| Contenedores en marcha sin ninguna comprobación de salud fallida después | 43 de 43 |

Toda la ejecución, desde leer los avisos hasta la última comprobación, la llevó un agente de IA (Claude Code) trabajando mediante `rdc`, con un acceso a producción que el operador concedió antes de que empezara la sesión. El agente experimentó sobre copias; producción solo vio pasos que ya habían funcionado.

## Límites

- **Los puntos de vuelta atrás nunca se probaron.** Todas las actualizaciones funcionaron, así que los forks hechos antes de cada cambio nunca se restauraron. Una vuelta atrás que nunca se ha ensayado es un plan, no una garantía.
- **Las copias de aplicaciones en marcha son consistentes ante fallos.** Un fork hecho mientras una aplicación está en marcha conserva el mismo estado que tras un corte de luz. Las bases de datos se recuperan de eso, pero un apagado limpio antes da una copia más limpia.
- **Un fork ensaya el software, no el kernel.** Los forks comparten el kernel del host, así que una actualización del kernel o del sistema operativo no se puede probar de esta forma.
- **La priorización depende de la ruta de red.** El veredicto de "no expuesto" se sostuvo porque HTTP/2 se quedaba en el proxy. Otra configuración necesita su propia comprobación.
- **Los tags flotantes esconden imágenes desactualizadas.** `docker compose up -d` no descarga una imagen que ya tiene, así que un tag flotante puede apuntar a la corrección mientras el servidor conserva la antigua. Fijar tags exactos deja a la vista la versión en ejecución.

## Siguiente paso

La rutina de fork primero empieza con el [tutorial de forks](/es/docs/tutorial-forking): un fork, una actualización, una comparación.
