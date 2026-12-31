---
title: Lo que nos dijeron los compradores en el primer ciclo de auditorías NIS2
description: >-
  Las entidades NIS2 del mercado medio suelen pagar cinco herramientas que se
  solapan y aun así no pueden demostrar pruebas de parches ni de recuperación
  sobre la producción actual. Un mapa de qué partidas puede sustituir un único
  plano de control autoalojado y cuáles siguen en el presupuesto.
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - buyer-guide
  - compliance
  - cost
  - mid-market
featured: false
language: es
audience: "Directores financieros, CISO y compradores de entidades NIS2 del mercado medio que renuevan contratos de copias de seguridad, recuperación ante desastres, datos de prueba o cumplimiento."
readerProblem: "El presupuesto de cumplimiento paga cinco herramientas que se solapan, tres contratos y dos logs de auditoría, y las lagunas por las que pregunta un auditor siguen abiertas."
benefit: "Copias de seguridad, recuperación ante desastres, copias de producción para pruebas y restauración en un único producto autoalojado, con menos entradas en el registro, y una lista clara de lo que sigue en el presupuesto."
proofSource:
  - packages/www/src/content/docs/en/backup-restore.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/cross-backup.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
sourceHash: "c4870fd87350c849"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
translatedFrom: en
---

> **En resumen.** Las entidades NIS2 del mercado medio suelen pagar cinco herramientas de seguridad y de datos que se solapan, y aun así no pueden enseñar a un auditor una prueba de parches o de recuperación sobre la producción actual. Sustituir la parte del plano de datos de ese conjunto por un único producto autoalojado elimina hasta cuatro partidas y sus entradas en el registro, mientras que los costes de GRC, certificación, formación, pentest y SOC se mantienen.
>
> - **Para quién es:** directores financieros, CISO y compradores que renegocian contratos de copias de seguridad, recuperación ante desastres, datos de prueba o cumplimiento.
> - **El problema:** las copias de seguridad, la recuperación ante desastres, los datos de prueba, el pentesting y el GRC se compran por separado, se solapan y dejan abiertas las mismas lagunas.
> - **El resultado:** un producto para copias de seguridad, recuperación ante desastres, copias de producción y restauración, una entrada en el registro para él y una lista clara de lo que sigue en el presupuesto.
> - **Una cifra:** un repositorio de producción de 128 GB se copió en 7,2 segundos de principio a fin en [nuestra prueba de PocketOS](/es/blog/i-tested-rediacc-against-the-pocketos-incident), y eso es lo que hace asequibles las pruebas semanales con datos reales.

## El problema

En diciembre de 2025, la BSI alemana envió 47 notificaciones formales a entidades que consideraba dentro del ámbito de NIS2 pero no registradas, y la ANSSI en Francia y la ACN en Italia iniciaron ejercicios parecidos. La primera oleada de entidades del mercado medio entró en su primer ciclo de auditorías NIS2 con un conjunto de herramientas de seguridad comprado antes de que NIS2 apareciera en las diapositivas de nadie.

### La cifra global

El estudio de Frontier Economics de 2024 para la Comisión Europea situó el coste anual directo del cumplimiento de NIS2 en toda la UE en 31 200 millones de euros, repartidos entre unas 160 000 entidades. Por organización, eso cae en la franja de 150 000 a 250 000 euros, y el sector y el tamaño marcan la dispersión. Aproximadamente entre el 35 y el 45 % se va en herramientas; el personal, la formación, la certificación y la auditoría se llevan la mayor parte del resto. Ningún proveedor de herramientas reduce la parte de personal y certificación, así que una propuesta que promete reducir a la mitad los costes de NIS2 suele estar haciendo las cuentas solo sobre la partida de herramientas.

### El conjunto de cinco herramientas

Un conjunto típico del mercado medio tiene cinco categorías. Rangos anuales habituales para el mercado medio:

