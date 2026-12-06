# Rediacc on Kubernetes v1.37 conformance record

The conformance run for this record is pending. `e2e.log` and `junit_01.xml` are not in this directory yet, and no result is claimed here. The live run (plan box C3) fills them in, and this file then gets the versions the run actually used.

## Pinned targets

The versions below are the repository pins at the time of writing, not measurements from a run.

- Kubernetes distribution: k3s `1.37.3+k3s1`, embedded in renet (`private/renet/embed-assets.lock.json`). The Kubernetes minor is v1.37.
- Conformance runner: sonobuoy `0.57.5` (`.ci/config/pins.json`, entry `toolchain:sonobuoy`), mode `certified-conformance`.
- renet and rdc versions: to be recorded from the release tag the run uses.

## Reproduce

The cluster is built the way a customer builds one, from a shell with `REDIACC_ALLOW_CLUSTER_OPS=cc-lab` set on a KVM lab host.

```bash
VM_RAM_WORKER=3072 rdc cluster create cc-lab --provider kvm --net-name renet15 --net-base 192.168.115 --pool s:k8s-server:1 --pool w:k8s-agent:2 --control-ds-backend local
PYTHONPATH=.ci python3 -m rediacc_ci.ops.k8s_conformance cc-lab
```

The runner fetches the kubeconfig with `rdc cluster kubeconfig cc-lab`, requires at least two Ready nodes, runs `sonobuoy run --mode=certified-conformance`, retrieves the tarball, copies `e2e.log` and `junit_01.xml` from `plugins/e2e/results/global/` into this directory, counts the junit results and runs `sonobuoy delete --wait`. It exits 0 only when the run completed with zero failed tests.

The equivalent manual steps against any cluster built this way are `sonobuoy run --mode=certified-conformance --wait`, then `sonobuoy retrieve`.

## Wrapping differences

The k3s server starts with `--disable traefik --disable servicelb`, a kubelet root directory managed by renet, and a data directory inside the control datastore. Any conformance failure points at one of these or at the per-cluster network isolation, and is fixed before a submission.

## Re-certification cadence

A k3s minor bump in `private/renet/embed-assets.lock.json` makes a new run due within a year. A certification stays valid while a newer Kubernetes version is certified at least once a year.

## Submission status

Submission to cncf/k8s-conformance is parked. `PRODUCT.yaml` omits the vendor legal entity, the contact address and the logo, which only the operator can supply.
