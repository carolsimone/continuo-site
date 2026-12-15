---
title: "Release checks that respect each team's warehouse login"
description: "When every dbt project signs in with its own warehouse login, a release check has to build each table as its owner, copy only what it reads, and never leave a seed's rows where other teams can see them. Here is how continuo's release check does that now, and the release that made us rebuild it."
date: 2026-12-15
draft: true
---
A release check is continuo's promise: before a dbt change reaches production, continuo builds it, and everything it touches, in a throwaway schema, and refuses the release if anything breaks. 🛡️

That promise got harder the day each project got its own warehouse login. This post is about what broke, the four designs we tried, and the release check that ships in continuo VERSION.

## The release that should have passed

Since continuo gave every dbt project its own warehouse login, a project's login reads only the projects it refers to. `project-py` reads `core`. `core` reads `finance`. `project-py` does not read `finance`, and it should not.

Then `project-py` released a change to **one comment**. continuo rejected it:

```text
rel-648f72a-323  rejected  upstream_build_from_prod_failed
permission denied for table seed_fx_rates_eur
```

`seed_fx_rates_eur` is a `finance` seed, two steps above the changed node. No node of the check reads it. The release check was copying the shape of **every** table in the upstream chain, all of it as `project-py`'s login. Postgres and Trino ask for `SELECT` on a table even to copy its empty shape, so the check tripped over a table it never needed.

A comment-only change, rejected for a permission the project is right not to have. The check was wrong, not the release.

## Four designs, nine cases, three engines

We did not want to fix one case and break another, so we built a small prototype: a planner that turns a lineage graph and a change into steps, and a harness that runs those steps on **Postgres 18**, **DuckDB over a DuckLake** and **Trino 476 with Iceberg**. Production grants followed the real rule: each project's login owns its tables and reads only what it refers to.

Four ways to build the candidate schema:

| Design | Which tables the check builds | How an unchanged table gets there |
|---|---|---|
| M1 (what we had) | the whole upstream chain | copied from production |
| M2 | only the tables a rebuilt node reads | copied from production |
| M3 | the whole upstream chain | rebuilt from its code |
| M4 | only the tables a rebuilt node reads | copied from production; **built from its code** when production has no table for it |

Each design ran twice: every statement as the releasing project's login, or each table as its **owner's** login. Nine cases, each with a known right answer, among them:

- **A** the comment-only release above: must pass.
- **B** core's table lacks a column in production that its code makes, and a release reads it: must **fail**, since the first production run would fail.
- **C** an upstream that is in the live release but was never built in production: must pass, since its SQL is right.
- **E** a changed seed with `EURO` in a `varchar(3)` column: must **fail**.

The result was clear. With the releasing project's login, **every** design gave a wrong verdict as soon as a check crossed into a project the releaser does not read. Only copying catches drift (B). Only rebuilding handles a table production never built (C). And only **M4 with the owner's login** got every case right.

## The release check now

M4, as it runs today:

1. Build the changed nodes, and every node below them, from their own code.
2. Copy from production only the tables those nodes read directly: one step up, empty, with production's columns and types.
3. When production has no table for one of those upstreams, build it from its own code instead, and apply rule 2 to it.
4. Every copy and every build runs as the login of the project that **owns** the table.
5. Every project's login may create and read tables in every candidate schema. Those tables are always empty.

Picture three teams. `core` changes `table_c`, which reads `finance`'s `table_a` and `table_b`; `table_b` reads `OTHER`'s `table_xx`:

```text
OTHER          FINANCE                 CORE
table_xx ──> table_b ──┐
             table_a ──┴──> table_c (changed)
```

- Production has `table_a` and `table_b`: finance's login copies both, core's login builds `table_c`. `table_xx` is never touched.
- Production lacks `table_b`: finance's login builds it from its code, OTHER's login copies `table_xx` for it, then core builds `table_c`.

A check reaches a project's sources only when every table between the change and that source is missing from production.

## Seeds: an empty table, and every value checked

Rule 5 has a catch. If every login can read every candidate table, a seed loaded in full there is readable by every project for as long as the check runs, including projects that may not read it in production.

