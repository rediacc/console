---
title: "온프레미스 라이선스"
description: "온프레미스 서버가 위임 인증서로 라이선스를 받는 방식과, 이를 적용, 갱신, 문제 해결하는 방법."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: ko
sourceHash: "1b2e28f4417b433d"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# 온프레미스 라이선스

온프레미스 서버는 상위에서 서명한 위임 인증서에 따라 로컬에서 라이선스를 발급합니다. 인증서는 서버 자신의 서명 키를 허가하고 구독의 요금제 한도 안에 머물게 합니다. 암호학적 설계는 [라이선스 체인과 위임](/en/docs/license-chain)에 있습니다. 이 페이지는 운영을 다룹니다.

## 구독 하나에 설치 하나

구독에는 활성 위임 인증서가 최대 하나 있습니다. 각 설치는 자체 로컬 원장으로 한도를 강제하므로, 인증서가 하나 더 있으면 조정할 방법 없이 할당량이 곱절이 됩니다. 스테이징, 재해 복구, 다른 리전 같은 별도 환경에는 각각 구독 하나가 필요합니다. 두 번째 활성 인증서를 만들면 기존 인증서를 알리면서 거부되며, 갱신(체인을 유지) 또는 폐기 후 다시 만들기(체인을 초기화) 중에서 선택하게 됩니다.

## 인증서가 도착하는 방식

설치가 머신에서 서명 키를 생성하고, 로그인된 계정이 정확히 그 키에 대한 인증서를 발급합니다. 설치에는 위임 인증서를 발급할 수 있는 로그인이 필요합니다. 오래된 로그인이나 그 범위가 없는 구성원은 소유자나 관리자로서 2단계 인증과 함께 `rdc auth login`을 다시 실행하라는 안내를 받습니다. 인증서는 포털의 **인증서**에서도 만들 수 있습니다. 계정 서버로 가는 경로가 없는 머신은 [온프레미스 오프라인과 CLI](/en/docs/on-premise-offline)를 참고하세요.

## 인증서 교체 또는 갱신

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

명령은 인증서를 실행 중인 서버에 전달하고, 서버는 이를 검증하고 응답합니다. 계정 서버로 아웃바운드 HTTPS가 가능한 서버는 설치할 때 만든 갱신 전용 토큰으로 만료가 가까워지면 자동으로 갱신합니다. 갱신이 실패하면 만료될 때까지 현재 인증서를 유지하고 나중에 다시 시도합니다.

## 인증서가 거부될 때

서버는 부팅할 때 형식이 잘못되었거나, 다른 키용으로 발급되었거나, Rediacc가 서명하지 않은 인증서를 거부합니다. 그러면 서버는 인증서를 따로 치워 두고 계속 실행되며 라이선스에 서명하지 않습니다. 라이선스 요청에는 503 `DELEGATION_CERT_REFUSED`로 응답하고, `rdc server status`는 `cert REFUSED (reason)`을 표시합니다. 상태에는 무료 티어도 표시되지만, 이 상태의 서버는 무료 라이선스 요청을 Rediacc에 전달할 수만 있으며 이를 위해 인터넷 연결이 필요합니다. 유효한 인증서로 `rdc server cert apply`를 실행해 복구하세요.

만료된 인증서는 다릅니다. 인증서는 로드된 상태로 남지만 이때도 서버는 라이선스에 서명하지 않으며, 라이선스 요청에는 503 `DELEGATION_CERT_EXPIRED`로 응답합니다. 머신은 같은 인증서로 이전에 발급된 라이선스도 거부합니다. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` 및 예약 백업은 유효한 인증서를 적용하고 라이선스를 갱신할 때까지 중단됩니다. `repo up`, `repo exec`, `repo down` 및 재시작 후 자동 시작은 계속 작동하며, 실행 중인 서비스는 계속됩니다.

| 사유 | 원인 |
|---|---|
| `malformed` | 파일이 유효한 인증서가 아님 |
| `bad-signature` | 구성된 상위 키로 서명되지 않음 |
| `wrong-key` | 이 서버의 키가 아닌 다른 키용으로 발급됨 |
| `expired` | 이미 유효 기간이 지남 |
| `not-newer` | 현재 적용 중인 인증서보다 새롭지 않음 |
| `other-subscription` | 다른 구독에 속함 |
| `chain-ahead`, `chain-fork` | 서버의 로컬 발급 원장과 일치하지 않음 |
| `no-upstream-key` | 서버에 검증할 상위 키가 없음 |

## 보안 특성

위임 모델은 위조된 라이선스(서버는 요금제 한도 안에서만 서명), 배포 간 인증서 공유(갱신된 인증서는 이를 요청한 서버의 체인에만 맞음), 여러 설치를 통한 할당량 우회(구독당 인증서 하나), 체인 롤백에 맞서 방어합니다. 갱신 토큰은 갱신 권한만 부여합니다.

유출된 온프레미스 개인 키에 대해서는 방어하지 못하며, 이 키는 인증서가 만료될 때까지 라이선스에 서명할 수 있습니다. 인증서를 폐기하고, 새 키에 대한 새 인증서를 발급하고, 이전 키로 서명된 라이선스는 의심스러운 것으로 취급하세요. 상위 마스터 키가 신뢰의 뿌리입니다.

## 관련 문서

- [온프레미스 설치](/en/docs/on-premise)
- [온프레미스 오프라인과 CLI](/en/docs/on-premise-offline)
- [라이선스 체인과 위임](/en/docs/license-chain)
- [구독 및 라이선스](/en/docs/subscription-licensing)
