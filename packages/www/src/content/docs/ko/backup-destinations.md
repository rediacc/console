---
title: "백업 대상"
description: "각 백업 전략을 둘 이상의 저장소로 보내고, 가장 좋은 스냅샷을 가진 저장소에서 복원하고, 대상마다 상태 행 하나를 읽습니다."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: ko
sourceHash: "cdc6acbdaa08f607"
sourceCommit: "78e85ff14509a3c49a30d39e88c6c70d35e5afa2"
---

# 백업 대상

백업 전략은 둘 이상의 저장소에 쓸 수 있습니다. 각 대상은 자체 스냅샷과 상태 행을 가진 별도의 복구 지점이므로, 실패하는 저장소가 다른 저장소를 망치는 일은 없습니다. 모든 저장소는 하나의 계정에 속합니다.

## 저장소

모든 구독에는 `home`이라는 저장소가 있으며, 저장소를 지정하지 않은 대상은 이곳에 씁니다. 두 가지 종류를 더 등록할 수 있습니다.

- `hosted-r2`: 두 번째 호스팅 리전. 등록에는 id와 리전이 필요합니다.
- `customer-s3`: S3, RustFS 또는 S3 호환 서비스의 버킷. 등록에는 id, HTTPS 엔드포인트, 버킷, 서명 리전(기본값 `us-east-1`), 액세스 키 쌍 하나가 필요합니다.

머신은 고객 버킷의 키를 절대 보유하지 않으며, 저장소 하나에 대한 수명이 짧은 URL만 받습니다.

등록은 `rdc` 명령이 아니라 계정 API 호출입니다. `POST /backups/stores`는 등록하고, `GET /backups/stores`는 나열하고, `DELETE /backups/stores/<id>`는 폐기합니다. 변경에는 현재 조직 소유자나 관리자가 만든 `backup:manage` 범위의 API 토큰이 필요하고, 나열에는 `backup:read`가 필요합니다. 각 변경은 감사되며 어떤 목록도 시크릿을 보여 주지 않습니다.

서버는 저장소를 받아들이기 전에 검사합니다. 체크섬을 강제하지 않는 저장소는 거부되고, 엔드포인트는 내부 네트워크 밖의 443번 포트 HTTPS여야 하며, 삭제를 거부하는 저장소는 정리가 비활성화된 상태로 등록됩니다. 기존 id를 다시 등록하면 그 자격 증명이 교체됩니다. 활성화된 대상이 이름을 지정한 저장소는 폐기할 수 없고, `home`은 폐기할 수 없습니다.

요금제가 `home`을 포함한 저장소 수를 제한합니다. 무료 라이선스 1, 무료 2, Professional 3, Business 5, Enterprise 10.

## 대상의 저장소 지정

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>`에는 `--destination`이 필요하며 기본값은 `home`입니다. 한 전략의 활성화된 대상 둘이 같은 저장소를 지정할 수 없고, 등록되지 않은 저장소는 등록된 id 목록과 함께 거부됩니다.

예약된 실행마다 활성화된 대상별로 선언 순서대로 스냅샷 하나를 만듭니다. 실패한 대상이 다음 대상을 건너뛰게 하지는 않으며, 실행은 여전히 0이 아닌 값으로 종료합니다. `--replicate-from <storeId>`는 대상을 계정 서버가 다른 저장소에서 채우는 복제본으로 만들므로, 머신은 그곳에 아무것도 업로드하지 않습니다.

## 저장소에서 복원

`backup restore`, `backup browse --at`, `backup download --store`는 `--from <storeId>`를 받습니다.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

`--from`이 없으면 계정 서버가 계보를 가진 저장소의 순위를 매기며, 가장 최근 스냅샷이 마지막 검증을 통과한 저장소가 먼저입니다. 명령은 그곳에서 시작하고, 실패가 저장소의 문제(서버 오류, 거부된 권한 부여, 응답하지 않는 엔드포인트)일 때 다음으로 넘어갑니다. 없거나, 만료되었거나, 손상된 스냅샷은 어디서나 똑같아 보이므로 그 오류가 대신 표시됩니다. `--from`을 주면 그 저장소만 읽습니다. 순위를 읽을 수 없으면 `home`을 사용합니다.

## 대상별 상태

`rdc backup status`는 대상마다 한 행을 출력합니다. 저장소, 마지막 실행과 결과, 가장 최근 스냅샷, 마지막 검증 결과, 정리가 활성화되어 있는지 여부입니다. 가장 최근 스냅샷은 머신의 어느 리포지토리의 것이든 될 수 있으므로, 추가된 두 열이 개별 리포지토리를 알려 줍니다. `stopped`는 자체 백업이 예정보다 늦어진 리포지토리를, `noBackup`은 자체 백업이 없는 리포지토리를 나열합니다. 중단된 백업이 있으면 명령은 종료 코드 1로 끝납니다. 백업이 없는 경우는 그렇지 않은데, 일정에서 리포지토리를 일부러 뺄 수 있기 때문입니다. 계정이 보고할 수 없는 저장소는 `-`로 표시되며, 누락된 실행 점검은 저장소별로 실행됩니다.

## 할당량과 정리

호스팅 저장소는 물리적으로 고유한 저장 바이트로 요금제 할당량에 포함되며, `rdc backup usage`가 이를 보여 줍니다. 고객 버킷의 바이트는 세지 않지만, 그에 대해 보관하는 메타데이터는 호스팅 저장소와 마찬가지로 계량됩니다.

정리가 비활성화된 저장소는 모든 객체를 유지합니다. 만료된 스냅샷은 복원 대상으로 제시되지 않으며, 삭제할 수 있는 키로 같은 id를 다시 등록하기 전까지 버킷은 커집니다.

## 관련 문서

- [백업 및 복원](/en/docs/backup-restore)
- [보존과 스토리지](/en/docs/backup-restore-retention)
- [예약 백업](/en/docs/backup-restore-schedules)
