---
title: 계정 보안 및 API
description: 로그인 방법, API 토큰, 세션, 권한 모델, CLI 인증.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: ko
sourceHash: "bd5d59b98548525d"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# 계정 보안 및 API

Rediacc는 포털에서는 사람을, 스크립트와 에이전트는 API 토큰으로, CLI는 기기 코드 흐름으로 인증합니다. 세 가지 권한 계층이 각자 할 수 있는 일을 정합니다.

## 로그인 방법

![Auth Flow](/img/account-auth-flow.svg)

- **암호.** 이메일과 암호.
- **매직 링크.** 이메일로 받는 암호 없는 링크이며 15분 동안 유효합니다.
- **2단계 인증.** 백업 코드가 있는 인증 앱(TOTP). 2단계 인증을 켜면 로그인에 암호 또는 매직 링크와 6자리 코드가 필요합니다.
- **연결된 계정.** **설정**에서 연결한 Google, GitHub, Microsoft, GitLab 계정으로 암호 없이 로그인할 수 있습니다. 이렇게 시작한 세션은 자격 증명을 바꾸기 전에 인증 앱 코드 같은 로컬 요소를 확인해야 합니다. 자세한 내용은 [싱글 사인온과 연결된 계정](/ko/docs/single-sign-on)를 참고하세요.

프로필, 암호, 2단계 인증은 [활동, 세션, 설정](/en/docs/account-security-activity)에서 관리합니다.

## API 토큰

API 토큰은 라이선스 활성화와 상태 점검 같은 머신 간 작업을 인증합니다.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. 포털에서 **API Tokens**를 열고 **Create**를 선택합니다.
2. 범위와, 선택적으로 팀을 고릅니다.
3. 토큰을 복사합니다. 값은 한 번만 표시됩니다.

토큰은 첫 요청의 IP 주소에 묶이고, 팀 하나로 제한할 수 있으며, 만든 사람이 조직을 떠나면 폐기됩니다.

### IP 주소가 바뀔 때

토큰은 자신의 주소가 아닌 주소에서는 거부됩니다. 예를 들어 ISP가 새 주소를 할당한 경우입니다.

- **2단계 인증이 켜진 대화형 터미널.** CLI가 6자리 코드를 묻고, 토큰을 새 주소로 옮기고, 명령을 다시 실행합니다. 이동에는 백업 코드를 받지 않습니다.
- **스크립트와 CI.** 명령이 실패하며 두 가지 해결책을 알려 줍니다. 대화형 터미널에서 `rdc auth status` 같은 `rdc` 명령을 한 번 실행하고 코드를 입력하거나, `rdc auth login`을 실행합니다.
- **2단계 인증이 꺼진 경우.** 토큰을 옮길 수 없습니다. `rdc auth login`이 새 토큰을 발급합니다.
- **잘못된 코드.** 15분 안에 잘못된 코드가 5번이면 이동이 잠기며, 처음에는 5분, 이후에는 매번 두 배로, 최대 1시간입니다. 4번 잠기면 다음 `rdc auth login`까지 토큰을 옮길 수 없습니다.

각 이동은 이전 주소와 새 주소와 함께 포털 활동 로그에 나타납니다.

## CLI 로그인

```bash
rdc auth login
```

명령은 코드와 `/account/authorize` 같은 주소를 출력합니다. 브라우저에서 코드를 승인하면 로그인이 완료되며, 헤드리스 머신에서도 동작합니다. 자동화에는 `rdc auth login --token -`으로 토큰을 넘기거나 `REDIACC_TOKEN`을 설정하세요.

[구성 스토리지](/en/docs/config-storage)는 로그인된 계정에 묶이고 10분 뒤에 만료되는 별도의 승인을 사용합니다. [보안 모델](/en/docs/security-model)은 누가 무엇을 볼 수 있는지 설명합니다.

## 세션

| 세션 | 수명 | 갱신 |
|---|---|---|
| 액세스 | 15분 | 리프레시 세션을 통해 자동 |
| 리프레시 | 7일 | 사용할 때마다 순환 |
| 상승 | 10분 | 재인증 필요 |

상승 세션은 민감한 작업을 지킵니다. 암호와 이메일 변경, 2단계 인증 설정, 소유권 이전, 파괴적인 관리자 작업입니다.

## 권한 계층

![Permission Flow](/img/account-permission-flow.svg)

1. **시스템 역할.** 시스템 관리 접근.
2. **조직 역할.** 소유자, 관리자, 구성원.
3. **팀 역할.** 팀 관리자 또는 구성원. 조직 소유자와 관리자는 팀 검사를 건너뜁니다.

팀 리소스에 대한 요청은 적용되는 모든 계층을 통과해야 합니다.

## AI 에이전트

`rdc`는 환경 신호와 프로세스 조상 관계로 각 호출을 사람 또는 에이전트로 분류합니다. 에이전트는 축소된 권한 집합을 받으며, 모든 결정은 CLI의 로컬 감사 로그, 즉 `rdc`가 실행되는 머신의 파일에 기록됩니다. 로그는 `rdc config audit verify`로 확인하세요. 전체 표는 [AI 에이전트 안전과 가드레일](/ko/docs/ai-agents-safety)에 있습니다.

## 관련 문서

- [계정 관리](/en/docs/account-management)
- [활동, 세션, 설정](/en/docs/account-security-activity)
- [싱글 사인온과 연결된 계정](/ko/docs/single-sign-on)
- [보안 모델](/en/docs/security-model)
- [릴리스 채널](/en/docs/release-channels)
