---
title: Política de divulgación de vulnerabilidades
description: "Cómo informar de una vulnerabilidad de seguridad en Rediacc: alcance, puerto seguro, cómo informar y qué plazos de respuesta esperar."
category: Legal
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: es
sourceHash: "4f917e9649036bb9"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Rediacc agradece los informes de vulnerabilidades de seguridad en sus productos y servicios. Esta política indica qué entra en el alcance, cómo informar y qué puede esperar quien informa. El archivo de contacto legible por máquinas está en `/.well-known/security.txt` (RFC 9116).

## Alcance

Dentro del alcance:

- La CLI `rdc` y el agente de Rediacc en el servidor.
- El servidor de cuentas, su portal web y su API.
- Los sitios web de Rediacc bajo `rediacc.com` y `rediacc.cloud`.
- Los artefactos de versiones: binarios, imágenes de contenedores e instaladores.

Fuera del alcance:

- Hallazgos que requieren acceso físico a una máquina, o un endpoint que quien informa ya controla.
- Denegación de servicio por volumen, spam e ingeniería social contra el personal.
- Informes de escáneres automáticos sin un impacto demostrado.
- Vulnerabilidades en software de terceros que Rediacc redistribuye sin cambios. Estas van al proyecto original, y aquí se agradece una copia.

## Cómo informar

Envía el informe a [security@rediacc.com](mailto:security@rediacc.com), en inglés cuando sea posible, con:

1. El producto afectado y su versión, o la URL.
2. Los pasos para reproducirlo, o una prueba de concepto.
3. El impacto esperado.
4. Si el problema ya es público o está siendo explotado.
5. Una dirección de contacto, y si se desea reconocimiento.

No incluyas datos reales de clientes en el informe: basta una prueba mínima de acceso.

## Puerto seguro

Rediacc no emprenderá ni apoyará acciones legales contra quien informa y actúa de buena fe, lo que significa que quien informa:

- Prueba solo cuentas, máquinas y datos propios, o activos que son de Rediacc.
- Se detiene al demostrar el problema, sin leer, cambiar, copiar ni eliminar datos de otros.
- No degrada el servicio para otros usuarios.
- Informa con prontitud y mantiene los detalles en privado hasta la fecha de divulgación.

El trabajo dentro de estos límites se considera autorizado, y Rediacc lo confirmará a un tercero que lo pregunte.

## Plazos de respuesta

| Paso | Objetivo |
|---|---|
| Acuse de recibo | 2 días hábiles |
| Primera evaluación, con la gravedad | 5 días hábiles |
| Actualizaciones de estado mientras está abierto | Al menos cada 14 días |
| Corrección o mitigación, problema crítico | 14 días desde la evaluación |
| Corrección o mitigación, otros problemas confirmados | 90 días desde la evaluación |

Un informe que necesite más tiempo recibe una explicación y una fecha nueva.

## Divulgación coordinada

Los detalles se publican con la corrección, normalmente en los 90 días siguientes a la primera evaluación. Quien informa y desee una publicación anterior o posterior indica una fecha, y ambas partes acuerdan una. Una vulnerabilidad ya explotada en la práctica se trata como un incidente ([Respuesta a incidentes de seguridad](/es/docs/security-incident-response)).

## Reconocimiento

Un informe confirmado se reconoce en las notas de la versión o en el aviso con el nombre o alias que elija quien informa. Rediacc no tiene un programa de recompensas de pago.

## Relacionado

- [Respuesta a incidentes de seguridad](/es/docs/security-incident-response)
- [Seguridad de la cuenta y API](/es/docs/account-security)
