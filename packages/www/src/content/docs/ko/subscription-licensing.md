---
title: "구독 및 라이선스"
description: "요금제, 머신 슬롯, 리포지토리 라이선스가 맞물리는 방식과, CLI에서 라이선스를 확인하고 갱신하는 방법."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: ko
sourceHash: "723426e0d1bf8f34"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# 구독 및 라이선스

라이선스는 구독이 몇 대의 머신을 다루는지, 그리고 리포지토리를 만들고, 크기를 조정하고, 백업할 수 있는지를 정합니다. 세 부분이 협력합니다. 계정 서버는 라이선스에 서명하고 사용량을 추적합니다. 워크스테이션의 `rdc`는 라이선스를 요청해서 SSH로 머신에 설치합니다. 각 머신의 Rediacc 에이전트는 계정 서버를 호출하지 않고 설치된 라이선스를 로컬에서 검증합니다.

## 두 종류의 한도

- **플로팅 라이선스**는 동시에 활성 상태인 머신을 셉니다. 머신은 서버를 생성, 복사, 이동 또는 복원하거나 라이선스를 갱신하는 동안과 그 후 5시간 동안 슬롯을 쥡니다. 아무것도 바뀌지 않는 라이선스 갱신은 슬롯을 쥐지 않습니다. 2027년 1월 17일부터 라이선스 하나는 역월(UTC) 기준으로 한 달에 최대 5대의 서로 다른 머신을 담당하며, 무료로 제공되는 플랜에서는 머신 슬롯당 3대입니다. [머신 슬롯과 클러스터](/en/docs/subscription-licensing-slots)를 참고하세요.
- **리포지토리 라이선스**는 리포지토리 하나를 머신 하나에서 허가하는 서명된 파일입니다. 요금제 한도와 만료를 담고 있습니다. [각 작업에 필요한 것](/en/docs/subscription-licensing-operations)을 참고하세요.

요금제 한도는 공유 패키지의 표 하나에서 나오며, [요금 페이지](/en/pricing)의 플로팅 라이선스와 팀 칸이 같은 표와 일치하는지는 테스트로 확인합니다. 플로팅 라이선스 하나로 한 번에 머신 한 대를 활성화합니다.

| 플랜 | 플로팅 라이선스 | 라이선스당 머신 수 | 리포지토리 크기 (GB) | 월별 설정 횟수 | 사용자 | 리포지토리 | 머신당 CPU | 라이선스당 월 가격 (USD) |
|---|---|---|---|---|---|---|---|---|
| 무료 라이선스 | 1 | 1 | 3 | 0 | 1 | 1 | 16 | 무료 |
| 무료 | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | 무료 |
| Professional | 1~{{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1~{{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | 제한 없음 | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} 이상 | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | 제한 없음 | 제한 없음 | 제한 없음 | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

Enterprise의 리포지토리 크기와 월별 설정 횟수는 기본값이며, Enterprise 견적에서 늘릴 수 있습니다.

## 리포지토리 명령에 라이선스가 적용되는 방식

1. `rdc auth login`으로 로그인합니다.
2. `rdc repo create`나 `rdc repo up` 같은 리포지토리 명령을 실행합니다.
3. 필요한 라이선스가 없거나 만료되었다면 `rdc`가 계정 서버에서 새 라이선스를 요청합니다.
4. `rdc`가 서명된 라이선스를 머신에 기록하고, 머신은 작업을 계속하기 전에 이를 로컬에서 검증합니다.

라이선스가 없는 상태로 처음 라이선스가 필요한 작업을 하면 대화형 터미널에서 인증 인계가 시작됩니다. CLI가 URL을 출력하고, 브라우저를 열어 보고, 승인 뒤에 한 번 재시도합니다. 비대화형 환경은 브라우저를 기다리지 않습니다. 대신 범위가 지정된 토큰이 필요합니다.

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

환경에 `REDIACC_TOKEN`과 `REDIACC_ACCOUNT_SERVER`를 설정하는 것도 동작합니다. 자동화에 필요한 작업으로 토큰의 범위를 정하세요. 워크스테이션과 서버의 역할 분담은 [CLI와 서버 에이전트](/en/docs/rdc-vs-renet)를 참고하세요.

## 체험과 무료 플랜 대체

새로 가입하면 Professional 또는 Business의 14일 무료 체험이 시작됩니다. 가입할 때 신용카드를 받으며 체험이 끝날 때에야 첫 결제가 이루어지므로, 그 전에 해지하면 비용이 들지 않습니다. 고객당 체험은 한 번입니다.

무료 플랜(요금이 없는 등록 계정)은 상시 하한이며 가입 선택지로 제공되지 않습니다. 구독이 끝나면 계정이 그곳으로 내려갑니다. 해지한 체험, 해지한 유료 요금제, 실패한 결제가 그렇습니다. 체험 모델 이전에 만든 계정은 무료 플랜 접근을 유지합니다. 구독이 끝난 뒤에도 실행 중인 리포지토리는 계속 동작합니다. 무엇이 언제 멈추는지는 [각 작업에 필요한 것](/en/docs/subscription-licensing-operations)을 참고하세요.

Edge 채널의 계정은 두 배의 한도로 무료 플랜에서 실행되며 유료 요금제를 구매할 수 없습니다. [릴리스 채널](/en/docs/release-channels)을 참고하세요.

## 라이선스 확인과 갱신

구독 상태나 머신 하나의 상태를 표시합니다.

```bash
rdc plan status
rdc plan status -m <machine>
```

머신의 리포지토리 하나의 라이선스를 갱신합니다.

```bash
rdc plan refresh -m <machine> --repo <repo>
```

`--repo` ref는 로컬 `rdc` 구성에서 해석되어야 합니다. 머신에는 있지만 구성에는 없는 리포지토리는 실패로 보고됩니다. 갱신 상태를 포함한 설치된 라이선스의 세부 정보는 `rdc machine status <machine> --licenses`를 실행하세요.

## 평가 라이선스

계정 설정의 Trials 탭(**/account/eval-licenses**)은 조직에 발급된 평가 라이선스를 나열하며, 대개 개념 증명을 진행하는 Rediacc 파트너가 발급합니다. 각 행에는 에디션, 발급일, 남은 일수가 있는 만료일, 상태가 표시됩니다. **Download**는 활성 평가의 라이선스 파일을 저장하며 만료 후에는 비활성화됩니다. 만료는 완전한 중단입니다. 이메일 알림은 [포털 공지와 이메일 알림](/en/docs/portal-notifications)의 평가 만료 환경설정을 따릅니다.

## 관련 문서

- [머신 슬롯과 클러스터](/en/docs/subscription-licensing-slots)
- [각 작업에 필요한 것](/en/docs/subscription-licensing-operations)
- [머신의 라이선스 갱신](/en/docs/subscription-licensing-renewal)
- [라이선스 체인과 위임](/en/docs/license-chain)
- [온프레미스 설치](/en/docs/on-premise)