1. **Copias de seguridad.** De 15 000 a 60 000 euros. Suele ser la partida más antigua.
2. **Sitio de recuperación o recuperación como servicio.** De 8000 a 35 000 euros. Rara vez se prueba; el runbook es más esperanza que costumbre.
3. **Datos de prueba o enmascaramiento.** De 25 000 a 90 000 euros en herramientas con licencia. Muchos equipos se lo saltan y tiran de staging.
4. **Pentesting.** De 15 000 a 80 000 euros, autónomo o dirigido por personas. La mayoría de los equipos prueban una o dos veces al año.
5. **Plataforma GRC.** De 12 000 a 60 000 euros, para el registro de proveedores, la atestación de controles y la recopilación de evidencias.

Los cinco contratos rara vez se hablan entre sí. Los logs de auditoría van por separado, los planes de salida se redactan por separado y las revisiones de proveedores las hacen personas distintas.

### Dónde se solapan y dónde dejan lagunas

Las copias de seguridad se solapan con la recuperación ante desastres (la mayoría de los proveedores de copias de seguridad venden recuperación) y con los datos de prueba (las funciones de montaje instantáneo cubren parte de la necesidad de datos de prueba). El pentesting y las pruebas autónomas se venden a la vez como alternativas y como complementos. El GRC se integra con todo, con distinta profundidad, lo que plantea la pregunta de qué evidencia es la de referencia.

Las lagunas importan más, porque son lo que NIS2 saca a la luz:

- **Validación de parches con datos reales de producción.** Las herramientas de copias de seguridad prueban sobre una copia recuperada; las de enmascaramiento pierden la configuración; los pentests suelen apuntar a staging.
- **Evidencia continua de eficacia.** El artículo 21(2)(f) espera algo más que una prueba anual, y ninguna de las cinco categorías produce evidencia semanal por defecto (consulta [efectividad continua](/es/blog/nis2-effectiveness-without-theatre)).
- **Registro desbordado.** Cada proveedor trae su propio DPA, sus subencargados y su plan de salida (consulta el [artículo sobre la cadena de suministro](/es/blog/nis2-supply-chain-self-hosted)).
- **Notificaciones del artículo 23.** Los informes de 24 horas, 72 horas y un mes necesitan un SIEM, un SOC y una persona que sepa presentarlos.

## Qué cambia

Rediacc cubre las categorías del plano de datos con un único producto que se ejecuta en los propios servidores del cliente:

- **Copias de seguridad.** Snapshots programadas, en caliente o en frío, a una segunda máquina o a un almacenamiento alojado por Rediacc que solo recibe datos cifrados. Tras la primera ejecución solo se suben los datos modificados, y la retención se define por repositorio ([Copia de seguridad y restauración](/es/docs/backup-restore)).
- **Recuperación ante desastres.** Las mismas copias de seguridad se restauran en cualquier máquina con un Linux compatible a la que llegue SSH, y `rdc repo migrate orders --to spare` mueve un repositorio entre máquinas. El sitio de recuperación puede ser otro servidor alquilado o un rack propio, sin la nube de un proveedor de recuperación en la ruta de los datos ([Estrategia de copia de seguridad cruzada](/es/docs/cross-backup)).
- **Copias de producción para pruebas.** Un fork es una copia completa de un repositorio (datos, configuraciones, contenedores) hecha en segundos y aislada del original ([Actualizaciones sin riesgos](/es/docs/risk-free-upgrades)).
- **Una restauración demostrada.** `rdc backup verify orders --restore-test` restaura una snapshot con un nombre desechable y la compara, así que la evidencia es una restauración que funcionó, no un archivo que se subió ([Verificar y reparar copias de seguridad](/es/docs/backup-restore-verify)).

Son cuatro categorías (copias de seguridad, recuperación ante desastres, datos de prueba, restauración instantánea) en una licencia, un único conjunto de decisiones de actualización y una entrada en el registro.

## Cómo se ve

Un escenario ilustrativo. La empresa y todas las cifras son inventadas para mostrar la forma del cambio, no son resultados medidos: un fabricante de 250 empleados clasificado como entidad importante, con producción en 4 a 6 servidores y un equipo de seguridad de tres personas.

