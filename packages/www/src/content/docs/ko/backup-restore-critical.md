---
title: "핵심 등급 백업"
description: "하루가 아니라 몇 분만 잃어야 하는 리포지터리의 보호 목표를 선언하고, 훅으로 애플리케이션을 정지시키고, 셀 크기를 조정합니다."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: ko
sourceHash: "ee55e3ed023ec27a"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# 핵심 등급 백업

하루가 아니라 몇 분만 잃어야 하는 리포지터리는 보호 목표를 선언합니다. 그러면 스냅샷이 짧은 주기로 실행되고, 바뀐 셀만 업로드되며, 계정이 목표를 감시합니다.

## 목표 선언

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. `rdc backup churn`으로 리포지터리가 얼마나 바뀌는지 측정합니다. 결과로 예상치와 셀 크기 권장값을 얻습니다.
2. 리포지터리 하나의 목표는 `--repo-rpo <repo>=<duration>`으로, 전략이 다루는 모든 리포지터리의 목표는 `--rpo <duration>`으로 선언합니다(최소 `5m`, `none`은 해제).
3. 명령이 출력하는 월간 비용 추정을 읽습니다. 측정하지 않은 리포지터리는 `churn`을 실행하거나 `--no-estimate`를 주기 전까지 거부됩니다. `--dry-run`은 기록하지 않고 변경을 보여 줍니다.

목표는 손실 기간입니다. 복원으로 되살릴 수 있는 마지막 변경과 장애 사이의 시간이며 업로드 시간을 포함합니다. 스냅샷이 성공하더라도 목표보다 늦게 끝난 실행은 미달입니다. `rdc machine health`는 목표 옆에 달성한 수치를 보여 줍니다.

바뀌지 않은 리포지터리는 새 스냅샷 대신 `unchanged` 실행을 기록합니다. 모든 실행에는 기한이 있으므로, 멈춘 실행은 종료되고 미달로 칩니다. 한 머신의 리포지터리는 실행 슬롯 하나를 공유합니다.

## 목표 미달 알림

목표가 있는 스트림은 다음 실행이 늦어졌거나 마지막 세 번의 실행이 미달했을 때 자체 알림을 보내며, 스트림당 6시간에 최대 한 번입니다. 알림은 목표, 달성한 수치, 이유를 알려 줍니다. 탐지는 매시간 실행되므로 알림이 미달보다 최대 한 시간 늦을 수 있습니다. 목표가 없는 스트림은 일일 요약에 남습니다.

## 백업 전 훅

리포지터리는 선택적인 Rediaccfile 함수 두 개로 동결 전후에 애플리케이션을 정지시킬 수 있습니다.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

핫 실행에서는 `backup_prepare`가 실행되고, 파일 시스템이 동결되며, `backup_finish`는 prepare가 실패한 뒤에도 항상 실행됩니다. 업로드는 `backup_finish`가 반환된 뒤에야 시작되므로 업로드 중에는 애플리케이션이 붙들려 있지 않습니다. 각 함수는 기본 30초(최대 300초) 뒤에 제한 시간을 넘기며 그 이후에는 강제 종료됩니다. 훅을 사용한 스냅샷은 `app-quiesced`로, 사용하지 않은 스냅샷은 `crash-consistent`로 기록됩니다. 콜드 실행은 훅을 사용하지 않습니다.

훅은 리포지터리 코드이며 백업 자격 증명 없이 실행됩니다. 실패하거나 제한 시간을 넘긴 훅은 기록되고 보고되며, 애플리케이션이 아직 정지된 상태일 수 있으므로 finish가 제한 시간을 넘기면 즉시 알립니다.

## 셀 크기

기본 셀은 4MiB입니다. 메일 저장소처럼 작고 흩어진 쓰기가 있는 리포지터리는 1MiB에서 훨씬 적은 바이트를 업로드하며, 크고 모인 쓰기는 더 작은 셀로 얻는 것이 없습니다. `rdc backup churn`이 크기를 권장하고 `--repo-cell-size mail=1M`이 `strategy set`에서 이를 적용합니다.

셀 크기를 바꾸면 리포지터리가 다시 시드됩니다. 모든 셀이 다시 업로드되고, 보존 정책이 이전 체인을 버릴 때까지 사용 중으로 과금되며, 이전 격자의 포크는 중복 제거가 되지 않습니다. 예약된 실행이 스스로 격자를 바꾸지는 않습니다. 이미지를 262,144개보다 많은 셀로 자르게 되는 크기는 거부됩니다.

## 관련 문서

- [보존과 스토리지](/en/docs/backup-restore-retention)
- [예약 백업](/en/docs/backup-restore-schedules)
- [검증과 복구](/en/docs/backup-restore-verify)