So a changed seed's candidate table is now **empty**. The team's own dbt still creates it, so its columns get exactly the types a production load gives them, but a small macro continuo adds makes the load insert no row. Then a separate step, the **seed check**, reads the seed's CSV from a copy continuo deletes when the check ends, and checks every value against its column's type.

That check matters more than it looks: DuckDB ignores `varchar(n)`, and Iceberg has no `varchar(n)` at all, so the engines would happily accept `EURO` in a three-character column. The seed check refuses it on every engine, naming one value and counting the rest:

```text
seed analytics.seed_table_3: a value does not fit its column's type:
column id, line 4: '3000000000' is out of the range of integer (-2147483648 to 2147483647)
```

It also refuses a candidate table that holds rows, whatever put them there: a seed `post-hook` that inserts one, or a project's own `load_csv_rows` macro.

One limit, on purpose: continuo copies a seed through its compile, and a copy is at most 64 MiB per seed and 1 GiB per project. A seed past either keeps only its header in the copy. Its release check then confirms its table is empty but checks none of its values, and the compile log names the seed. The compile never fails because a seed is large. A seed that big is past what dbt itself advises for seeds anyway.

## Faster, too

Copying one step up instead of the whole chain means fewer Jobs. We estimated the gain from dev's real lineage (713 nodes) and Job times (3,229 validation Jobs, median 6.5 s each, mostly a pod starting), for a release changing one node:

| Project | Jobs before | Jobs now | Time before | Time now |
|---|---|---|---|---|
| core | 17 | 8 | ~39 s | ~26 s |
| finance | 18 | 10 | ~39 s | ~33 s |
| project-3 | 14 | 5 | ~46 s | ~26 s |
| bench, chains of 84 | 83 | 39 | ~9 min | ~4 min |

## Proof on a running install

Every rule above ran on our dev install, against real releases of the demo projects:

| Release | What changed | Result |
|---|---|---|
| `rel-648f72a-323` | project-py: one comment (before) | ❌ rejected: `permission denied for table seed_fx_rates_eur` |
| `rel-7356a6f-330` | project-py: one comment (after) | ✅ promoted |
| `rel-3abbcc9-341` | project-1: a row added to `seed_table_3` | ✅ promoted; seed check ok; production load `INSERT 2` |
| `rel-152db6b-342` | project-1: `3000000000` in an integer seed column, and a model reading a column production lacks | ❌ rejected, naming both |
| `rel-748c1c4-344` | marketing: `unbuilt_probe`, a model no schedule runs | ✅ promoted; production has no table for it |
| `rel-0f44106-345` | marketing: a model reading `unbuilt_probe` | ✅ promoted; the check built `unbuilt_probe` from its code (`build_from_sql`) |

## What you need to do on upgrade

- **Share the candidate schemas.** Every project's `warehouse` and `warehouse_verify` login must create and read tables in every `_candidate_…` schema. On Postgres that is one group role and an event trigger; on Trino one access rule; on DuckDB nothing. [`WAREHOUSE-LOGINS.md`](https://github.com/carolsimone/continuo/blob/main/deploy/WAREHOUSE-LOGINS.md) has the exact SQL and rules.
- **Map every project's roles in the worker** (`worker.secretRoles`), not only the releasing project's, since a check now runs each table as its owner.
- **Run continuo-python-runtime v0.20.0 or later** for validation (`validation.imageTag`); the chart refuses an older tag.
- **With your own bucket**, give execution-controller's key `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` and `s3:ListBucket` on `seed-checks/`.
- **A project that defines its own `postgres__load_csv_rows` or `duckdb__load_csv_rows`** can no longer pass a release check that changes a seed: continuo needs that macro for the empty load.

The [changelog](https://github.com/carolsimone/continuo/blob/main/deploy/continuo/CHANGELOG.md) has every detail.

A release check should fail only when the release is wrong. Now it builds each table as the team that owns it, copies only what it reads, and checks seeds without leaving their rows where other teams can read them. 🚢
