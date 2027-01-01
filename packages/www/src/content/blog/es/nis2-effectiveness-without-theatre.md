---
title: >-
  El pentest anual es teatro de cumplimiento. El artículo 21(2)(f) de NIS2
  acaba de convertirlo en un problema.
description: >-
  NIS2 pide pruebas de que las medidas de seguridad y recuperación funcionan
  sobre la producción actual. Un simulacro semanal sobre una copia reciente de
  producción convierte una prueba anual en un año de registros fechados.
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - sre
  - dr-testing
  - effectiveness
  - incident-reporting
featured: false
language: es
audience: "Responsables de SRE, jefes de operaciones e ingenieros de seguridad de entidades esenciales o importantes bajo NIS2 que realizan simulacros de recuperación y de parches."
readerProblem: "Los auditores piden pruebas de que los controles funcionan sobre la producción actual, y el equipo solo tiene una prueba anual contra un staging desactualizado."
benefit: "Un simulacro semanal sobre una copia reciente de producción, con registros fechados que un auditor puede volver a comprobar, a cargo de un solo ingeniero."
proofSource:
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/portal-runs.md
  - packages/www/src/content/docs/en/incident-reports.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
sourceHash: "7a9927b472b8694a"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
translatedFrom: en
---

> **En resumen.** La mayoría de los equipos de seguridad prueban la recuperación una vez al año, contra una copia de staging que dejó de parecerse a producción hace meses, y el artículo 21(2)(f) de NIS2 pide ahora pruebas de que las medidas son eficaces. Un simulacro semanal sobre una copia reciente de producción sustituye esa única prueba desactualizada por un año de resultados fechados.
>
> - **Para quién es:** responsables de SRE, jefes de operaciones y los ingenieros que realizan los simulacros en una entidad esencial o importante.
> - **El problema:** un "pentest anual contra staging" no demuestra que un control funcione en el sistema que está realmente en marcha.
> - **El resultado:** una rutina semanal que un solo ingeniero puede ejecutar: copiar producción, probar el cambio, demostrar la restauración, registrar el resultado y eliminar la copia.
> - **Una cifra:** un repositorio de producción de 128 GB se copió en 7,2 segundos de principio a fin en [nuestra prueba de PocketOS](/es/blog/i-tested-rediacc-against-the-pocketos-incident).

## El problema

Pregunta a un equipo de SRE de tamaño medio cuándo recuperó por última vez un sistema completo (aplicaciones, bases de datos y configuraciones) y comprobó que funcionaba. La respuesta habitual es "en el ejercicio de mesa del año pasado".

El artículo 21(2)(f) de NIS2 pide "las políticas y los procedimientos para evaluar la eficacia de las medidas para la gestión de riesgos de ciberseguridad". No dice "anual". El artículo 21(2)(e) añade "la seguridad en la adquisición, el desarrollo y el mantenimiento de sistemas de redes y de información, incluida la gestión y divulgación de las vulnerabilidades". Leídas juntas, las dos medidas esperan que los cambios relevantes para la seguridad se prueben contra un entorno que se parezca a la producción actual, con pruebas de que el ensayo dio un resultado.

El artículo 21(2)(c) añade la gestión de copias de seguridad y la recuperación ante desastres. Una copia de seguridad que nunca se ha restaurado es un control que existe, no un control que haya demostrado funcionar. La diferencia entre "tenemos una copia de seguridad" y "la restauramos el martes pasado y el sistema restaurado pasó un smoke test" es justo la diferencia por la que pregunta ahora un auditor.

### Por qué el staging no pasa la prueba

Tres cosas separan el staging de producción para cuando un equipo hace pruebas contra él.

**La forma de los datos.** Producción tiene la cola larga: el campo de notas de 8000 caracteres, la fila heredada con un NULL, el cliente que importó todo el historial de un CRM. Una muestra del 1 % no la recoge.

**La escala.** Una consulta que responde en 50 ms sobre 10 000 filas puede tardar 8 segundos sobre 12 millones. Los fallos por agotamiento dependen del volumen de datos.

