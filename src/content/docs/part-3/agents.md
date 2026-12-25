---
title: Part 3 — Agentic AI
description: Letting the model do multi-step work safely — loops, state machines, HITL, memory, checkpoints, and sagas.
sidebar:
  order: 1
---

*This part uses ideas from Part 0 (tool call, context window, idempotent, stateless/stateful, queue), Part 1 (retrieval) and Part 2 (MCP tools, approvals, scopes). We re-explain each when it matters.*

---

## Chapter 3.1 — What is an agent?

### Start with a single question and a single answer

In the earlier parts, one interaction looked like this: the user asks, the model (maybe with a search or one tool call) answers. That is **one step**.

Now consider this request: *"Check whether my December return is ready, fix anything that's wrong, and file it."* No single tool call does that. The work needs **several steps**, and each step depends on what the previous one revealed:

1. Look up the return's status.
2. If problems exist, find out what they are.
3. Correct them (or ask the user).
4. File the return.
5. Confirm it worked.

You cannot know step 3 until you have seen the result of step 2. A fixed script cannot handle this, because the path depends on what turns up.

### The definition

An **agent** is a program in which a language model **repeatedly decides the next action, observes the result, and decides again, until the goal is reached or it stops.**

The simplest picture is a **loop**:

```
        ┌──────────────────────────────────────────────┐
        ▼                                              │
   THINK: what should I do next?   (the model)         │
        │                                              │
        ▼                                              │
   ACT: call a tool / answer / ask the user            │
        │                                              │
        ▼                                              │
   OBSERVE: read the tool's result ────────────────────┘
        │
        ▼ (when the goal is done)
     FINAL ANSWER
```

A comparison: a **recipe** versus a **cook**. A recipe is a fixed list of steps. A cook tastes the soup, decides it needs salt, adds some, tastes again. The agent is the cook, and the model is the cook's judgement.

### The name you will hear: ReAct

A very common way to run this loop is called **ReAct**, short for **Reason + Act**. The model alternates: it writes a short *thought* ("the status says draft, so I should validate it"), then takes an *action* (a tool call), then sees the *observation* (the result), and repeats. The visible reasoning helps the model stay on track. You do not need to remember the name; you need to recognise the loop.

### What an agent is made of

Everything in an agent is one of four parts:


| Part                 | What it is                                                                                  | Earlier chapter                       |
| -------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------- |
| **Model**            | Decides the next step                                                                       | Part 0                                |
| **Tools**            | The things it can do                                                                        | Part 2                                |
| **Memory / context** | What it currently knows                                                                     | Part 0 (the desk), later in this part |
| **Control code**     | Ordinary program code around the model that sets limits, saves state and asks for approvals | This part                             |


That last row is the one most beginners forget, and it is the subject of this part.

---

## Chapter 3.2 — Why a bare loop is dangerous

If you build only the loop above and trust the model, four things go wrong in real systems.

**1. It may never stop (infinite loops).** A tool fails, the model tries the same call again, it fails again, and the cycle repeats, burning money each time.

**2. It forgets everything if the process dies.** The loop's progress lives in the memory of one running program. If that machine restarts halfway through, all progress is lost, and worse, we may not know *which* steps had already taken effect.

**3. It may take actions nobody approved.** A model that can call "delete record" or "send email" will, sooner or later, call it at the wrong moment.

**4. It cannot wait.** A human approval might take hours. A loop that holds a server thread open for hours is wasteful and fragile.

> **The central idea of this part:** let the model make the *decisions*, but let **ordinary, predictable code** control the *structure*: how many steps are allowed, when to save, when to pause, and when to stop. Keep the intelligence flexible and the control rigid.

Engineers call this a **deterministic state machine around a non-deterministic model**. Let's unpack that phrase, because it is the heart of the chapter.

---

## Chapter 3.3 — The state machine

### What a state machine is

A **state machine** is a system that is always in exactly **one named state**, with clearly defined rules for **which state it can move to next**, and what triggers each move.

A familiar example is a **traffic light**: Red → Green → Amber → Red. It is never "somewhat green". And Red cannot jump to Amber. The rules are fixed and predictable.

