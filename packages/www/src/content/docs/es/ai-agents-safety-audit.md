---
title: Registro de auditoría de las acciones de agentes de IA
description: Lee y verifica el registro de auditoría local, a prueba de manipulación, que anota cada modificación de la configuración, cada rechazo y cada revelación hecha mediante rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: es
sourceHash: "e4ad9668090b51c9"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Cada cambio de la configuración, cada rechazo y cada concesión de `--reveal` hechos mediante `rdc` escriben una línea en un registro de auditoría local. Cada línea lleva el hash de la anterior, así que editar o borrar cualquier línea rompe la cadena de todas las siguientes. El registro nunca contiene valores secretos, por lo que se puede compartir con un revisor de seguridad o adjuntar a un informe de error. La cadena tiene un límite: el registro es un archivo en el ordenador donde se ejecuta `rdc`, así que quien controle ese ordenador aún podría sustituir el archivo entero.

## Qué anota una línea

Cada línea es JSON con la hora, el actor (`human`, o `agent` con las señales que lo identificaron), el comando, las rutas de configuración afectadas, el resultado y el hash de la línea anterior. El resultado es `ok`, `refused` (con un motivo) o `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

El registro está en el directorio de configuración de Rediacc del usuario, solo lo puede leer ese usuario y rota a los 10 MB. En las organizaciones que usan el almacén de configuración cifrado, el servidor mantiene una segunda cadena por organización y día.

## Leer el registro

1. Lista las entradas recientes: `rdc config audit log --since 24h`.
2. Acota por ruta: `rdc config audit log --path '/credentials/*'`.
3. Muestra solo las acciones de agentes: `rdc config audit log --actor agent`.
4. Sigue las entradas nuevas en directo: `rdc config audit tail` (Ctrl+C lo detiene).

## Verificar la cadena

Ejecuta `rdc config audit verify`. Informa de que la cadena está intacta en N entradas, o de la primera línea en la que el archivo fue editado o está dañado.

## Lo que el registro nunca contiene

- Valores secretos en texto plano, frases de contraseña, tokens y claves SSH.
- Los valores antiguo y nuevo de una comprobación `--current` fallida. Solo aparece el prefijo de 8 caracteres del hash.

## Relacionado

- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
- [Secretos, redacción y forks](/es/docs/ai-agents-safety-secrets)
- [Modelo de seguridad](/es/docs/security-model)