**La deriva de configuración.** Producción va acumulando variables de entorno, secretos rotados, certificados renovados y feature flags que se suponía que estaban apagados. El staging guarda la configuración del verano pasado. Los fallos de seguridad viven justo en esas diferencias.

Así que un parche que pasa en staging, un informe de pentest limpio contra staging y una restauración correcta de staging dicen menos de lo que parece.

### Por qué los equipos se conforman con staging

Las herramientas que prueban contra datos reales se cobran por prueba. Las funciones de recuperación instantánea de los proveedores de copias de seguridad montan una copia para una prueba, pero cada prueba la sigue planificando y ejecutando un ingeniero, así que la mayoría de los equipos la hacen una vez por trimestre. La virtualización de bases de datos da copias realistas de las bases de datos, pero deja fuera los servicios de la aplicación, las configuraciones y el estado de los contenedores. Las herramientas de enmascaramiento resuelven la parte de privacidad de los datos de prueba, no la de configuración. Una "restauración en un entorno paralelo" montada a mano lleva días por simulacro. Cuando cada simulacro cuesta más a medida que crece el entorno, los simulacros se vuelven raros, y raro no es continuo.

## Qué cambia

Cuando una copia de producción tarda segundos y apenas cuesta disco hasta que diverge, un simulacro deja de ser un proyecto. La copia (Rediacc la llama fork) lleva los datos del repositorio, sus contenedores, su configuración y sus hooks de ciclo de vida, se ejecuta aislada del original y se elimina cuando acaba el simulacro. Cómo funcionan los forks está en [Tutorial: forks](/es/docs/tutorial-forking).

De ahí salen tres cosas para un programa NIS2:

- **El sistema bajo prueba es la producción actual**, copiada minutos antes de la prueba, no una copia de staging del verano pasado.
- **Los simulacros pueden ser semanales** sin ventana de cambios, porque el original sigue atendiendo mientras existe la copia.
- **Las credenciales de servicios externos se quedan fuera de la copia** cuando se guardan como secretos del repositorio, así que un simulacro no llama a un proveedor de pagos ni a un servidor de correo con claves reales ([Secretos del repositorio](/es/docs/repositories-secrets)).

## Cómo se ve

Una rutina semanal para un repositorio de producción, a cargo de un solo ingeniero. Aquí el repositorio se llama `orders`.

**1. Copiar producción.** El tag lleva la semana ISO, así que el registro se explica solo.

```bash
rdc repo fork orders --tag drill-2026w19
rdc repo up orders:drill-2026w19
```

**2. Aplicar en la copia el cambio que se prueba.**

```bash
rdc term connect orders:drill-2026w19 -c "apt-get install -y openssl=3.5.5-1"
```

La sesión se ejecuta solo dentro de la copia. El aislamiento entre repositorios se describe en [Arquitectura](/es/docs/architecture).

**3. Ejecutar el smoke test del equipo contra la URL propia de la copia.** Este paso es del equipo: endpoint de salud, inicio de sesión, una transacción real.

**4. Demostrar la restauración.** Restaurar una snapshot con un nombre desechable y compararla demuestra que la copia de seguridad se abre y coincide:

```bash
rdc backup verify orders --restore-test
rdc backup check orders
```

`--restore-test` restaura la snapshot con un nombre temporal, la compara y elimina la copia. `rdc backup check orders` abre una snapshot reciente con la frase de paso y restaura un archivo. Una snapshot que pasa queda marcada como `proven` ([Verificar y reparar copias de seguridad](/es/docs/backup-restore-verify)).

**5. Registrar y limpiar.**

```bash
rdc repo delete orders:drill-2026w19 -y
```

Cuando el simulacro se ejecuta desde la consola web o con `rdc --proxy`, cada paso aparece en el [historial de ejecuciones](/es/docs/portal-runs) de la organización con su resultado, de modo que el fork, la sesión de prueba, la verificación y la eliminación forman un único rastro fechado. Aparte, los cambios de configuración, los rechazos y las revelaciones hechos con `rdc` se escriben en un archivo de log local, encadenado línea a línea, que `rdc config audit verify` comprueba ([Registro de auditoría](/es/docs/ai-agents-safety-audit)).

Un ingeniero que hace esto cada semana termina el año con 52 registros de simulacro fechados en lugar de uno.

