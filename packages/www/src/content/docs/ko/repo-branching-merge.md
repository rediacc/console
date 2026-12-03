---
title: "커밋 병합과 정리"
description: "실행 중인 리포지토리를 변경하지 않고 포크 또는 커밋을 다른 곳에 병합한 뒤, 도달할 수 없는 커밋을 수거하고 ref를 점검합니다."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: ko
sourceHash: "2712f21cf0a059ec"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# 커밋 병합과 정리

`rdc repo merge`는 소스 커밋이나 포크를 대상 작업 포크로 가져옵니다. 결과는 복사본에서 만들어 교체하므로, 병합이 중단되어도 원래 대상은 그대로 남습니다. `rdc repo gc`와 `rdc repo admin fsck`는 커밋 저장소를 깔끔하게 유지합니다. 커밋과 브랜치의 모델은 [Git 방식 브랜칭](/en/docs/repo-branching)을 참고하세요.

## 병합

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| 옵션 | 설명 |
|---|---|
| `--from <source>` | 소스 커밋 또는 포크. 필수 |
| `--force` | 마운트되었거나 실행 중인 대상을 먼저 종료한 뒤 병합합니다. 이 옵션이 없으면 그런 대상은 거부됩니다 |
| `--resolve <ours\|theirs>` | 파일 단위 3-way 병합. 양쪽에서 바뀐 파일은 대상의 버전(`ours`)을 유지하거나 소스의 버전(`theirs`)을 가져옵니다 |
| `--base <guid>` | 3-way 병합의 공통 조상. 기본값은 소스 커밋의 부모, 또는 대상의 현재 커밋입니다 |

`--resolve`가 없으면 병합은 소스 이미지 전체를 가져오므로 대상이 곧 소스가 됩니다. `--resolve`가 있으면 한쪽에서만 바뀐 파일은 그쪽 것을 가져오고, 양쪽에서 바뀐 파일은 플래그를 따릅니다. 충돌한 경로는 보고됩니다.

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

해결은 파일 전체 단위로 이루어집니다. 줄 단위 hunk나 충돌 마커는 만들어지지 않습니다.

## 도달할 수 없는 커밋 수거

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

브랜치 끝이나 `HEAD`에서 부모 체인을 따라 닿을 수 있는 커밋이 도달 가능한 커밋입니다. `gc`는 머신에서 어떤 ref로도 닿지 않는 커밋을 나열하고, `--apply`를 줄 때만 삭제합니다. 마운트된 커밋이나 작업 포크는 수거되지 않습니다.

## ref 점검

```bash
rdc repo admin fsck -m server-1
```

`fsck`는 읽기 전용입니다. 끊어진 ref(머신에 없는 커밋을 가리키는 브랜치나 `HEAD`)와 고아 커밋(어떤 ref도 닿지 않는 커밋)을 보고합니다. 고아 커밋은 `rdc repo gc --apply`로 회수하세요.

## 관련 문서

- [Git 방식 브랜칭](/en/docs/repo-branching)
- [rdc repo diff](/en/docs/repo-diff)