*Deterministic* means: given the same situation, the same thing always happens. The model is **non-deterministic** (it may phrase or decide things slightly differently each time), but the *control rules around it* are deterministic. Together: flexible decisions inside a predictable skeleton.

### States of an agent task

Here is a typical set. These are close to the task states used by the A2A protocol we meet in Part 5, which is not a coincidence, because both solve the same problem.


| State                                   | Meaning                                                          |
| --------------------------------------- | ---------------------------------------------------------------- |
| **SUBMITTED**                           | The task has been received and recorded. Nobody has started yet. |
| **WORKING**                             | A worker is actively running steps.                              |
| **WAITING\_APPROVAL / INPUT\_REQUIRED** | Paused. A human must approve or answer something.                |
| **COMPLETED**                           | Finished successfully.                                           |
| **FAILED**                              | Stopped because of an error that could not be recovered.         |
| **CANCELED**                            | The user or system stopped it deliberately.                      |


```
SUBMITTED ─► WORKING ─► COMPLETED
                │  ▲
                ▼  │ (human responds)
        WAITING_APPROVAL
                │
        WORKING ─► FAILED   or   CANCELED
```

The point of naming the states is not decoration. It means the system can always answer: *"What is this task doing right now, and what is it allowed to do next?"* And a UI, an operator, or a recovery program can read that answer from storage.

---

## Chapter 3.4 — Stopping infinite loops

### Four guards, from simple to clever

**Guard 1: a hard step limit.** Allow at most N iterations (say 8) or N seconds per task. When reached, stop and respond gracefully. This is crude but absolutely essential, because it bounds the worst case.

**Guard 2: a budget.** Limit total tokens or money per task. Each loop costs tokens, so a runaway loop is also a billing problem.

**Guard 3: repeat detection (action fingerprinting).** This catches the classic stuck pattern. Every time the model calls a tool, compute a short **fingerprint** (a hash, i.e. a compact code derived from the content) of *which tool plus which arguments*. If the same fingerprint fails twice, the model is repeating itself.

Here is the guard running on a deliberately stuck agent. This is real output from a small program I ran for this book:

```
step 1: search{'q': 'returns'} fp=c586f3 -> {'error': 'timeout'}   [same failing call x1]
step 2: search{'q': 'returns'} fp=c586f3 -> {'error': 'timeout'}   [same failing call x2]
   GUARD: identical failing call twice -> tell the model: change arguments or stop
step 3: search{'q': 'returns'} fp=c586f3 -> {'error': 'timeout'}   [same failing call x3]
   GUARD: third identical failure -> HALT with a graceful message
```

Read it carefully. The fingerprint `c586f3` stays identical, because the tool and arguments are identical. On the **second** identical failure, the control code intervenes by telling the model "that isn't working, change something or stop". On the **third**, it stops the loop itself. Notice the model is given one chance to self-correct, and then the code takes over. Never rely on the model to decide to stop.

**Guard 4: a circuit breaker on the tool.** If a particular tool keeps failing for *many* requests, stop calling it for a while and answer straight away "that service is unavailable right now". It is named after the electrical device: when too much current flows, the breaker trips and cuts the circuit, instead of letting the wires overheat.

### What "stopping gracefully" means

Do not return a raw error such as `Exception at step 7`. Return something useful: what was completed, what was not, and what the user can do. For example: *"I could check your return's status, but the validation service isn't responding. Nothing was changed. Please try again shortly."* A graceful stop also records the failure state in the task store (next chapters), so a person can inspect it.

---

## Chapter 3.5 — Choosing the right tool without drowning the model

An agent with 300 tools available has a problem: the descriptions of all 300 tools must sit on the model's desk (Part 0), and the model chooses worse when overwhelmed. Part 2 introduced the symptom. Here are the fixes, from simplest to most structured.

**1. Filter by context first.** Before the model sees anything, a cheaper step narrows the list: only tools for this product, this user's subscription, this user's *permissions*. A model cannot misuse a tool it was never shown.

