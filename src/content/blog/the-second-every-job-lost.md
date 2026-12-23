---
title: "The second every Kubernetes Job lost before it started"
description: "Our Jobs waited one to four seconds before they did any work. The cause was half a second of networking, and a retry of our own that made it longer. Here is how we found it, and how to check your own cluster."
date: 2026-12-23
draft: false
---
continuo runs each dbt model in its own Kubernetes Job. That keeps models apart, but it means every model pays for the start of a pod. So we measure that start, and one number in it looked wrong. ⏱️

This post is about where the time went, why our own code made it worse, and how to check if your Jobs lose it too. The fix is in continuo 0.27.0.

## A copy that should take no time

Before a model runs, a small step in its pod copies one file: what dbt already knows about your project. With it, dbt does not have to read every model of the project again. The file comes from continuo's worker, the program that starts the Jobs in your cluster.

For a small project this copy should be over in an instant. To see the cost of starting alone, we ran 500 models that only do `select 1`, three times, and looked at how long the copy step took in each pod:

| The copy step took | Pods |
|---|---|
| 0 s | 0 |
| 1 s | 1,204 |
| 2 s | 83 |
| 3 s | 203 |
| 4 s | 10 |

Kubernetes records these times in whole seconds, so each one is rough. Two things still stand out:

- **Not one pod was fast.**
- **More pods took 3 seconds than 2.** A slow network or a big file would give a smooth spread. This looks like someone counting: 1, then 1 + 2.

That someone was us. When a connection failed, our copy step waited 1 second and tried again. If that failed too, it waited 2 more. One failure costs 1 second, two failures cost 3.

So the question changed. It was no longer "why is the copy slow?" but "why does the first connection always fail?"

## The network did not know the pod yet

The worker accepts connections only from continuo's own pods. A Kubernetes [NetworkPolicy](https://kubernetes.io/docs/concepts/services-networking/network-policies/) enforces that: "allow pods with this label".

We recorded the connections that this policy refused. In a test of 1,650 pods, **every single pod** had at least one refused connection.

The policy speaks about labels, but a network works with addresses. Something has to translate. In our cluster, a controller watches Kubernetes for pods with the right label and adds their addresses to a list. It can only do that once Kubernetes publishes the address of the new pod. Before version 1.36, Kubernetes publishes it with the first status that shows a running container, about half a second after that container started.

Put together, the start of a pod looked like this:

```text
0.0 s   the copy step starts and connects to the worker   → refused
0.5 s   Kubernetes publishes the pod's address
        a moment later, the network lets the pod through
1.0 s   the copy step tries again                         → works
```

In the slower pods the address came later. The second try was refused as well, and the third came only at 3 seconds.

Nothing here was broken. The [Kubernetes documentation](https://kubernetes.io/docs/concepts/services-networking/network-policies/#pod-lifecycle) says that pods "must be resilient against being started up with different network connectivity than expected". Ours were resilient. They were just far too patient.

## Two small changes

**1. Try again sooner.** The copy step now tries a refused connection again after 100 milliseconds. Two details matter:

- Some networks do not refuse a connection, they stay silent. So the step waits at most half a second for an answer at first, and twice as long after each silent try, up to 5 seconds. After 15 seconds without a connection it gives up.
- Only a connection that does not open gets the short wait. When the worker answers with an error, the step still waits 1, 2, 4 and 8 seconds, because a busy server needs that time.

**2. Let a step go first that needs no network.** Our pods have another small step. It installs the program that hides secrets in the logs, it takes about 10 milliseconds, and it needs no network. It used to run second. Now it runs first, so the network has more time to learn the pod's address before the copy starts. In our test, 4 in 10 pods now connect at the first try. Most of the others need one or two more.

Before we built this, we tried the options on a local cluster, made to delay the network the way our test install does:

| Order of the steps | Copy step | First step to dbt starting |
|---|---|---|
| Copy first, wait 1 s, then 2 s (before) | 1.25 s | 2.79 s |
| Copy first, try every 100 ms | 0.65 s | 2.25 s |
| **The step without network first, try every 100 ms** | **0.19 s** | **1.59 s** |

The faster retry alone removes half of the wait. The new order removes most of the rest.

## What we got back

Then we repeated the first test on our test install, with the same models:

| The copy step took | Pods before | Pods now |
|---|---|---|
| 0 s | 0 | **1,357** |
| 1 s | 1,204 | 140 |
| 2 s | 83 | 2 |
| 3 s | 203 | 1 |
| 4 s | 10 | 0 |

And what that means for a run, as averages of three runs:

| | Before | Now |
|---|---|---|
| Copy step, small project | 1.35 s | **0.10 s** |
| Copy step, a project whose file is 47.6 MB | 1.83 s | **0.53 s** |
| A model waits from queued to running | 3.15 s | **2.19 s** |
| 500 small models, 6 at a time | 13 min 5 s | **11 min 12 s** |

The last row is not all from this fix. A model starts about one second sooner, which explains about 80 of those 113 seconds. A few other changes to the worker landed between the two tests.

It is also the best case. These models do almost nothing, so their start is most of their time. If your models run for minutes, you will not notice a second. If you have hundreds of short ones, you will.

## What is still slow

A model still waits about 2 seconds, and almost none of it is the copy now. The pod starts three containers one after another, and Kubernetes looks for finished containers only about once a second. So a step that takes 10 milliseconds can still cost up to a second. Making a step faster does not always make the next one start sooner.

## Check your own Jobs

You may lose the same second if all three are true:

- Your pods open a connection as soon as they start: to download a file, to reach a database, to call a service.
- A NetworkPolicy decides who may connect, by the labels of the pods.
- Your cluster runs Kubernetes 1.35 or older.

This command prints how long each init container of your pods took, in seconds:

```bash
kubectl get pods -l app=my-job -o json | jq -r '
  .items[] | .metadata.name as $pod
  | .status.initContainerStatuses[]? | .name as $step
  | .state.terminated // empty
  | [$pod, $step, (.finishedAt | fromdate) - (.startedAt | fromdate)] | @tsv'
```

If you see many 1s and 3s and few 2s, look for a retry that waits 1 second, then 2.

What helps:

- **Try again quickly when a connection does not open**, about every 100 milliseconds, with a limit on the total time. Keep the long waits for errors that the server itself sends.
- **Start with a step that needs no network**, if you have one.
- **Move to Kubernetes 1.36 when you can.** It [updates the pod's status as soon as its network is ready](https://github.com/kubernetes/kubernetes/pull/134660). On a 1.36.1 test cluster we saw the address after 0.02 seconds. Your network still needs a moment to apply it, so keep the quick retry.

## Upgrade

The fix is in continuo 0.27.0, and there is nothing to set. Two things to know before you upgrade:

- Upgrade with your own values file or with `helm upgrade --reset-then-reuse-values`. Plain `--reuse-values` keeps an old image tag that the new chart refuses.
- continuo now shows the median time of a node instead of its average. If one of your scripts reads `avg_duration_sec`, change it to `median_duration_sec`.

The [changelog](https://github.com/carolsimone/continuo/blob/v0.27.0/deploy/continuo/CHANGELOG.md#0270---2026-12-23) has the details.

We went looking for a slow copy. What we found was a retry that was too polite. 🚢
