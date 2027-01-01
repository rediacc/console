---
title: Secretos, redacción y forks para agentes de IA
description: Cómo la precondición --current, los marcadores de redacción y los secretos por repositorio evitan que un agente de IA lea o reemplace credenciales, y qué hereda todavía un fork.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: es
sourceHash: "3b6944cdcea76b02"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Los cambios sensibles siguen la regla de `passwd(1)`: para cambiar un secreto hay que demostrar que se conoce el valor actual. Las personas y los agentes pasan por la misma puerta, sin atajos de teclado. Además, los secretos se ocultan al leerlos, de modo que un agente puede seguir un valor sin verlo.

## La precondición `--current`

1. Quien llama entrega el texto plano actual con `--current -`, a través de la entrada estándar.
2. La CLI calcula su hash y lo compara con el resumen del valor almacenado.
3. Si coinciden, se escribe el cambio. Si no, se rechaza y se audita.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` lee un valor de la entrada estándar, lo que lo mantiene fuera del historial del shell y de la lista de procesos. Una llamada lee un solo valor, así que primero se quita el antiguo, y entonces `--current null` indica que no hay ninguno. Para un secreto por repositorio, los dos comandos son `rdc repo secret unset <repo> --key <KEY> --current -` y `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Un agente que nunca tuvo el valor antiguo no puede superar la puerta. La puerta impide la rotación silenciosa, impide sondear para obtener texto plano (la respuesta con el resumen no contiene ninguno) y detecta que se fije un valor de prueba desde una shell de producción.

Para rotar sin el valor antiguo, una persona en una terminal interactiva ejecuta `rdc config field rotate --pointer <pointer> --new -`, o pasa `--rotate-secret` a `rdc repo secret set`. Los agentes y los scripts sin terminal siguen necesitando `--current`.

Para listar los campos que quien llama debe tratar como sensibles, ejecuta `rdc config field list --sensitive --output json`. Devuelve cada plantilla de puntero y su tipo (`secret`, `credential`, `pii` o `identifier`).

### Pistas de siguiente acción

Una precondición fallida devuelve un objeto `errors[].next` en el sobre JSON. Un agente transmite `next.options[].run` tal cual a la persona en lugar de inventar un comando. La opción de rotación es para que la ejecute la persona, y se rechaza al agente. La estructura de los campos está en [Salida JSON](/es/docs/ai-agents-json-output#structured-next-action-hints).

## Redacción

Las lecturas como `config show`, `config field get` y `config edit --dump --redacted` devuelven marcadores en lugar de los campos secretos:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

El sufijo de 8 caracteres es un resumen corto. Distingue dos valores y no se puede revertir. `--reveal` solo funciona para una persona en una terminal interactiva. Los agentes son rechazados, y cada concesión o rechazo se audita.

El [chat del portal web](/es/docs/ai-console) también enmascara los secretos en la salida de las herramientas antes de que el modelo la lea. El redactor conoce los valores exactos de los secretos que la conversación ha abierto (los campos de configuración de tipo `secret` o `credential` y los secretos de repositorio registrados), ampliados a sus grafías habituales, y además enmascara los valores que coinciden con patrones de secretos conocidos, como pares clave-valor, indicadores de línea de comandos y credenciales dentro de URL. El modelo lee un marcador en lugar de cada valor.

Una segunda comprobación analiza todo el prompt saliente en busca de valores conocidos. Un valor que se haya escapado de la primera máscara se reemplaza ahí, y el evento se contabiliza como `secret_redacted_late`.

La persona que lee el chat sigue viendo la salida real. Cada valor enmascarado se dibuja como un chip con el texto «Oculto para la IA: » seguido de la etiqueta del secreto. Al hacer clic en el chip, el valor se muestra en ese mismo lugar. El valor procede de la copia de la salida que la página ya tiene, y no se realiza ninguna solicitud para obtenerlo.

El propio chat declara el límite: los secretos conocidos se ocultan a la IA, pero eso no garantiza que se oculten todos. Un secreto para el que el redactor no tiene ni valor ni patrón llega al modelo como texto plano, por lo que conviene mantener las credenciales fuera de los archivos y de la salida de los comandos siempre que sea posible ([secretos por repositorio](/es/docs/repositories-secrets)). Los secretos de menos de seis caracteres no siempre se enmascaran.

## Lo que Rediacc no aísla

Un fork empieza como una copia exacta del repositorio original. El código, los datos y los archivos `.env` son idénticos en el fork. Por tanto, una credencial de larga duración de un servicio de terceros (una clave de pagos, una clave de acceso a la nube) dentro del repositorio puede ser leída por un agente que trabaje en el fork, y el servicio de terceros no distingue el fork de producción.

| Límite | Responsable |
|---|---|
| Datos del repositorio, ámbito de acceso, salvaguardas de agentes, registro de auditoría, inyección de secretos en el despliegue | Rediacc |
| Código de la aplicación que usa secretos y credenciales incrustadas en una imagen | Desarrollador del repositorio |

La mitigación incorporada son los [secretos por repositorio](/es/docs/repositories-secrets). Viven aparte del disco del repositorio y no se copian a un fork, de modo que un fork arranca con un mapa de secretos vacío. La misma puerta `--current` los protege. Un archivo compose de un repositorio no puede hacer referencia a los secretos de otro.

Dos prácticas cierran las brechas restantes:

1. Mantén las credenciales de producción fuera de los archivos del propio repositorio. Un `.env` incluido en la imagen, o una credencial escrita en un volumen durante `up()`, se copia a todos los forks. Mueve las existentes a secretos por repositorio.
2. Restringe la red saliente de un fork cuando la aplicación lo permita. Un fork nuevo recibe la política `registry`: el propio fork no llega a nada exterior, y solo su demonio de Docker descarga imágenes. El propio fork puede seguir resolviendo nombres a través de los servidores de nombres de su máquina, y `none` también pone fin a eso. `rdc repo policy set <fork> --egress` la reduce a `none` o la amplía a una lista de hosts ([Salida de red de un fork](/es/docs/repositories-limits#fork-egress)).

## Relacionado

- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
- [Registro de auditoría](/es/docs/ai-agents-safety-audit)
- [Almacén de configuración cifrado](/es/docs/config-storage)