**2. Use a knowledge graph as a first-level filter.** A **knowledge graph** stores things and the relationships between them. If we record "this tool *outputs* a *tax form*" and "this user is *entitled* to the *Returns* product", a query like "which allowed tools relate to filing a return?" can return a short, permission-aware list. The pattern is: *use the graph to narrow the tools, then let the model pick exactly one from the short list.* It also gives you **permission-aware discovery**, because the filter respects entitlements.

**3. Retrieve tools like documents.** Treat tool descriptions as a library, and use the retrieval techniques from Part 1 (hybrid search, re-ranking) to bring the top few tools for the current question onto the desk.

**4. Route in two stages.** A first, cheaper model call decides the *kind* of request ("a returns question") and the second call, with only that domain's tools, performs it.

**5. Don't use the model where code will do.** If the request clearly matches a known workflow (for example the user clicked a "File return" button), skip the model's tool choice entirely and run the fixed workflow. Models are for the unclear parts.

> **Pause and check yourself.**
>
> 1. What are the four parts of an agent, and which one do beginners forget? *(Model, tools, memory/context, control code. The control code.)*
> 2. In the loop-guard output, why does the fingerprint stay `c586f3`? *(Same tool and same arguments produce the same hash.)*
> 3. Why intervene on the second failure and halt on the third, instead of halting at once? *(Give the model one chance to correct itself, then guarantee the stop in code.)*
> 4. Why is hiding a tool better than telling the model not to use it? *(It cannot be misused if it was never offered. Prompts can be ignored, filtered lists cannot.)*

---

## Chapter 3.6 — The Task Store: giving the work an address

### The problem

Suppose the agent takes 45 seconds, or waits two hours for an approval. If the user's browser request must stay open that whole time, it will time out. And if the program holding the loop crashes, the work vanishes.

### The idea

Separate **accepting the work** from **doing the work**, and write down every important fact about the work in a **database** that outlives any single worker.

An airport is the best picture. When you check in a bag, the airline does not carry it to the plane while you stand at the counter. It tags it, gives you a **claim ticket**, and conveyor belts and loaders handle the rest. You can walk away. If one loader goes home sick, another picks up the bag, because the tag says where it is.

In software:

* The **claim ticket** is a **`task_id`**.
* The **tagged bag record** is a row in the **Task Store**.
* The **loaders** are **worker processes** that pick up tasks.

### What goes in a task record

A typical record holds:

* `task_id`: the claim ticket.
* `owner`: which user (and tenant) it belongs to. This is a security field: a person must only ever see their own tasks.
* `status`: one of the states from Chapter 3.3.
* `plan` or `next_step`: where the work stands.
* `history`: every tool call made and its result.
* `pending_question`: if waiting, what we're waiting for.
* timestamps and a **lock/lease**: which worker owns it right now, and until when.

### The flow

```
1. User sends request  → server creates a task row (SUBMITTED) → replies at once: "task_id = tsk1"
2. A worker picks the task up (sets WORKING, takes a lease)
3. After EVERY step, the worker writes the result to the row  (a checkpoint)
4. The browser follows progress by streaming or polling by task_id
5. If the user closes the tab, nothing is lost. Reopen, ask for tsk1, see where it is
```

Step 4 is why this pattern pairs so well with **streaming over SSE** (Part 2): the UI subscribes to updates for a task id, and if the connection drops, it simply re-subscribes and the missed events can be replayed from the stored history. The *work* and the *connection* are decoupled.

### What the lease is for

If a worker dies, how do others know the task is free to take? Each worker holds a **lease**: "I own this task until 12:00:30, and I will renew it while alive." If the lease expires, another worker may claim the task. Without leases, two workers might run the same task, or no one might.

---

## Chapter 3.7 — Checkpoints and resuming (a worked example)

### What a checkpoint is

A **checkpoint** is a saved snapshot of "where we are", written after each step. The picture is a **video-game save point**: if the console crashes in level 8, you restart from your last save, not from level 1.

### Why checkpoints are more than a convenience

Without them, a crash forces you to restart the whole task. That is expensive (the model is called again), and dangerous: steps that already changed the outside world, like filing a return, might run a second time.

