---
title: Plazas de máquina y clústeres
description: "Cómo reclaman y liberan plazas de máquina las licencias flotantes, cuántas máquinas distintas cubre una licencia en un mes, en qué se diferencia la emisión de la renovación y cómo se miden los clústeres."
category: Guides
tags:
  - account
subcategory: account
order: 7.1
language: es
sourceHash: "dcc886e5a8c9e94f"
sourceCommit: "d70e522df19cda3102569ac14254f1ff060e34b5"
---

# Plazas de máquina y clústeres

Cada licencia flotante cubre una máquina a la vez. El servidor de cuentas sigue qué máquinas ocupan una plaza y se niega a añadir capacidad más allá de la suscripción. El número de licencias de cada plan está en la [página de precios](/es/pricing).

## Cómo se mantiene una plaza

Una máquina ocupa una plaza mientras crea, copia, mueve o restaura un servidor, o renueva la licencia de un servidor en marcha, y durante las 5 horas siguientes. Cada una de esas acciones reinicia las 5 horas, y después la plaza se libera sola. Una actualización de licencia que no cambia nada, porque todas las licencias de la máquina siguen vigentes, no ocupa ninguna plaza. Entre esos momentos, un servidor en marcha no ocupa ninguna plaza, y sigue funcionando en cualquier caso. Una sola plaza puede servir por tanto a varias máquinas en un mes, una tras otra, dentro del límite mensual que se describe más abajo.

El tope procede de la suscripción, así que un número negociado surte efecto en cuanto se fija. El plan Gratis tiene 1 plaza, Professional, gratis si cumples los requisitos, tiene 3, y un plan de pago tiene una plaza por cada licencia flotante.

### Máquinas distintas en un mes

A partir del 17 de enero de 2027, cuando entra en vigor la versión 2026-12-18 de las Condiciones del servicio, cada licencia cubre hasta 5 máquinas distintas en un mes natural (UTC), una tras otra. En un plan ofrecido sin coste la cifra es de 3 por plaza de máquina: 3 máquinas al mes en el plan Gratis, 9 en Professional sin coste y 3 mientras Professional sin coste funciona con límites provisionales. Las cifras se comparten en toda la suscripción, y un Formulario de Pedido puede fijar otra cifra.

- Solo se rechaza licenciar una máquina que aún no se ha contado ese mes. Las renovaciones, las copias de seguridad y el trabajo en una máquina ya contada ese mes nunca se rechazan.
- Un servidor que pasa a un hardware nuevo dentro de la gracia de 40 días de [Mover una VM](/es/docs/subscription-licensing-operations#moving-a-vm) cuenta como la misma máquina.

## La emisión bloquea, la renovación no

- **Emitir una licencia nueva se detiene en el tope.** Con todas las plazas ocupadas, crear, copiar, mover o restaurar un servidor en una máquina que no tiene plaza falla con `MAX_MACHINES_REACHED` y no se aprovisiona nada. Vuelve a funcionar en cuanto se libera una plaza o se añaden licencias.
- **En un plan de pago, renovar una licencia existente nunca se detiene.** Una máquina que se renueva mientras todas las plazas están ocupadas sigue funcionando, tanto si la máquina se renueva por sí sola como si `rdc` la renueva por ella, y su plaza se marca como por encima del límite. La marca aparece en el portal en Settings > Usage > Machine slots y en `rdc plan status`, y desaparece cuando la máquina vuelve a estar dentro del límite. Las copias de seguridad continúan.
- **En un plan ofrecido sin coste, una renovación por encima del límite se rechaza** con `RENEWAL_OVER_MACHINE_LIMIT`, salvo durante los 30 días posteriores al fin de un plan de pago. La licencia instalada se mantiene, y la máquina sigue funcionando con ella hasta que caduca definitivamente.

En un plan de pago, una máquina que renueva una licencia que ya tiene no es capacidad nueva, y rechazarla detendría las copias de seguridad de una infraestructura que ya estaba pagada.

## Emisiones mensuales de licencias de repositorio

La página de uso del portal y `rdc plan status -m <machine>` muestran el recuento del mes natural en curso (UTC). El recuento incluye las emisiones por primera vez y las actualizaciones que devuelven una licencia firmada de nuevo. Los intentos fallidos y las entradas de lote sin cambios no se cuentan.

## Clústeres

La agrupación en clústeres forma parte de un acuerdo Enterprise, a través de un partner certificado en tu país o directamente con Rediacc. No es una opción de autoservicio.

1. **Un nodo es una máquina.** Un clúster no tiene identidad de licencia. Cada nodo cuenta como una máquina independiente.
2. **Sin agrupación.** Un nodo reclama su propia plaza la primera vez que se sitúa un repositorio en él, con la misma retención de 5 horas.
3. **Construir es gratis, situar mide.** Crear el clúster, unir nodos y levantar el plano de control no usan plazas. La medición empieza cuando un repositorio llega a un nodo.
4. **Un fork de clúster vuelve a medir.** Cada repositorio de un clúster bifurcado obtiene su propia licencia en el primer uso. Migrar un repositorio entre máquinas conserva su licencia.
5. **La renovación sigue siendo blanda.** Un clúster que ha crecido por encima de su número sigue funcionando e informa de sus nodos por encima del límite. Añadir un nodo sigue deteniéndose en el tope.

Los números de activaciones para los clústeres se acuerdan en el pedido. Consulta [Contacto](/es/contact) para iniciar esa conversación.

## Relacionado

- [Suscripción y licencias](/es/docs/subscription-licensing)
- [Renovación de licencias en las máquinas](/es/docs/subscription-licensing-renewal)
