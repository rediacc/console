---
title: Máquinas y clústeres
description: "Cuántas máquinas cubre una licencia, por qué una máquina nueva es gratis durante sus primeros 7 días, qué ocurre por encima del límite y cómo se cuentan los clústeres."
category: Guides
tags:
  - account
subcategory: account
order: 7.1
language: es
sourceHash: "7ab98f3ff45440c6"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Máquinas y clústeres

Una licencia cubre hasta 5 máquinas que ejecutan tus apps, todas al mismo tiempo. Una máquina que añades es gratis durante sus primeros 7 días.

## Cómo se cuenta una máquina

- Una máquina cuenta desde el octavo día después de su primera licencia de app, mientras tenga una vigente.
- Puedes tener a la vez tantas máquinas nuevas como cubre tu plan, y nunca más de 100 salvo que tu pedido diga otra cosa. El trabajo nuevo en una más se rechaza y no se crea nada. Restaurar tus propios datos funciona allí igualmente; si tu `rdc` es antiguo, actualízalo primero.
- Una máquina se reconoce por la identidad de su hardware y su sistema. Una máquina trasladada a hardware nuevo sigue siendo la misma durante 40 días, o 72 horas en un plan gratuito que nunca ha pagado. Un sistema reinstalado es una máquina nueva.
- Una máquina que solo guarda una copia enviada y nunca iniciada no cuenta.

| Plan | Máquinas cubiertas | Máquinas nuevas a la vez |
|---|---|---|
| Cuenta gratuita | 2 | 2 |
| Professional, gratis si cumples los requisitos | 3 (1 hasta que se complete la aprobación) | 3 (1) |
| Professional | 5 por licencia | el mismo número |
| Business | 5 por licencia | el mismo número, 100 como máximo |
| Enterprise | 5 por licencia, o el número del pedido | 100, o el número del pedido |

## Quitar una máquina

Quita una máquina que ya no usas y su plaza queda libre al momento. Lo que se ejecuta en ella sigue funcionando. Si sigue en uso después de 7 días, vuelve por sí sola con su siguiente renovación o copia de seguridad y cuenta de nuevo. Un propietario o administrador puede quitar una máquina y deshacerlo en un plazo de 24 horas. Durante sus primeros 7 días también puede quitarla quien la añadió.

## Por encima del límite

| Cuándo | Qué espera | Qué continúa |
|---|---|---|
| Desde el día en que una máquina cuenta y el plan está lleno | El trabajo nuevo en las máquinas sobrantes: crear, copiar, traer una app, restaurar como prueba | Apps en marcha, reinicios, renovaciones, copias de seguridad |
| Después de 30 días | El mismo trabajo en todas las máquinas | Lo mismo, y mover una app a una máquina cubierta |
| Restaurar tus propios datos | Nunca espera. Si tu `rdc` es antiguo, actualízalo primero | Funciona en cualquier máquina |
| De nuevo dentro del plan | Nada | Todo, al momento |

Las máquinas sobrantes son las últimas añadidas, salvo que un propietario o administrador elija otras. El propietario recibe un correo el día 5 de una máquina nueva que vaya a sobrar, el día en que se supera el plan y 7 y 23 días después. Si el recuento parece erróneo, responde al correo: una persona lo comprueba y los 30 días se detienen.

## Emisiones mensuales de licencias de repositorio

La página de uso del portal y `rdc plan status -m <machine>` muestran el recuento del mes natural en curso (UTC). Una app cuenta una vez por máquina y mes. Otra licencia para ella en esa máquina, por ejemplo con `rdc plan refresh`, no cuenta. Tampoco cuentan las renovaciones de la propia máquina ni los intentos fallidos.

## Clústeres

La agrupación en clústeres forma parte de un acuerdo Enterprise, a través de un partner local certificado o directamente con Rediacc. No es una opción de autoservicio.

1. **Un nodo es una máquina.** El clúster en sí no se cuenta.
2. **Construirlo es gratis.** Un nodo cuenta en cuanto se coloca una app en él, y sus primeros 7 días son gratis como los de cualquier máquina.
3. **Un fork de clúster en nodos existentes** no añade ninguna máquina.
4. **Reducir un clúster** o destruirlo libera las plazas de sus nodos.

Los números de activaciones para los clústeres se acuerdan en el pedido. Consulta [Contacto](/es/contact) para iniciar esa conversación.

## Relacionado

- [Suscripción y licencias](/es/docs/subscription-licensing)
- [Renovación de licencias en las máquinas](/es/docs/subscription-licensing-renewal)
