---
title: Plazas de máquina y clústeres
description: "Cómo reclaman y liberan plazas de máquina las licencias flotantes, en qué se diferencia la emisión de la renovación y cómo se miden los clústeres."
category: Guides
tags:
  - account
subcategory: account
order: 7.1
language: es
sourceHash: "3d270cd7686f5ccc"
sourceCommit: "e3fe4aeea5dfda6e29051ba8458d1b52ad4ac872"
---

# Plazas de máquina y clústeres

Cada licencia flotante cubre una máquina. El servidor de cuentas sigue qué máquinas ocupan una plaza y se niega a añadir capacidad más allá de la suscripción. El número de licencias de cada plan está en la [página de precios](/es/pricing).

## Cómo se mantiene una plaza

Una máquina ocupa una plaza mientras crea, copia, mueve o restaura un servidor, o renueva la licencia de un servidor en marcha, y durante las 5 horas siguientes. Cada una de esas acciones reinicia las 5 horas, y después la plaza se libera sola. Entre esos momentos, un servidor en marcha no ocupa ninguna plaza, y sigue funcionando en cualquier caso. Una sola plaza puede cubrir por tanto varias máquinas a lo largo de un mes, siempre que no estén todas activas a la vez.

El tope procede de la suscripción, así que un número negociado surte efecto en cuanto se fija. El plan Gratis tiene 1 plaza, Professional, gratis si cumples los requisitos, tiene 3, y un plan de pago tiene una plaza por cada licencia flotante.

## La emisión bloquea, la renovación no

- **Emitir una licencia nueva se detiene en el tope.** Con todas las plazas ocupadas, la petición falla con `MAX_MACHINES_REACHED` y no se aprovisiona nada.
- **Renovar una licencia existente nunca se detiene.** Una máquina que se renueva mientras todas las plazas están ocupadas sigue funcionando, y su plaza se marca como por encima del límite. La marca aparece en el portal en Settings > Usage > Machine slots y en `rdc plan status`, y desaparece cuando la máquina vuelve a estar dentro del límite.

Una máquina que renueva una licencia que ya tiene no es capacidad nueva, y rechazarla detendría las copias de seguridad de una infraestructura que ya estaba pagada.

## Emisiones mensuales de licencias de repositorio

La página de uso del portal y `rdc plan status -m <machine>` muestran el recuento del mes natural en curso (UTC). El recuento incluye las emisiones por primera vez y las actualizaciones que devuelven una licencia firmada de nuevo. Los intentos fallidos y las entradas de lote sin cambios no se cuentan.

## Clústeres

La agrupación en clústeres se vende a través de partners como parte de un acuerdo Enterprise. No es una opción de autoservicio.

1. **Un nodo es una máquina.** Un clúster no tiene identidad de licencia. Cada nodo cuenta como una máquina independiente.
2. **Sin agrupación.** Un nodo reclama su propia plaza la primera vez que se sitúa un repositorio en él, con la misma retención de 5 horas.
3. **Construir es gratis, situar mide.** Crear el clúster, unir nodos y levantar el plano de control no usan plazas. La medición empieza cuando un repositorio llega a un nodo.
4. **Un fork de clúster vuelve a medir.** Cada repositorio de un clúster bifurcado obtiene su propia licencia en el primer uso. Migrar un repositorio entre máquinas conserva su licencia.
5. **La renovación sigue siendo blanda.** Un clúster que ha crecido por encima de su número sigue funcionando e informa de sus nodos por encima del límite. Añadir un nodo sigue deteniéndose en el tope.

Los números de activaciones para los clústeres se acuerdan en el pedido. Consulta [Contacto](/es/contact) para iniciar esa conversación.

## Relacionado

- [Suscripción y licencias](/es/docs/subscription-licensing)
- [Renovación de licencias en las máquinas](/es/docs/subscription-licensing-renewal)
