---
title: "How to test a dbt change across projects before production"
description: "Your dbt checks are green and another team's project still breaks. What contracts, dbt-loom, SQLMesh and an --empty build catch, with a recipe to copy."
date: 2026-12-31
draft: false
---
**Short answer:** build your project in a throwaway schema, with no rows, and run the SQL of every project that reads it on top. A dbt contract is not enough. It compares column names and types, and it never runs the other team's SQL.

This post shows why with two small projects, what each common check catches, and a recipe for your continuous integration (CI) that you can copy today.

## Green for you, broken for them

Two teams, two dbt projects, one warehouse:

- **core** builds `revenue_per_user`.
- **finance** reads that table and builds `ltv_per_user`, the lifetime value of each user.

core renames a column: `revenue_eur` becomes `net_revenue_eur`. It updates its model, its tests and its docs, and its CI runs the usual command:

```bash
dbt build --select state:modified+ --defer --state prod-artifacts
```

Everything passes. ✅ The `+` means "and everything downstream", but only inside core's project. dbt does not know that finance exists.

core merges. On its next run, finance's model fails: 💥

```text
Binder Error: Referenced column "revenue_eur" not found in FROM clause!
Candidate bindings: "net_revenue_eur"
```

## Does a dbt contract catch it?

Only in part. A [contract](https://docs.getdbt.com/reference/resource-configs/contract) fixes the names and types of a model's columns.

- **core changes the SQL and forgets the contract:** the build fails, as it should.
- **core changes the SQL and the contract together**, as a careful team does: dbt Core 1.12.8 prints a warning about a breaking change, and the build still passes.

To make that warning stop the build:

```bash
dbt build --select state:modified+ --defer --state prod-artifacts \
  --warn-error-options '{"error": ["UnversionedBreakingChange"]}'
```

A [versioned model](https://docs.getdbt.com/docs/mesh/govern/model-versions) stops it without the option. It is also the clean way to rename: core publishes version 2 with the new name, and keeps version 1 until finance has moved.

Test this on your own version before you rely on it. With dbt OSS 2.0.15, the open-source edition of dbt v2, we saw neither a warning nor an error when the SQL and the contract changed together, with or without a version.

## The change every contract calls safe

Now core does something that looks harmless. It **adds** a column, `country`, to `revenue_per_user`.

A new column breaks no contract. But finance joins core's table with its own `customers` table, and takes `country` without saying from which one:

```sql
select r.user_id, country, revenue_eur * 3 as ltv_eur
from {{ source('core', 'revenue_per_user') }} as r
join {{ ref('customers') }} as c on c.user_id = r.user_id
```

Until today only `customers` had a `country`. Now both tables have one, and finance's next run fails:

```text
Binder Error: Ambiguous reference to column name "country"
(use: 'r.country' or 'c.country')
```

Every contract check we ran called this change safe. The checks are right about core's table. They say nothing about finance's query, because they never look at it.

**A contract checks the table. Only the reader's SQL tells you whether the reader breaks.**

## What each check catches

We ran both changes through each of these checks in December 2026:

| Check | core renames a column | core adds a column that breaks finance's SQL |
|---|---|---|
| core's own CI, `dbt build --select state:modified+` | ❌ missed | ❌ missed |
| dbt contract, changed together with the SQL | ⚠️ warning only | ❌ missed |
| The same, on a versioned model or with the warning as an error | ✅ caught | ❌ missed |
| dbt-loom, `dbt compile` in finance's project | ❌ missed | ❌ missed |
| Contract tools: dbt-data-contracts, Data Contract CLI | ✅ caught | ❌ missed |
| `dbt build --empty` in the project that reads the table | ✅ caught | ✅ caught |
| SQLMesh, with both projects in one state | ✅ caught | ✅ caught |
| continuo's release check | ✅ caught | ✅ caught |

A ❌ is not a flaw. Most of these tools were made for another job.

The versions: dbt Core 1.12.8, dbt-loom 0.9.6, dbt-data-contracts 0.3.2, Data Contract CLI 1.3.1 and SQLMesh 0.237.0, all on DuckDB. For continuo, which we build, we ran the program behind the release check of version 0.28.0, on Postgres.

## A recipe to copy: run the readers' SQL on empty tables

[`dbt build --empty`](https://docs.getdbt.com/docs/build/empty-flag) runs your SQL on inputs with no rows. The run is fast and cheap, and the warehouse still checks every column name and type.

**1. Let CI choose the schemas.** In the profile of each project:

```yaml
schema: "{{ env_var('DBT_SCHEMA', 'analytics') }}"
```

And in finance, for the tables it reads from core:

```yaml
sources:
  - name: core
    schema: "{{ env_var('CORE_SCHEMA', 'analytics') }}"
    tables:
      - name: revenue_per_user
```

**2. In core's pull request, build core, then build finance on top of it:**

```bash
cd core                      # the branch of the pull request
export DBT_SCHEMA=ci_142     # a throwaway schema for this pull request
dbt build --empty --exclude-resource-type test --exclude-resource-type unit_test

cd ../finance                # the code finance runs in production today
export CORE_SCHEMA=ci_142 DBT_SCHEMA=ci_142_finance
dbt build --empty --exclude-resource-type test --exclude-resource-type unit_test
```

If the second build fails, core's change breaks finance. Drop both schemas when the job ends. Data tests are left out because there are no rows to test.

This recipe stopped both changes above, and let a harmless new column through, with dbt Core 1.12.8 and dbt OSS 2.0.15. Seeds stay empty from dbt 1.12 on.

### The recipe's limits

- **You must know your readers.** core's CI needs the code of every project that reads core, and of the projects that read those, built in the right order.
- **Every project must let CI choose the schema.** A table name written into the SQL still reads production, and a model with a fixed schema still writes there.
- **Python models run for real.** dbt ignores `--empty` for them.
- **Incremental models are built as new tables.** The SQL that only runs from the second run on is not checked.
- **Two changes can pass alone and break together**, when core and finance both have an open pull request.
- **A false alarm is possible.** `--empty` wraps each `ref()` and `source()` in a subquery, so `orders.order_id` fails if the model does not name the table. Write `from {{ ref('orders') }} as orders`.
- **The CI login needs rights in both projects**, also on the tables finance reads from other teams.

With two or three projects, this is enough. With ten, you maintain a list of who reads whom, a copy of every project, a build order, and rights on every schema.

## Which tools look past one project?

We tested dbt-loom and SQLMesh. What we say about the others comes from their documentation, read in December 2026.

- **[dbt-loom](https://github.com/adrienneyager/dbt-loom)** brings cross-project `ref()` to dbt Core. It reads core's manifest, the file that lists core's models. It does not run finance's SQL: in our test, finance compiled without an error against both of core's changes.
- **[SQLMesh](https://sqlmesh.readthedocs.io/en/stable/guides/multi_repo/)** caught both changes and left production alone. It ran our two dbt projects with one small `config.py` in each. Both projects must share one state, the database where SQLMesh remembers what it built. By default it fills the test tables with real data.
- **[dbt Mesh](https://docs.getdbt.com/docs/mesh/govern/project-dependencies)**, on dbt's Enterprise plans, also brings cross-project `ref()`. The team that owns a public model keeps it stable with contracts and versions. To try a change on a reader, you can install core's branch as a package inside finance.
- **[Strict static analysis](https://docs.getdbt.com/docs/build/about-static-analysis)** in dbt v2 checks the SQL of a whole project before anything runs. It is described for one project, and [dbt OSS does not include it](https://docs.getdbt.com/blog/comparing-dbt-and-dbt-oss).
- **[Recce](https://docs.reccehq.com/get-started/) and [Datafold](https://docs.datafold.com/classic/deployment-testing/how-it-works)** compare the data of a pull request with production. They answer another question: did my numbers change? Use them beside this check, not instead of it.
- **[Dagster](https://dagster.io/docs/integrations/libraries/dbt/reference)** and **[Airflow with Cosmos](https://astronomer.github.io/astronomer-cosmos/guides/multi_project/multi-project.html)** run projects in the right order. That is scheduling: finance waits for core, and then fails.

## How continuo checks every project

[continuo](https://github.com/carolsimone/continuo) is open source, and it makes this check a step of every release:

1. **Your CI sends a release**: the project's name and its image.
2. **continuo finds the readers itself**, from the SQL of all projects. You keep no list, and finance needs no `ref()` to core: a plain table name is enough.
3. **It builds your change and every model below it, in every project**, as empty tables in a throwaway schema. Each table is built [with the login of the team that owns it](/blog/release-checks-and-warehouse-logins/).
4. **If one model breaks, the release is rejected.** You see which model failed and why, and production stays on the last good version.

For the second change, the reason reads like this on Postgres:

```text
column reference "country" is ambiguous
```

If you give it an LLM key, continuo also proposes a fix, runs the same check on it, and shows you the diff. [Migrating two dbt projects from Airflow to continuo](/blog/airflow-to-continuo/) walks through the renamed column step by step.

### When continuo is the wrong choice

- **You have one dbt project.** dbt's own CI is enough.
- **Your warehouse is Snowflake, BigQuery or Spark.** continuo supports Postgres, Trino and DuckDB today. The others are [planned](/docs/roadmap/).
- **You do not run Kubernetes.** continuo needs it.
- **You want to know whether the numbers changed.** The release check builds empty tables, so it compares no data.
- **You need a finished product.** continuo is in beta.

## Which check should you use?

| Your situation | Start with |
|---|---|
| One dbt project | dbt's own CI, with contracts on the models others read |
| Two or three projects | the `--empty` recipe above |
| Several projects, and you are ready to change the tool that runs dbt | SQLMesh |
| Several teams on Postgres, Trino or DuckDB, and a Kubernetes cluster | continuo |
| The question is "did my numbers change?" | Recce or Datafold, beside one of the above |

Keep your contracts in every case. They say what a table promises, and they fail before the table is built.
