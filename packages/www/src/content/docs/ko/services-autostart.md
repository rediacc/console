---
title: "부팅 시 자동 시작"
description: "머신이 부팅될 때 리포지토리를 마운트하고 서비스를 자동으로 시작합니다."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: ko
sourceHash: "fb5985e3fa2c7bbb"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# 부팅 시 자동 시작

자동 시작이 없으면 머신을 재부팅한 뒤 리포지토리를 직접 마운트하고 시작해야 합니다. 자동 시작을 켜면 머신이 부팅할 때 리포지토리를 마운트하고, Docker 데몬을 시작하고, `up()`을 실행합니다. 종료할 때는 `down()`을 실행하고 데몬을 멈춘 뒤 암호화된 볼륨을 닫습니다.

자동 시작을 켜면 리포지토리의 키 파일이 머신의 디스크에 저장됩니다. 그러면 머신의 root 권한을 가진 사람은 누구나 암호 없이 리포지토리를 마운트할 수 있습니다. 먼저 위협 모델에 비추어 따져 보세요.

## 켜기와 끄기

```bash
rdc repo admin autostart enable my-app    # asks for the repository passphrase
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

자동 시작이 켜져 있어도 암호는 계속 사용할 수 있습니다. 끄면 저장된 키가 삭제됩니다.

## 머신 간 전송 후

`repo push`, `repo pull` 또는 마이그레이션을 하고 나면 새 머신의 키 파일이 더 이상 맞지 않습니다. 자동 시작이 켜져 있으면 `rdc repo up`이 이를 감지해 키 파일을 다시 만들고 `Refreshing keyfile credential for <guid>`를 출력합니다. 암호는 바뀌지 않습니다. 자동 시작이 꺼져 있으면 이 검사는 건너뛰며, 실패해도 배포는 막히지 않습니다.

## 부팅 후 복구

주기적으로 도는 조정기가 부팅 뒤에 내려간 리포지토리를 복구합니다. [자동 시작 및 복구](/en/docs/autostart-recovery)를 참고하세요.

## 관련 문서

- [서비스](/en/docs/services)
- [자동 시작 및 복구](/en/docs/autostart-recovery)
- [리포지토리](/en/docs/repositories)
