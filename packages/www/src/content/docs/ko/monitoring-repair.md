---
title: "모니터링: 복구"
description: "머신과 리포지터리 상태 발견 사항에 대한 안전한 수정을 적용하고, 유지 관리 시간대를 설정하고, ACME 챌린지 충돌을 해결합니다."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: ko
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# 모니터링: 복구

`rdc machine health`는 보고만 합니다. `rdc machine repair`는 안전한 수정이 있는 발견 사항에 대해 작업한 뒤 머신을 다시 점검합니다. 각 수정은 먼저 발견 사항이 여전히 있는지 확인하므로, 두 번째 실행은 할 일이 없다고 보고합니다.

## 복구 실행

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. `--dry-run`으로 실행해 실행될 내용을 나열합니다.
2. 옵션 없이 실행해 기본으로 허용된 수정을 적용합니다.
3. 마지막의 재점검을 읽습니다. 종료 코드는 남은 것이 없으면 `0`, 경고나 운영자 전용 항목이 남으면 `1`, 오류나 치명적 발견 사항이 남거나 수정이 실패하면 `2`입니다. 복구는 `3`으로 종료하지 않습니다.

각 작업은 `rediacc-repair` 태그로 머신 저널에 기록되며 `--output json`의 `actions` 배열에 나열됩니다.

## 수정 등급

| 등급 | 동작 |
|---|---|
| `auto-safe` | 기본으로 실행 |
| `auto-with-backup` | `--with-backup`을 줄 때만, 스냅샷이 성공한 뒤에 실행. 스냅샷이 실패하면 수정이 취소됨 |
| `operator-only` | 절대 실행하지 않음. 명령이 직접 실행할 내용을 출력 |

이름이 있는 데이터를 삭제하거나 비용이 드는 것은 모두 `operator-only`입니다.

| 발견 사항 | 수정 |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | trim 후 중지된 컨테이너, 매달린 볼륨, 사용하지 않는 이미지를 정리 |
| `container.unhealthy`, `container.restart-loop` | 컨테이너 재시작 |
| Rediacc 서비스가 교체된 이전 버전을 아직 실행 중(코드가 `.binary.replaced`로 끝남) | 영향을 받는 리포지터리 서비스를 재시작(유지 관리 시간대에서만) |
| `cert.expiry.near` | 갱신을 다시 시도하도록 프록시를 재시작 |
| `acme.challenge.cname-shared` | ACME 앵커 레코드 추가(아래) |
| `repo.health.warning`, `repo.health.error` | 리포지터리의 `repair()` 실행 |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | 실행할 명령으로 출력 |

SMART 실패, 온도, 메모리, 실패한 백업 검증처럼 수정이 없는 발견 사항은 보고만 합니다. 정리는 Hub 사용자 홈을 건드리지 않습니다.

## 유지 관리 시간대

일부 수정은 머신의 유지 관리 시간대 안에서만 실행되며, UTC로 `HH:MM-HH:MM`으로 씁니다(자정을 넘을 수 있음). 시간대가 없는 머신은 이를 스스로 실행하지 않습니다.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override`는 시간대 전용 수정을 직접 실행합니다.

## 리포지터리 복구

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

이 명령은 Rediaccfile이 선언한 `repair()` 함수를([서비스](/ko/docs/services)) 같은 등급으로 실행합니다. 선언이 없는 `repair()`는 `operator-only`이며 프롬프트 뒤에 또는 `--yes`를 줄 때만 실행됩니다. 이후 상태를 다시 점검하며 종료 코드는 최종 수준을 따릅니다. `0`은 정상 또는 점검 없음, `1`은 경고, `2`는 오류 또는 실패한 복구입니다.

## ACME 챌린지 충돌

CNAME인 와일드카드 DNS 레코드는 모든 `_acme-challenge.<host>` 이름이 그것을 따르게 하므로 인증서 갱신이 충돌합니다. 수정은 프록시의 Cloudflare 토큰으로 충돌하는 각 이름에 값이 `rediacc-acme-anchor`인 TXT 레코드를 추가한 뒤 프록시를 재시작합니다. 기존 레코드는 절대 바꾸지 않습니다. `rdc machine infra push` 중에도 실행됩니다.

`_acme-challenge.mail.example.com`이 다른 영역을 가리키는 것처럼 의도한 위임이라면, 인증서 이름을 프록시의 `config.env`에 있는 `ACME_DELEGATED_NAMES`에 나열하세요. 나열된 이름은 앵커되지도 보고되지도 않습니다. 사용할 수 있는 Cloudflare 토큰이 없으면 위임은 발견 사항을 `operator-only`로 남깁니다. 점검이 이름을 해석하지 못하면 `acme.challenge.unknown`을 경고로 보고합니다.

## 관련 문서

- [모니터링](/ko/docs/monitoring)
- [서비스](/ko/docs/services)
- [리포지터리](/ko/docs/repositories)