### Cuando ocurre un incidente

El artículo 23 de NIS2 fija tres plazos: una alerta temprana en 24 horas, una notificación en 72 horas y un informe final en el plazo de un mes desde esa notificación. El reloj corre mientras el equipo todavía está restaurando el servicio.

El dilema habitual es restaurar para atender a los clientes o congelar para conservar las pruebas. Una copia elimina el dilema: haz un fork del repositorio comprometido para conservar su estado para el análisis, y levanta el servicio desde la última copia de seguridad limpia a su lado.

```bash
rdc repo fork orders --tag forensic-2026-05-09
rdc repo pull orders:serving-2026-05-09 --from offsite
rdc repo up orders:serving-2026-05-09
```

En los planes de pago, un incidente declarado pone en marcha los relojes de 24 horas y 72 horas, y el mes para el informe final cuenta desde la notificación. Los tres informes por etapas como JSON firmado, STIX 2.1 o PDF están previstos y todavía no están disponibles en las cuentas que aloja Rediacc ([Informes de incidentes](/es/docs/incident-reports)). Los registros de flujo de red están previstos y todavía no están disponibles en las cuentas que aloja Rediacc. Muestran volumen y destino, no contenido ([Análisis forense](/es/docs/forensics)).

## Pruebas

- **Velocidad de copia:** se hizo un fork de un repositorio de producción de 128 GB en 7,2 segundos de principio a fin, en una máquina de producción con el disco casi lleno ([prueba de PocketOS](/es/blog/i-tested-rediacc-against-the-pocketos-incident)). Otro hardware y otras estructuras de repositorio dan otras cifras; conviene cronometrar la rutina sobre el repositorio más grande del propio equipo.
- **Pruebas de restauración:** una snapshot solo es `proven` después de que `rdc backup check orders` o `--restore-test` hayan abierto contenido real con la frase de paso ([Verificar y reparar copias de seguridad](/es/docs/backup-restore-verify)).
- **Pruebas de manipulación:** el log de auditoría local encadena cada línea con la anterior, así que una línea editada o borrada rompe la cadena a partir de ese punto ([Registro de auditoría](/es/docs/ai-agents-safety-audit)).

## Límites

| Lo que da Rediacc | Lo que sigue siendo del equipo |
|---|---|
| Una copia reciente y aislada de producción para cada simulacro | El pentest en sí: un red team o una empresa de pruebas sigue haciendo las pruebas |
| Pruebas de restauración que marcan una snapshot como `proven` | Los smoke tests y lo que significa "funcionar" para cada aplicación |
| Un historial fechado de cada comando ejecutado desde la consola web o `--proxy` | Los runbooks: cuándo hacer un fork, conmutar, avisar a los clientes o llamar a las fuerzas de seguridad |
| Relojes de incidentes y borradores firmados de los informes por etapas (planes de pago) | Decidir si un incidente es notificable y presentarlo ante la autoridad |
| En proyecto para los planes de pago: registros de flujo y avisos de anomalías en repositorios con captura activada | Un SIEM y un SOC 24x7: hoy no se incluye ningún conector para Splunk, Datadog ni Sentinel |

Dos límites más. Un fork comparte el kernel del host, así que las actualizaciones del kernel y del sistema operativo no se prueban de esta forma. Y una copia hecha mientras la aplicación está en marcha es consistente ante fallos, el mismo estado que tras un corte de luz, así que la recuperación de la base de datos al arrancar forma parte de lo que prueba el simulacro.

Si la respuesta a "quién lleva el SIEM, el SOC y la notificación del artículo 23" es "todavía nadie", esa conversación va antes que cualquier herramienta de simulacros.

## Siguiente paso

Lee el mapa por artículos en [NIS2 y DORA](/es/docs/legal-nis2-dora) y luego ejecuta el paso 1 de la rutina sobre un repositorio con [Tutorial: forks](/es/docs/tutorial-forking). La visión de compras está en el [artículo sobre la cadena de suministro](/es/blog/nis2-supply-chain-self-hosted), y la del presupuesto, en [la factura real](/es/blog/nis2-the-real-bill).
