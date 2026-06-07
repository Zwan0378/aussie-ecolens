# AGENTS.md — FIT5225 2026 S1 Assignment 2 (Aussie EcoLens)

Multi-cloud serverless wildlife platform. **Weight: 40%. Due: 8 June 2026.**

## ⛳ Golden rule — always grade against the rubric & spec

Before proposing, planning, or making **any substantive change**, re-read and validate the
work against BOTH source-of-truth documents (they are the ONLY thing that earns marks):

- **Marking rubric:** `C:\Users\xijia\Desktop\26S1\JWFIT5225A2\FIT5225_2026_S1_A2_Marking_Rubric.md`
- **Assignment spec:** `C:\Users\xijia\Desktop\26S1\JWFIT5225A2\FIT5225_2026_S1_A2.md`

For every proposed change, **state which rubric line / spec requirement it maps to**
(e.g. "→ 2.2.3 Find by Uploaded File, 8 marks"). If a task maps to **no** rubric line and
earns **no** marks, **say so plainly before spending effort** — do not gold-plate.

The user's stated priority is **grade optimisation, not learning for its own sake**. Spend
effort where it earns or protects marks. (User context: beginner in cloud, has web basics;
role = integration / review / finalising; explain in Chinese, in basic terms.)

If the two paths above don't exist on the current machine, ask the user (or look for copies
committed under the repo) — never silently skip the check.

## Mark map (100 total)

| § | Item | Marks |
|---|---|---:|
| 1.1 | Sign-up / Sign-in / Sign-out (Cognito) | 4 |
| 1.2 | Access control & redirection (block unauth) | 3 |
| 1.3 | Fine-grained IAM (incl. **cross-cloud token handling**, least-priv) | 3 |
| 2.1.1 | File upload & **dedup by checksum** | 6 |
| 2.1.2 | Thumbnails (aspect ratio + compress) & **video 1 frame/sec** | 6 |
| 2.1.3 | ML tagging + DB insertion (type, tags, image+thumbnail URLs) | 8 |
| 2.2.1 | Find by tags (**logical AND**, min counts) + species | 6 |
| 2.2.2 | Find by thumbnail URL → full-size URL | 6 |
| 2.2.3 | Find by uploaded file (**must NOT persist query file**) | 8 |
| 2.3.1 | Manual bulk tag edit (`operation` 1=add / 0=remove) | 3 |
| 2.3.2 | Delete files (**remove S3 objects AND DB entries**) | 3 |
| 2.3.3 | Tag-based email notifications (SNS or equiv) | 4 |
| 3.1 | Auth & upload UI | 6 |
| 3.2 | Queries UI (thumbnail preview + click→full) | 6 |
| 3.3 | Tag edit + delete UI, general usability | 8 |
| 4.1.1 | Architecture presentation (3–5 min, all members) | 5 |
| 4.1.2 | App demo & Q&A (**smooth, error-free**) | 10 |
| 4.2.1 | Team report (arch diagram w/ official icons, contrib table, user guide, shared git) | 3 |
| 4.2.2 | Individual report (role + 150-word reflection) | 2 |

Grading per feature is **100% (works, no errors) / 50% (bugs/partial) / 0% (missing/fails)**.

## Established gotchas / decisions (verified against the docs)

- **No marks for perf/latency/scalability/cost optimisation.** The rubric is purely functional
  correctness. "Performance" in the docs = *Demo* performance + *team* performance, NOT app speed.
- **BUT robustness IS graded.** 100% = "fully functional … **without errors**"; 4.1.2 demo must be
  "**Smooth, error-free**" (crashes / Lambda OOM / timeouts cost marks). So reliability fixes
  (e.g. enough Lambda memory so large images don't OOM) **protect** marks even though "speed" doesn't.
- **No UI caps Section 3 at D (14/20).** We have a UI → don't lose this.
- **Model handling (spec §4.1):** model path must be config-driven (env var) so a new model can be
  swapped in **without changing code** — keep it that way.
- **2.2.3:** the query image must **not** be added to the DB or permanently stored.
- **2.3.2:** delete must remove the file **and its thumbnail** from storage **and** all DB entries.
- **1.3 cross-cloud:** Cognito JWT must be securely passed to the secondary cloud (GCP) and verified
  there; keep IAM least-privilege across both clouds.
- **2.1.2 video:** extract **1 frame per second**, not every frame.

## Deployment / architecture facts

The live stack (jwan's self-deployed AWS account + Hanlin's GCP) and all resource names, URLs,
env vars, test account, and open items are documented in:
`C:\Users\xijia\Desktop\26S1\JWFIT5225A2\DEPLOYMENT-SUMMARY.md` — read it before touching infra.

- AWS CLI on this machine: `C:\Program Files\Amazon\AWSCLIV2\aws.exe` (not on PATH in fresh shells).
- Shell is PowerShell; for AWS CLI loops use the PowerShell tool, not the Bash tool.
- Shared GCP function (`gcp-api`, project `aussie-ecolens-hanlin`) redeploys need **explicit
  per-action user authorisation** before running `gcloud functions deploy`.

## Git / workflow conventions

- **Commit + push at logical milestones, not after every atomic step.** Group related changes
  into one coherent commit and push when a feature / fix / task (or a meaningful checkpoint) is
  done — **don't** commit-and-push after every single file or tiny edit. Still commit often enough
  not to lose work or leave the parallel session badly out of sync, just batch more than before.
  **Standing authorisation for this repo: no need to re-ask each time** for source/doc changes.
- **Stage only the files for that change** (explicit paths). **NEVER `git add -A` / `git add .`** —
  the working tree often holds another session's in-progress work (e.g. `test_images/`,
  `frontend/package-lock.json`, deploy edits); a broad add would sweep it into your commit.
- **Exception:** infra/deploy actions (`gcloud functions deploy`, `aws` mutations, etc.) still need
  explicit per-action user authorisation (see Deployment note above). The auto commit+push rule
  covers source/doc changes, **not** deployments.