### Watch it happen

The small program I ran for this book models a three-step task: check the status, validate, then file the return. Filing is a risky, state-changing action, so it requires approval. Here is its real output:

```
worker A:
  step 1: get_return_status{'period': '2025-12'} -> {'period': '2025-12', 'status': 'draft'}   [checkpoint saved, next=1]
  step 2: validate_return{'period': '2025-12'} -> {'errors': 0}   [checkpoint saved, next=2]
  step 3: file_return is RISKY -> status=WAITING_APPROVAL, state saved, worker released
...worker A is gone (pod restarted). Worker B loads the task from the store...
  loaded: status=WAITING_APPROVAL next=2
human clicks Approve:
worker B:
  step 3: file_return{'period': '2025-12'} -> {'filing_id': 'F-1001', 'note': 'created'}   [checkpoint saved, next=3]
  status=COMPLETED
duplicate delivery of the same approval (retry):
  file_return again -> {'filing_id': 'F-1001', 'note': 'duplicate ignored (idempotent)'}
```

Let's read it line by line, because every line teaches something.

1. **Steps 1 and 2** are safe reads. After each, the result is saved and `next` advances (`next=1`, `next=2`).
2. At **step 3** the control code sees that `file_return` is on the **risky list** and the task has not been approved. It does **not** ask the model. It sets the status to `WAITING_APPROVAL`, saves, and **releases the worker**. No server thread is sitting idle.
3. **"Worker A is gone."** Nothing about the process matters any more. The task lives in the store.
4. **Worker B loads the task** and finds `status=WAITING_APPROVAL, next=2`. It knows exactly what is done (steps 1 and 2) and what remains (step 3).
5. After the **human approves**, worker B runs step 3, creates filing `F-1001`, and marks the task `COMPLETED`.
6. The last two lines show the **duplicate-safety**. Suppose the approval message is delivered twice (networks do this). Calling `file_return` again with the **same idempotency key** returns the *same* filing `F-1001` with a note "duplicate ignored". No second filing exists.

Notice what the model had nothing to do with here: the pausing, saving, loading and de-duplication were all ordinary code. That is the deterministic skeleton.

---

## Chapter 3.8 — Retries, timeouts and idempotency

Part 2 introduced these. Here is how they fit the agent.

* **Retry only what is safe.** Reads can be retried freely. For state-changing calls, retry only if they carry an **idempotency key** (Chapter 2.9).
* **Backoff with jitter.** Wait longer after each failure (1 s, 2 s, 4 s) with a small random variation, so many clients don't retry in lockstep.
* **A bounded number of attempts, and an overall timeout.** The rule of thumb is: retry a finite number of times, within an overall timeout. This must be written in code, not left to the model.
* **Separate transient from permanent failures.** A timeout may succeed on retry. "Invoice 42 not found" never will. Retrying a permanent error is wasted work, so classify errors before deciding.
* **Retry at the right level.** Retry the failed *tool call*, not the whole task from the beginning. Checkpoints make that possible.

---

## Chapter 3.9 — Human-in-the-loop (HITL)

### What it is

**Human-in-the-loop** means the system deliberately **pauses and asks a person** at defined moments, instead of acting alone.

### When should the system pause?

Do not leave this to the model's mood. Define rules in code. Common triggers:

**1. By the risk of the action.** Classify every tool:


| Tier       | Examples                                                               | Policy                              |
| ---------- | ---------------------------------------------------------------------- | ----------------------------------- |
| Safe       | search, read, look up                                                  | run automatically                   |
| Reversible | create a draft, add an internal note                                   | run automatically, make it undoable |
| High-risk  | file a return, delete, pay, send an external email, change permissions | **always pause for approval**       |


**2. By uncertainty.** If the system cannot tell which of two customers the user means, it should *ask*, not guess.

**3. By policy.** Some actions need approval regardless of how sure the model is (money above a threshold, anything touching personal data).

### How the pause works

We just saw it: save state, set `WAITING_APPROVAL`, release the worker, show the approver a clear summary. When the human responds, the task becomes `WORKING` again and continues from its checkpoint.

