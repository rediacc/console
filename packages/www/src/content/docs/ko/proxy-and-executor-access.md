---
title: 실행기 접근과 머신 패스
description: 사람과 명령 서비스가 머신에 접근하는 방식, 그리고 SSH 키가 연결할 수 있는 주소를 제한하는 방법
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: ko
sourceHash: "2db6e84fc71217bb"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# 실행기 접근과 머신 패스

사람과 명령 서비스는 수명이 짧은 패스로 머신에 접근하며, 조직은 각 SSH 키가 연결할 수 있는 네트워크 주소를 제한할 수 있습니다. 실행 모델은 [프록시와 실행기](/ko/docs/proxy-and-executor)를 참고하세요.

## 머신 패스

머신 패스는 약 8시간 유효한 SSH 인증서로, 조직 관리자가 보관하는 인증 기관이 서명합니다. 머신은 개별 키가 아니라 인증 기관을 신뢰합니다. 제거된 구성원은 패스가 만료될 때 머신 접근을 잃으며, 비상 차단을 쓰면 즉시 잃습니다.

## 호스트 ID 기록

명령 서비스는 호스트 키가 기록된 머신에만 연결합니다. 호스트 키가 바뀌면 관리자가 새 키를 확인하기 전까지 거부됩니다.

```bash
rdc machine scan-keys <machine>
```

`--dry-run`은 기록하지 않고 스캔만 보여 줍니다. 웹 콘솔에서도 같은 단계를 제공하며, 확인용으로 핑거프린트를 보여 줍니다.

## 소스 주소 제한

구성의 `access` 섹션에는 SSH 키에 허용되는 IPv4와 IPv6 범위가 있으며, 구성 전체, 키별, 머신별로 설정할 수 있습니다. 그러면 머신은 실행기가 연결해 오는 주소에서 온 키만 받아들입니다.

1. 호스팅 실행기의 범위와 함께 키를 등록합니다.

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   두 범위는 호스팅 실행기에서 관찰된 송신 범위이며 공개된 목록이 아니므로 바뀔 수 있습니다.

2. 키를 머신에 할당합니다.

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6`, `--clear-ranges`로 그 머신의 범위를 조정합니다.

3. 미리 본 다음, 접근 규칙을 머신에 기록합니다.

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. 적용 중인 규칙은 `rdc machine access show <machine>`로 확인합니다.

`machine setup`이 접근 규칙을 다시 적용하므로, 다시 만든 머신도 제한을 되찾습니다.

## 거부된 푸시

| 오류 | 의미 | 조치 |
|---|---|---|
| `ACCESS_LOCKOUT` | 현재 사용 중인 키의 범위 밖에 현재 주소가 있어서, 푸시하면 현재 SSH 세션이 잠깁니다. 아무것도 기록되지 않았습니다. | 현재 주소를 범위에 추가하거나, 허용된 주소에서 푸시하세요 |
| `ACCESS_FILE_CHANGED` | 그사이 머신의 파일이 바뀌었습니다. 아무것도 적용되지 않았습니다. | 푸시를 다시 시도하세요 |

## 관련 문서

- [프록시와 실행기](/ko/docs/proxy-and-executor)
- [보안 모델](/ko/docs/security-model)
- [웹 콘솔](/ko/docs/web-console)
