---
title: 구성 구조
description: CLI 구성 파일, 각 섹션의 내용, 안전하게 편집하는 방법
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: ko
sourceHash: "498de775a1d24bed"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# 구성 구조

각 구성은 `~/.config/rediacc/`에 있는 JSON 파일 하나입니다. 기본값은 `rediacc.json`이며, 이름이 있는 구성은 그 이름을 파일 이름으로 씁니다(`production.json`). 필드는 목적별로 묶여 있고, 최상위 `schemaVersion`(현재 `3`) 덕분에 CLI는 이해하지 못하는 파일을 거부할 수 있습니다.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## 섹션

| 섹션 | 내용 |
|---|---|
| `id`, `version` | 고정된 UUID와, 변경할 때마다 증가하며 구성 저장소에서 동시 편집을 탐지하는 데 쓰이는 카운터 |
| `defaults` | `machine`, `language`, `universalUser` 같은 민감하지 않은 기본값 |
| `credentials` | SSH 키 쌍, known hosts, DNS API 토큰 |
| `resources.machines` | 머신별 SSH 연결 정보 |
| `resources.repositories` | 각 리포지터리의 GUID와 디스크 키 |
| `resources.backupStrategies` | 일정, 모드, 보존, 대상 |
| `infra` | 인증서와 DNS 설정 |
| `encryption.mode` | `plaintext`(기본값) 또는 `master-password` |
| `remote` | 구성이 [암호화된 구성 저장소](/ko/docs/config-storage)에 동기화될 때만 존재 |

`master-password`를 쓰면 각 시크릿이 개별적으로 암호화되며, 명령이 시크릿을 읽을 때만 프롬프트가 나타나므로 `rdc machine list`는 암호를 묻지 않습니다.

## 안전하게 편집

텍스트 편집기보다 CLI를 사용하세요.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set`은 값 하나를 바꿉니다. 민감한 필드에는 이전 값을 알고 있음을 증명하는 `--current`가 필요합니다.
- 시크릿은 절대로 명령줄에 쓰지 않습니다. `-`는 표준 입력에서 값을 읽으므로 값이 셸 기록과 프로세스 목록에 남지 않습니다. 한 번의 호출은 값 하나만 읽으므로 `config field unset`으로 이전 값을 먼저 제거하고, 그다음에 `--current null`로 값이 없음을 알립니다. 포트 번호처럼 시크릿이 아닌 값은 명령줄에 두어도 됩니다.
- `config edit`은 사람을 위한 마스킹된 편집기를 엽니다. `--dump`는 스크립트와 에이전트가 쓰기에 안전한 읽기 전용 사본을 출력합니다.
- `config audit`은 모든 변경, 거부, reveal을 나열합니다.

이 파일에는 SSH 키, 디스크 키, 토큰이 들어 있으므로 `0600` 권한으로 기록됩니다. 공유하거나 커밋하지 마세요. 민감한 필드는 [기본적으로 마스킹](/ko/docs/ai-agents-safety)되며, 대화형 터미널에서 `--reveal`을 줄 때만 평문으로 나타납니다.

## 동기화된 구성

동기화된 구성은 암호화된 내용만 보내며, 서버는 이전 값을 증명하지 않고 민감한 값을 바꾸려는 쓰기나 보호된 필드를 없애는 쓰기를 거부합니다. [구성 스토리지 보안](/ko/docs/config-storage-security)과 [보안 모델](/ko/docs/security-model)을 참고하세요.

## 관련 문서

- [아키텍처](/ko/docs/architecture)
- [구성 스토리지](/ko/docs/config-storage)
- [등록과 동기화](/ko/docs/config-storage-sync)