### What a good approval request shows

The approver must be able to decide *without guessing*: **what will happen, to what, with which values, and what can't be undone.** "Approve action?" is a poor request. "File the December 2025 sales-tax return for Acme Corp. This cannot be undone." is a good one. Also let the approver **edit** the inputs, not only accept or reject.

### Approvals have their own failure modes

* **Approval fatigue:** if everything asks, people click "yes" blindly. Reserve approvals for what truly matters.
* **Stale approvals:** if the facts changed while waiting, the approval may no longer apply. Re-check the key facts before executing.
* **Authorisation:** make sure the *approver* is allowed to approve this action.

### Human-on-the-loop: a different kind of oversight

You will often hear a related term, **human-on-the-loop** (HOTL). It is easy to confuse with human-in-the-loop, because the words differ by one small word. The difference, however, is large.

#### The key difference: who acts first?

* **Human-in-the-loop (HITL):** the system **stops and waits**. The action does *not* happen until a person approves it. The human is a **gate**.
* **Human-on-the-loop (HOTL):** the system **goes ahead on its own**, while a person **watches over it** and can step in to pause, correct or reverse. The human is a **supervisor**.

A comparison from everyday life:

* A **new bank clerk** must get a manager's signature on every large withdrawal *before* handing over the cash. That is in-the-loop.
* An **experienced clerk** handles routine withdrawals alone, while a manager glances at the day's reports, reviews a sample of transactions, and gets an alert if something looks unusual. That is on-the-loop.

For completeness, a third level exists: **human-out-of-the-loop**, where the system acts fully alone and nobody monitors it in real time. This is only appropriate for low-risk, easily reversible tasks.

```
Gate (in the loop)    :  Agent proposes ──► HUMAN APPROVES ──► Action runs
Supervisor (on the loop): Agent acts ──► Action runs ──► Human watches, can pause / undo
Unsupervised (out)     :  Agent acts ──► Action runs ──► (nobody watching live)
```

#### How the two compare


| Question                           | In the loop (HITL)                             | On the loop (HOTL)                                        |
| ---------------------------------- | ---------------------------------------------- | --------------------------------------------------------- |
| When does the human act?           | **Before** the action                          | **During or after** the action                            |
| Does the system wait?              | Yes                                            | No                                                        |
| Speed                              | Slow: limited by human response time           | Fast                                                      |
| How many tasks can it handle?      | Limited by how many people can approve         | Very many, because humans only supervise                  |
| What happens if the agent errs?    | The error is caught **before** it takes effect | The error takes effect first, then is caught              |
| What must exist for it to be safe? | A clear approval request                       | Monitoring, alerts, a way to pause, and a way to **undo** |


The last row is the most important. **On-the-loop is only safe when mistakes can be noticed quickly and reversed.** If an action cannot be undone, supervising it after the fact is too late.

#### What on-the-loop supervision actually consists of

It is not "someone vaguely keeps an eye on things". It is a concrete set of mechanisms that must be built:

1. **Live visibility.** A dashboard or feed shows what the agent is doing: actions taken, volumes, error rates, costs.
2. **Alerts on abnormal behaviour.** Rules such as "the number of refunds issued this hour is more than double the usual" notify a person.
3. **Sampled review.** A person regularly inspects a random sample of completed actions, say 5%, to catch quality problems that no alert would flag.
4. **A pause or kill switch.** A single control that stops the agent immediately, without needing a code deployment.
5. **Undo windows and compensations.** Actions are designed to be reversible for some period, using the saga idea from Chapter 3.11.
6. **An audit trail.** Every action is recorded with who or what did it, and why, so problems can be investigated afterwards.
7. **Escalation to in-the-loop.** When the agent is unsure, or an action crosses a risk threshold, it automatically switches from "act" to "ask". This keeps the two approaches working together instead of competing.

#### A worked example: refunds

Imagine an agent that handles customer refund requests. A sensible design mixes all three levels, chosen by the **amount at risk**. *(The amounts below are invented for illustration; a real organisation sets its own.)*


