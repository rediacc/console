---
title: Máquinas y clústeres
description: "Cuántas máquinas cubre una licencia, por qué una máquina nueva es gratis durante sus primeros 7 días, qué ocurre por encima del límite y cómo se cuentan los clústeres."
category: Guides
tags:
  - account
subcategory: account
order: 7.1
language: es
sourceHash: "fe45ab4fe73577b3"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Máquinas y clústeres

Una licencia cubre hasta 5 máquinas que ejecutan las apps del cliente, todas al mismo tiempo. Una máquina nueva es gratis durante sus primeros 7 días, así que una prueba breve, un traslado o un reemplazo en otra máquina no necesita ninguna licencia adicional. El número de licencias de cada plan está en la [página de precios](/es/pricing).

## Cómo se cuenta una máquina

- Una máquina cuenta desde el octavo día después de su primera licencia de app, mientras una app en ella tenga una licencia cuya fecha de renovación no haya pasado.
- A la vez puede haber tantas máquinas nuevas como cubre el plan, y nunca más de 100 salvo que el pedido diga otra cosa. El trabajo nuevo en una más se rechaza y no se crea nada. Restaurar los datos propios del cliente funciona allí igualmente; con un `rdc` antiguo, primero hay que actualizarlo.
- Una máquina se reconoce por la identidad de su hardware y su sistema. Una máquina trasladada a hardware nuevo sigue siendo la misma si su licencia se actualiza en los 40 días siguientes a su emisión, o en las 72 horas siguientes a su emisión en un plan gratuito por el que nunca se ha pagado. Un sistema reinstalado es una máquina nueva.
- Una máquina que solo guarda una copia enviada y nunca iniciada no cuenta.

| Plan | Máquinas cubiertas | Máquinas nuevas a la vez |
|---|---|---|
| Cuenta gratuita | 2 | 2 |
| Professional, gratis para quienes cumplan los requisitos | 3 (1 hasta que se complete la aprobación) | 3 (1) |
| Professional | 5 por licencia | el mismo número |
| Business | 5 por licencia | el mismo número, 100 como máximo |
| Enterprise | 5 por licencia, o el número del pedido | 100, o el número del pedido |

## Quitar una máquina

Al quitar una máquina que ya no se usa, su plaza queda libre al momento. Todo lo que hay en ella sigue funcionando: apps, renovaciones de licencia, copias de seguridad y la restauración de los datos propios del cliente. Solo el trabajo nuevo espera allí durante 7 días. Si la máquina sigue en uso después de 7 días, vuelve por sí sola y cuenta de nuevo. Una máquina apagada permanece quitada. Un propietario o administrador puede quitar cualquier máquina y deshacerlo en un plazo de 24 horas. Durante sus primeros 7 días también puede quitarla quien la añadió, y deshacerlo de la misma forma.

## Por encima del límite

Con más máquinas de las que cubre el plan, nada de lo que está en marcha se detiene y no hay ningún cargo adicional.

| Cuándo | Qué espera | Qué continúa |
|---|---|---|
| Desde el día en que una máquina cuenta y el plan está lleno | El trabajo nuevo en las máquinas sobrantes: crear, copiar, traer una app, restaurar como prueba | Apps en marcha, reinicios, renovaciones, copias de seguridad |
| Después de 30 días | El mismo trabajo en todas las máquinas | Lo mismo, y mover una app a una máquina cubierta |
| Restaurar los datos propios del cliente | Nunca espera. Con un `rdc` antiguo, primero hay que actualizarlo | Funciona en cualquier máquina, también en una que se quitó |
| De nuevo dentro del plan, tras quitar una máquina o añadir una licencia | Nada | Todo, al momento |

Las máquinas sobrantes son las últimas añadidas, salvo que un propietario o administrador elija otras. El propietario recibe un correo el día 5 de una máquina nueva que vaya a sobrar, el día en que se supera el plan y 7 y 23 días después. Los tres últimos nombran las máquinas sobrantes y el día a partir del cual el trabajo nuevo espera en todas las máquinas. Ese plazo empieza con el correo que avisa de que se ha superado el plan. Si el recuento parece erróneo, se puede responder al correo o escribir a [soporte](/es/contact): una persona lo comprueba. Hasta la respuesta, ningún trabajo espera a causa del recuento y los 30 días se detienen.

## Emisiones mensuales de licencias de repositorio

La página de uso del portal y `rdc plan status -m <machine>` muestran el recuento del mes natural en curso (UTC). Una app cuenta una vez por máquina y mes. Otra licencia para ella en esa máquina, por ejemplo con `rdc plan refresh`, no cuenta. Tampoco cuentan las renovaciones de la propia máquina ni los intentos fallidos.

## Clústeres

La agrupación en clústeres forma parte de un acuerdo Enterprise, a través de un partner local certificado o directamente con Rediacc. No es una opción de autoservicio.

1. **Un nodo es una máquina.** El clúster en sí no se cuenta, pero sí cada nodo que ejecuta apps.
2. **Construirlo es gratis.** Crear el clúster, unir nodos y levantar el plano de control no necesitan licencia. Un nodo cuenta en cuanto se coloca una app en él, y sus primeros 7 días son gratis como los de cualquier máquina.
3. **Un fork de clúster en nodos existentes** no añade ninguna máquina. Cada repositorio del clúster bifurcado obtiene su propia licencia en el primer uso.
4. **Reducir un clúster** o destruirlo libera las plazas de sus nodos.
5. **El crecimiento no detiene nada.** Un clúster con más nodos de los que cubre el plan sigue funcionando. El trabajo nuevo espera como se describe en [Por encima del límite](#over-the-limit).

El número de máquinas para los clústeres se acuerda en el pedido. Consulta [Contacto](/es/contact) para iniciar esa conversación.

## Relacionado

- [Suscripción y licencias](/es/docs/subscription-licensing)
- [Renovación de licencias en las máquinas](/es/docs/subscription-licensing-renewal)
