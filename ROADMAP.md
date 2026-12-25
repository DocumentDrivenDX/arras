# Roadmap

Open work, in rough order. Nothing here is a commitment.

- **Move to the unified UMF stack.** `umf-truss`, `umf-weft` and `umf-core` now come from PyPI as exact pins;
  move to ranges (`umf-truss` 0.3.0 itself pins `umf-core==0.10.24`, so the `umf` extra cannot move apart from Truss).
- **Truss adapter drift.** Run `pytest -m truss` against the newer Truss and fix the adapter; PostgreSQL 18.6
  is the only supported server.
- **Ashlar adapter.** Experimental and not CI-tested; it needs a host factory and a CI path before it can be
  called supported. The feed from Truss to Ashlar is not built.
- **Visual regression tests.** Screenshot baselines are not committed. If wanted, generate Linux baselines in
  CI as artifacts, and remove the `visual` project from the public testkit otherwise.
- **Trim the design documents.** The PRD, user stories, spikes and test plan predate the current scope.