| Refund amount | Oversight style           | What happens                                                                                                                                                                                                                  |
| ------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Up to 50      | **On the loop**           | The agent refunds automatically. A supervisor sees a live dashboard, 5% of refunds are reviewed daily, and an alert fires if the hourly refund count exceeds twice its normal level. Refunds can be reversed within 24 hours. |
| 50 to 500     | **In the loop**           | The agent prepares the refund and pauses. A support lead approves or edits it.                                                                                                                                                |
| Above 500     | **In the loop, stricter** | Requires approval from a manager, and the approval is logged.                                                                                                                                                                 |


Why this works: the small, frequent, reversible refunds are handled quickly, with supervision catching patterns. The rare, costly ones are never left to chance.

#### Choosing between them

Ask three questions about any action the agent can take:

1. **How bad is a mistake?** (small inconvenience versus legal or financial damage)
2. **Can it be undone, and how fast?** (reversible within minutes versus permanent)
3. **How often does it happen?** (a handful a day versus thousands)


| Mistake cost | Reversible? | Volume | Typical choice                 |
| ------------ | ----------- | ------ | ------------------------------ |
| High         | No          | Any    | **In the loop**, always        |
| High         | Yes         | Low    | In the loop                    |
| Low          | Yes         | High   | **On the loop**                |
| Low          | Yes         | Low    | On the loop or fully automatic |


Notice that **volume** pushes towards on-the-loop (humans cannot approve thousands of items), while **irreversibility and severity** push towards in-the-loop.

#### Pitfalls of each

* **Rubber-stamping (in the loop):** when people approve hundreds of requests a day, they stop reading them. The gate exists on paper only. This is a form of **automation bias**: trusting the machine's suggestion because it is usually right. The remedy is to ask for approval less often and to show clearer summaries.
* **Detection lag (on the loop):** the supervisor may notice a problem hours later. By then, the agent may have repeated the mistake many times. The remedy is fast alerts and rate limits, so a runaway agent can only do limited damage.
* **Supervisor without power (on the loop):** if a person can see a problem but has no pause button, supervision is theatre. Control must be real.
* **Skill decay:** if humans rarely do the task, they may lose the ability to judge it. Periodic hands-on review keeps their judgement sharp.
* **Unclear accountability:** decide in advance who is responsible when the agent errs under supervision.

> **Pause and check yourself.**
>
> 1. In one sentence, what separates in-the-loop from on-the-loop? *(In the loop, the human approves before the action. On the loop, the system acts and the human supervises and can intervene.)*
> 2. Why must on-the-loop systems include an undo mechanism? *(The error takes effect before it is noticed, so it must be reversible.)*
> 3. Why can you not use in-the-loop for thousands of items per hour? *(Humans cannot keep up, and approvals degrade into rubber-stamping.)*
> 4. Name two mechanisms that make on-the-loop supervision real rather than nominal. *(For example: alerts on abnormal behaviour, and a working kill switch.)*

---

## Chapter 3.10 — Memory: what the agent remembers and where

Recall from Part 0 that a model only knows what is on its desk. "Memory" for an agent is about *what we put on the desk, from where*. It helps to separate three kinds.


| Kind                | What it holds                                                        | Where it lives                                | Picture                      |
| ------------------- | -------------------------------------------------------------------- | --------------------------------------------- | ---------------------------- |
| **Working memory**  | The current task: recent messages, tool results                      | The context window, for this task only        | Papers on the desk right now |
| **Episodic memory** | What happened in past sessions: previous conversations, decisions    | A database, fetched when relevant             | A diary you flip through     |
| **Semantic memory** | Stable facts and knowledge: policies, product docs, user preferences | A knowledge base, retrieved with RAG (Part 1) | A reference library          |


### The fundamental challenge: the desk is finite

A long task or chat eventually overflows the desk. Common tactics:

* **Summarise** older turns into a short recap and drop the original text.
* **Trim tool outputs** to the fields that matter. A 5,000-line result need not stay on the desk once it has been used.
* **Retrieve on demand** instead of pre-loading. Keep long material outside, and bring in passages only when needed.
* **Store the complete history in the Task Store**, even though the desk holds only part. The record is the truth. The desk is a working copy.

