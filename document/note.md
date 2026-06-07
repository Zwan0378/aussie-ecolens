# EcoLens — Design Decisions, Alternatives & Trade-offs

> Working notes for the **team report (design choices)** and **demo Q&A**.
> Each decision lists the options considered, the choice, and the rationale.
>
> **Status (2026-06-08): implemented & verified end-to-end.** `process-image` is now S3-only
> (no public URL); `ecolens-inference` serves query-by-image via a public Function URL
> (fail-closed key) on a least-privilege role. Query-by-image confirmed working in the SPA.

---

## Decision 1 — Separate ML inference from the upload-processing pipeline

**Context.** The container Lambda `process-image` (3 GB) originally served **two jobs in one
function**, branching on the payload shape (`if 'Records' not in event`):
- **S3-event pipeline:** dedup, thumbnail, ML tagging, video 1 fps, write to Firestore, notify.
- **HTTP inference:** query-by-image (run ML, return species, store nothing).

**Decision.** Split into **two functions that share the same container image**:
- `process-image` — S3-triggered pipeline only (**no public entry**).
- `ecolens-inference` — query-by-image only, **least-privilege role** (read model bucket + logs).

**Rationale / trade-off**

| Aspect | Before: one function, two entries | After: two functions, one image |
|---|---|---|
| Single responsibility | mixed sync (HTTP) + async (event) | separated |
| IAM (rubric 1.3) | one role, combined permissions | inference role = read-models + logs only |
| Public attack surface | public URL on the 3 GB broad-permission fn | public URL on the minimal fn; pipeline has none |
| Blast radius | a bad deploy breaks both jobs | failures isolated |
| Code reuse (DRY) | shared (one codebase) | **still shared (same image)** |
| Cost accepted | — | inference no longer warmed by uploads → higher cold-start odds on query-by-image (mitigate: warm up before demo) |

**Why not stay consolidated?** The only real benefit of consolidation was warm-container sharing
— a *latency* optimisation, which the rubric does not score. DRY is preserved by sharing the
image, so splitting costs nothing on code reuse while improving SRP, least-privilege IAM (1.3)
and blast radius.

---

## Decision 2 — How to expose the inference function to GCP

**Context.** `ecolens-inference` is called **only by the GCP Cloud Function** (server-to-server,
cross-cloud GCP→AWS), authenticated by a shared secret header `X-Internal-Key`, checked
**fail-closed in code before loading the model**. No end-user/browser calls it; it stores nothing.

**Options considered**

| | ① Function URL (NONE) | ② API GW route, no authorizer | ③ API GW + custom key authorizer |
|---|---|---|---|
| Edge authentication | none (key checked in code) | none (key checked in code) | yes (key checked at the edge) |
| Real auth strength | shared secret | shared secret (same) | shared secret (same) |
| AWS WAF | n/a | **not supported on HTTP API v2** | **not supported on HTTP API v2** |
| Rejects bad calls before heavy fn | no — but 401 returns before model load | no | yes (tiny authorizer) |
| Complexity / deploy risk | lowest | medium | highest |
| Extra rubric marks | none | none | none |

**Decision: ① Function URL (NONE) + fail-closed `X-Internal-Key`.**

**Rationale.** For an internal, cross-cloud, server-to-server call authenticated by a shared
secret, a Function URL with a fail-closed key is the idiomatic AWS pattern. ③ does **not** change
the actual auth model (still a shared secret); its only real gain — not invoking the heavy
function for bad requests — is moot because the code rejects bad keys **before** loading the
model, and **AWS WAF does not attach to API Gateway HTTP API v2** anyway. ③ would add a route +
integration + an authorizer Lambda + wiring (more deploy/test risk before the demo) for **zero
rubric marks**. ② is strictly worse than ① (same edge-open posture, more work).

> Cross-checked independently by Claude and OpenAI Codex (gpt-5.5); AWS docs confirm WAF supports
> API Gateway **REST API**, not **HTTP API v2**
> (https://docs.aws.amazon.com/waf/latest/developerguide/how-aws-waf-works-resources.html).

**Implementation note (honest).** On this AWS account the public Function URL required **both**
`lambda:InvokeFunctionUrl` **and** `lambda:InvokeFunction` resource-policy grants — the URL
front-door returned 403 with only the former. The `InvokeFunction` grant is currently
**unconditioned (`Principal: *`)** — looser than `process-image`'s old URL-scoped grant
(`InvokedViaFunctionUrl=true`), because the AWS CLI cannot set that condition. **Real risk is
minimal:** the function's execution role is read-models-only and the handler is fail-closed (a
direct invoke without the key returns 401). **Tighten post-demo** by recreating the Function URL
via the AWS Console (which auto-adds the URL-scoped `InvokeFunction` statement), and/or set a
small *reserved concurrency* to cap abuse/cost.

---

## Decision 3 — Keep `ops` (delete + notify) consolidated

**Context.** `ops` performs two AWS-side operations the GCP backend delegates: deleting S3 objects
(on file delete) and publishing SNS notifications (on manual tag-add). It branches on an `action`
field (`delete` / `notify`). It is lightweight (128 MB), has **no public Function URL** (it sits
behind the API Gateway Cognito authorizer), and both paths are synchronous.

**Decision.** Keep them in **one** function — do **not** split (unlike `process-image`).

**Rationale.** Splitting `ops` would only marginally tighten IAM (a delete-only role vs a
publish-only role), at the cost of +1 function, +1 API Gateway route, +1 role, and another
surface to test before the demo — **marginal benefit, no marks**. The factors that justified
splitting `process-image` are **absent** here:

| Factor | process-image (split) | ops (kept) |
|---|---|---|
| Heavy 3 GB container | yes | no (128 MB) |
| Public Function URL | yes | **no** (behind API Gateway authorizer) |
| Mixed sync/async | yes | no (both sync) |
| IAM breadth | broad | already narrow (S3 delete + SNS publish) |
| Blast radius | high | low |

**Principle.** Apply single-responsibility **where the benefit is material**. `process-image`
(heavy, public, mixed) → split; `ops` (light, gateway-protected) → keep. Consistent, not dogmatic.

**Q&A line:** *"We split where it materially helps (the public, heavy ML function) and consolidated
lightweight, gateway-protected ops — applying single-responsibility pragmatically, not dogmatically."*

## Q&A talking points (demo)

- **"Why a public Function URL?"** → It's an internal cross-cloud service call authenticated by a
  fail-closed shared secret, on a least-privilege function that holds no user data. API Gateway +
  an authorizer would add a managed edge but not change the shared-secret model — and AWS WAF
  doesn't even support HTTP APIs.
- **"Isn't one Lambda doing inference + pipeline a single-responsibility violation?"** → We split
  them into two functions sharing one image, so each has its own trigger, IAM role and scaling;
  the pipeline function has no public entry.
- **"How is the Cognito token handled across clouds (1.3)?"** → Three modes: user JWT verified by
  the API Gateway authorizer (AWS) and by GCP via JWKS (multi-pool); service-to-service calls
  (ingest, inference) use the shared `X-Internal-Key`; delete/notify is GCP→AWS forwarding the
  end-user's JWT through the API Gateway authorizer.
