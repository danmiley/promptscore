<!-- polymath:scratch:begin -->
## Scratch
Create scratch outside the working tree only with `scripts/polymath/scratch-lifecycle/scratch.sh new <repo-path> --purpose <purpose>`, which leases it under `<volume>/scratch/` and prints the run dir on its `run-dir=` line. Keep evidence out of build caches.
Before you report a task done, run `scratch.sh done <run>` and state what was released or kept. Contract: the installed `scratch-lifecycle` skill.
<!-- polymath:scratch:end -->
