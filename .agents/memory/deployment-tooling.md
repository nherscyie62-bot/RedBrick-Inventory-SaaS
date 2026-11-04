---
name: Deployment tooling isolation
description: Keep operational deployment tools separate from application dependencies.
---

Do not modify application dependency manifests solely to install deployment tooling, and do not weaken package security checks to install a CLI.

**Why:** a CLI's package-manager wrapper can introduce blocked dependencies unrelated to the application runtime. An official standalone distribution can avoid those dependencies without changing the app.

**How to apply:** prefer isolated operational tooling and document its invocation in the deployment guide; keep downloaded binaries outside version control.
