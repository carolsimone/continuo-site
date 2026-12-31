---
title: "Release checks that respect each team's warehouse login"
description: "When every dbt team signs in to the warehouse with its own login, a release check must not need more rights than the team has. Here is what broke when we gave each team its own login, and how continuo's release check works now."
date: 2026-12-21
updated: 2026-12-23
draft: false
---
Before a dbt change reaches production, continuo checks it. It builds the change, and every model below it, in a throwaway schema, and refuses the release if anything breaks. Your tables in production are never touched. 🛡️

That check got harder the day each team got its own warehouse login. This post is about what went wrong, what we tried, and how the check works in continuo 0.26.0.

## A one-line change, rejected

Picture three teams, each with its own dbt project and its own warehouse login:

- **finance** owns exchange rates.
- **core** owns transactions, and reads finance's rates.
- **analytics** owns reports, and reads core's tables. It never reads finance's tables directly, so its login may not read them.

The analytics team changed **one comment** in a model. continuo rejected the release:

```text
permission denied for table seed_fx_rates_eur
```

That table belongs to finance, two teams away. The analytics change does not read it, and analytics is right not to have access.

The cause: to build the throwaway copy of a change, the check copied the shape of **every** table upstream of it, all the way to the sources, and it did all of it with the releasing team's login. Postgres and Trino ask for read access even to copy a table's empty shape. So the check needed rights the team does not have, and should not have.

The release was fine. The check was wrong.

## Four ways to build the check

We did not want to fix this one case and break another. So we wrote nine small scenarios, each with a known right answer, and ran four ways of building the check on Postgres, DuckDB and Trino.

Some of the scenarios:

- The one-comment change above: **must pass**.
- A model reads a column that production does not have: **must fail**, because the first production run would fail.
- A model reads a table that is in the project but production has never built (no schedule ran it yet): **must pass**, because the code is right.
- A seed holds `EURO` in a column declared three characters long: **must fail**.

The four ways:

| Way | What the check builds |
|---|---|
| 1. What we had | copies every upstream table, all the way to the sources |
| 2. | copies only the tables the change reads directly |
| 3. | rebuilds every upstream table from its code |
| 4. What we ship | copies only the tables the change reads directly, and builds from its code any of them production does not have |

Each way ran twice: once with the releasing team's login for everything, once with **each table built by the team that owns it**.

What we learned:

- With the releasing team's login, all four ways got some scenario wrong, as soon as the change crossed into a team it does not read.
- Only copying from production catches a model that reads a missing column. Rebuilding everything from code hides it.
- Only building from code handles a table production has never built.
- Only **way 4, with each table built by its owner's login**, got every scenario right.

## How the check works now

When you release a change, continuo:

1. **Builds your change, and every model below it, from your code.**
2. **Copies only the tables those models read directly**, as empty tables with production's columns and types. Nothing further upstream is touched.
3. **Builds a table from its code when production does not have it yet**, and copies that table's own inputs the same way.
4. **Builds or copies each table with the login of the team that owns it.** Your login never needs another team's rights.
5. **Shares the throwaway schema between all teams.** Every team's login can create and read tables there, because those tables are always empty: they hold columns and types, never rows.

Back to the three teams: the analytics change now copies only the core tables it reads, with core's login. finance's tables are never touched, and the release passes. ✅

## Seeds: no rows left behind, every value checked

Point 5 has a catch. A seed is data you commit as a CSV file. If the check loaded a changed seed in full, its rows would sit in the shared schema, readable by every team while the check runs, including teams that may not read that seed in production.

So a changed seed now gets an **empty** table in the check. Your own dbt still creates it, so its columns get exactly the types a production load gives them. continuo only adds a small macro that makes the load insert no row.

Then continuo checks every value of the CSV against its column's type, itself. That matters more than it looks: DuckDB ignores a text column's length, and Iceberg tables have no text length at all, so those warehouses would accept `EURO` in a three-character column without a word. continuo refuses it on every warehouse, and names one value:

```text
seed analytics.seed_table_3: a value does not fit its column's type:
column id, line 4: '3000000000' is out of the range of integer (-2147483648 to 2147483647)
```

The check also refuses a seed table that holds rows, whatever put them there, such as a seed hook that inserts one.

One limit, on purpose: continuo copies each seed to check it, up to 64 MiB per seed and 1 GiB per project. A larger seed still gets its empty table, but its values are not checked, and the compile log says so. dbt itself advises against seeds that large.

## Faster, too

Copying only what a change reads means fewer tables in the check. We estimated the gain from our own install's real lineage and job times, for a release that changes one model:

| Project | Tables in the check before | Tables in the check now | Time before | Time now |
|---|---|---|---|---|
| core | 17 | 8 | ~39 s | ~26 s |
| finance | 18 | 10 | ~39 s | ~33 s |
| a project with long chains | 83 | 39 | ~9 min | ~4 min |

## What changes when you release

| You release… | Before | Now |
|---|---|---|
| A one-line change, in a project that reads another team's tables | ❌ rejected: the check needed a table your login may not read | ✅ passes |
| A model that reads a table production has never built | ❌ rejected: there was nothing to copy | ✅ passes: continuo builds that table from its code, for the check only |
| A seed value too long for its column | ❌ rejected on Postgres, ✅ slipped through on DuckDB and Iceberg | ❌ rejected on every warehouse, naming the column, the line and the value |
| A model that reads a column production does not have | ❌ rejected | ❌ still rejected, as it should be |

We ran each of these on our own continuo install, with real releases of our demo projects, on Postgres. On DuckDB and Trino, our automated tests cover the seed checks.

## What you need to do on upgrade

- **Let every team's login use the throwaway schemas.** Every project's login needs to create and read tables in every schema named `_candidate_…`. On Postgres that is one group role and a trigger, on Trino one access rule, on DuckDB nothing. [`WAREHOUSE-LOGINS.md`](https://github.com/carolsimone/continuo/blob/v0.26.0/deploy/WAREHOUSE-LOGINS.md) has the exact SQL.
- **Give the worker every team's login** (`worker.secretRoles`), not only the releasing team's: the check now builds each table with its owner's login.
- **Use continuo-python-runtime v0.20.0 or later** for validation (`validation.imageTag`). The chart refuses an older version; 0.26.0's default is v0.21.0.
- **If you bring your own bucket**, let continuo's execution-controller read, write and delete under `tenants/<tenant>/seed-checks/`.
- **If a project defines its own `postgres__load_csv_rows` or `duckdb__load_csv_rows` macro**, rename or remove it: continuo needs that macro name for the empty seed load, and otherwise refuses every release that changes a seed.

0.26.0's [upgrade steps](https://github.com/carolsimone/continuo/blob/v0.26.0/deploy/continuo/CHANGELOG.md#0260---2026-12-21) have every detail.

A release check should fail only when the release is wrong. Now it asks for no more rights than your team has, copies only what your change reads, and checks your seeds without leaving their rows where other teams can see them. 🚢