**Antes:**

- Licencia de copias de seguridad, 24 000 euros al año
- Recuperación como servicio del mismo proveedor, 12 000 euros al año
- Un script casero de volcado y copia para los datos de prueba, sin coste de licencia pero con medio día de un ingeniero cada dos semanas
- Pentest anual, 22 000 euros
- Plataforma GRC, 18 000 euros al año

**Después:**

- Una suscripción a Rediacc para las cargas autoalojadas (los planes están en la [página de precios](/es/pricing))
- Los servidores IaaS existentes para el primario y el secundario, que ya estaban en el presupuesto
- El pentest y la plataforma GRC se quedan como estaban
- El script de datos de prueba se retira, y el medio día quincenal del ingeniero se dedica a un simulacro semanal sobre una copia reciente de producción

En este escenario, la sección del plano de datos del registro de proveedores baja de cinco entradas a dos (la licencia de software y el proveedor IaaS), y la recuperación pasa de una prueba anual a restauraciones semanales marcadas como `proven`. Cada conjunto de contratos es distinto; merece la pena hacer el ejercicio con los contratos reales antes de decidir nada.

## Pruebas

- **Velocidad de copia:** 7,2 segundos de principio a fin para un repositorio de producción de 128 GB ([prueba de PocketOS](/es/blog/i-tested-rediacc-against-the-pocketos-incident)). El hardware y la estructura cambian la cifra.
- **Pruebas de restauración:** el estado `proven` solo lo fija una comprobación que abrió contenido real con la frase de paso ([Verificar y reparar copias de seguridad](/es/docs/backup-restore-verify)).
- **Cobertura por artículo:** el mapa público de lo que hace Rediacc para cada artículo de NIS2 y DORA está en [NIS2 y DORA](/es/docs/legal-nis2-dora).

## Límites

La columna de la derecha es más larga que la de la izquierda. Esa es la forma honesta de lo que cuesta NIS2.

| Lo que elimina Rediacc | Lo que sigue en el presupuesto, partida a partida |
|---|---|
| Licencia del proveedor de copias de seguridad | Plataforma GRC para el registro de proveedores, la atestación de controles, la recopilación de evidencias y el apoyo a auditorías SOC 2 o ISO 27001 |
| Contrato de sitio de recuperación o recuperación como servicio | Auditorías de certificación (ISO 27001, SOC 2, BSI C5); Rediacc todavía no está certificada |
| Licencia de datos de prueba o enmascaramiento | Formación y concienciación del personal (artículo 21(2)(g)) |
| Licencia de recuperación instantánea del proveedor de copias de seguridad | MFA para toda la empresa; Rediacc ofrece 2FA con aplicación de autenticación para su propio portal, no una plataforma de MFA corporativa |
| | Pentesting; Rediacc aporta el entorno objetivo, no las pruebas |
| | SIEM y SOC para el artículo 23; en los planes de pago Rediacc añade una línea de tiempo del incidente (los registros de flujo y los borradores firmados de los informes por etapas están en proyecto), no la capa operativa de notificación |
| | El proveedor IaaS; Rediacc funciona sobre la infraestructura, no en su lugar |
| | Las personas que llevan el programa |

El enmascaramiento tampoco se sustituye cuando un equipo necesita datos anonimizados para desarrolladores fuera del perímetro de confianza de producción: un fork es una copia de producción, con los datos de producción. Un comprador que concluya que Rediacc sustituye a la plataforma GRC decepcionará al auditor; las dos hacen trabajos distintos.

## Siguiente paso

Haz una lista de las tres mayores partidas de seguridad e infraestructura del año pasado, encájalas en las cinco categorías de arriba y comprueba cuáles de las del plano de datos cubrirían [Copia de seguridad y restauración](/es/docs/backup-restore) y [Estrategia de copia de seguridad cruzada](/es/docs/cross-backup). Las condiciones comerciales están en [Suscripción y licencias](/es/docs/subscription-licensing).