### A memory danger

Memory can store **wrong or malicious content**. If an injected instruction (Chapter 2.8) is written into long-term memory, it can resurface in later sessions. Treat memory writes as untrusted input, limit who can write what, and never store secrets in memory.

---

## Chapter 3.11 — Undoing a failed multi-step action: the saga pattern

### The problem

Imagine a three-step task: **book a flight, book a hotel, charge the card.** If step 2 fails, you are left with a flight you may not want. A database transaction could simply roll back, but these are *separate external systems*; there is no single "undo everything" button.

### The saga idea

For every step that changes the world, define a matching **compensating action**, a step that *semantically undoes* it. If a later step fails, run the compensations for the completed steps, in reverse order.


| Step        | Compensation (its undo) |
| ----------- | ----------------------- |
| Book flight | Cancel flight           |
| Book hotel  | Cancel hotel            |
| Charge card | Refund card             |


If hotel booking fails: run "Cancel flight", leaving things as they started.

### Be honest about limits

* Some actions **cannot be undone**: an email sent, a return filed with a government authority. For these, the answer is *prevention*, not repair: require approval **before** acting.
* A compensation can itself fail, so it also needs retries and a record of its state.
* Compensations restore a *business-equivalent* state, not literally the original (the refund may take days, the cancellation may carry a fee).

So a good agent design combines three ideas: **approve before irreversible steps, checkpoint after each step, and compensate when something fails midway.**

---

## Chapter 3.12 — Why not just one big agent?

A single agent with many tools and long instructions tends to degrade as it grows: crowded desk, conflicting instructions, harder testing. The common remedy is **several cooperating agents**, each focused on one domain, coordinated by an orchestrator. That introduces new questions: how do agents talk to one another, who is in charge, and who is responsible when something fails? Those questions have their own protocol and are the subject of **Part 5 (A2A)**. For now, hold one principle: whether there is one agent or ten, each still needs the control skeleton from this chapter.

---

## Chapter 3.13 — A symptom guide


| What you observe                      | Likely cause                      | Fix                                                   |
| ------------------------------------- | --------------------------------- | ----------------------------------------------------- |
| Agent repeats the same call endlessly | No loop guard                     | Step limit, budget, fingerprint check                 |
| Work lost after a restart             | State kept only in worker memory  | Task Store plus checkpoint after every step           |
| An action ran twice                   | Retry without idempotency         | Idempotency key                                       |
| Agent did something risky unasked     | Model decided its own permissions | Risk tiers enforced in code, approvals                |
| Users approve everything blindly      | Too many approvals                | Limit approvals to high-risk steps                    |
| Long tasks time out in the browser    | Request held open                 | Return a `task_id`, run in background, stream or poll |
| Agent forgets earlier context         | Desk overflowed                   | Summarise, trim, store history externally             |
| Half-finished state after failure     | No compensation plan              | Saga, or approval before irreversible steps           |


---

## Chapter 3.14 — Putting Part 3 together

> An **agent** is a loop in which a model repeatedly decides, acts and observes. Left bare, it can loop forever, lose its work, act without permission and cannot wait. So we wrap it in a **deterministic skeleton**: named **states**, a **Task Store** with a claim-ticket `task_id` and leases, a **checkpoint** after every step, **loop guards** (limits, budgets, fingerprinting, circuit breakers), **idempotent retries**, **risk-tiered approvals** that pause the task, **layered memory** that respects the finite desk, and **compensations** for failures midway. The model supplies judgement. The code supplies safety.

> **Final self-check.**
>
> 1. Define an agent in one sentence.
> 2. Why is "the model decides when to stop" a poor design?
> 3. In the checkpoint trace, why is it safe that worker A disappeared at step 3?
> 4. What does a lease protect against?
> 5. Give two triggers for human approval that do not depend on the model's own confidence.
> 6. When can a saga not help, and what do you do instead?

*Co-authored with AI from Glean · gen:739ff24ed80149fea0b657af33c9ebde.3 · 2026-12-25T17:33:25Z*