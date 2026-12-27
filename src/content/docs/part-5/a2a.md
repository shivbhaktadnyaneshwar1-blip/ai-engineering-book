---
title: Part 5 — A2A and multi-agent systems
description: A2A v1.0 — when agents collaborate, agent cards, tasks across boundaries, orchestration, and migration from 0.3.
sidebar:
  order: 1
---

*This part builds on Part 2 (MCP, tokens and scopes), Part 3 (agents, task states, the Task Store, approvals) and Part 4 (harness, guardrails). Each earlier idea is re-explained when it appears. As before, examples are worked step by step and simulations are actually run.*

*A note on versions: this edition is written against* ***A2A version 1.0*** *(released 12 March 2026, with a patch release on 28 May 2026). The concepts in this part are stable. The names on the wire changed substantially between version 0.3 and 1.0, and many tutorials still show the old names. Where an older name matters, the text says so, and Chapter 5.13 summarises the differences and a migration approach. Confirm details against the official specification before building.*

---

## Chapter 5.1 — Why more than one agent?

### Starting point: one agent is often enough

Part 3 described a single agent: a model in a loop, with tools, wrapped in control code. For many products, that is the right design. Before adding more agents, it is worth asking honestly *why* one would.

### Reasons that justify several agents

1. **Different owners.** A returns team, a billing team and a support team each understand their own domain and release on their own schedule. Letting each team own an agent that encapsulates its expertise matches how organisations actually work. One central agent that must know everything about every product becomes a bottleneck.
2. **Focused context.** A single agent that carries instructions and tools for ten domains crowds the model's desk (Part 0) and chooses worse. A specialist agent carries only its own domain's material.
3. **Different capabilities or technology.** One agent may be built with a different framework, or run with different hardware or a differently trained model.
4. **Security boundaries.** An agent that handles sensitive data can be kept in a separate, more tightly controlled environment, with a narrow interface to the rest.
5. **Independent testing and release.** Each specialist can be evaluated and updated without retesting everything.
6. **Collaboration across organisations.** A company's agent may need to talk to a partner's agent that the company does not build or control.

### Reasons to be careful

Adding agents is not free. Every extra agent brings:

* **More latency:** each hand-off is another round trip, and often another model call.
* **More cost:** more model calls, more tokens.
* **Error amplification.** Agents pass text to one another, and an early misunderstanding can be repeated and magnified by each later agent. This is like a message passed along a line of people.
* **Context loss.** Each agent sees only what it was handed. Details that mattered in the first conversation may not survive the hop.
* **Harder debugging.** A bad answer may come from any agent in the chain.
* **More security surface.** Every connection between agents is a trust boundary to secure (Chapter 5.9).

### A sensible rule

> **Use the simplest structure that works.** A reasonable order of preference is: first, a single agent with well-chosen tools; second, a single agent with tools and skills (Part 4); and only then several agents, when there is a real reason such as separate ownership, separate security boundaries or genuinely different capabilities.

A test sometimes used in practice: *can this specialist's whole behaviour be captured by a better set of instructions plus a set of tools?* If yes, it probably does not need to be a separate agent. A separate agent is justified when its behaviour requires **its own code, its own logic or its own long-running state**, not merely a better prompt.

---

## Chapter 5.2 — Two protocols for two relationships: MCP and A2A

Two standards often appear together, and they are frequently confused. They solve **different problems**.

### MCP: an agent talking to a *tool*

In Part 2 we saw that MCP standardises how an agent discovers and calls **tools**: functions with typed inputs and outputs, usually deterministic. A tool does a defined job when called and returns a result.

### A2A: an agent talking to *another agent*

**A2A** stands for **Agent-to-Agent**. It is an open protocol for how one agent **discovers, talks to and delegates work to another agent**, including agents built by different teams, companies or frameworks.

### What is the real difference between a tool and an agent?

This is the key idea, so we take it slowly.

* A **tool** is *transparent and predictable*. You give it specific inputs, it runs fixed code, and it gives back an output. You know what it does.
* An **agent** is *opaque and autonomous*. You give it a **goal in natural language**. It decides *by itself* how to pursue it, which may involve its own reasoning, its own tools, several steps, questions back to you, and a long time. You usually do not see inside.

An analogy: a **tool** is a vending machine. You press a precise button and get a precise item. An **agent** is a **contractor**. You describe what you want done ("renovate the kitchen"), and they work out the steps, may phone you with questions, and report back when finished.

### Comparing the two protocols


|                                 | MCP                                  | A2A                                                     |
| ------------------------------- | ------------------------------------ | ------------------------------------------------------- |
| **Relationship**                | Agent ↔ tool or data source          | Agent ↔ agent                                           |
| **What is called**              | A function with a typed input schema | An agent, given a goal in messages                      |
| **Predictability**              | High, mostly deterministic           | Lower, the remote agent reasons for itself              |
| **Typical duration**            | Short                                | Can be long, with several turns                         |
| **Back-and-forth**              | Rare                                 | Common (questions, clarifications, approvals)           |
| **How capability is described** | A typed schema per tool              | An **Agent Card** describing skills in natural language |
| **Unit of work**                | A tool call                          | A **task** with a lifecycle                             |


They are **complementary**, not competing. A common arrangement: an orchestrating agent talks to specialist agents using A2A, and each specialist agent in turn uses MCP to call its own tools.

```
User ─► Orchestrator agent ──A2A──► Returns agent ──MCP──► returns tools / APIs
                           └─A2A──► Billing agent ──MCP──► billing tools / APIs
```

---

## Chapter 5.3 — The building blocks of A2A

*This chapter is written against* ***A2A version 1.0****, released on 12 March 2026, with a bug-fix patch (1.0.1) on 28 May 2026. Version 1.0 changed almost every name on the wire compared with the earlier 0.3 version that many articles still show. Chapter 5.13 lists the differences and a migration approach. The JSON below is illustrative, so confirm field names against the official specification before building.*

### Where the protocol is defined

The authoritative definition of every A2A object and operation is a Protocol Buffers file called `a2a.proto`. **Protocol Buffers** (often shortened to "protobuf") is a language for describing data structures precisely. Everything else, including the JSON examples in this chapter, is a mapping of that one definition. The JSON follows a standard called **ProtoJSON**, which is why field names are written in camelCase (`contextId`) and enumeration values in capitals (`TASK_STATE_COMPLETED`).

A2A can travel over three **protocol bindings**. A *binding* is the concrete way messages physically move:

* **JSON-RPC 2.0 over HTTPS** (the most common, and the same message convention as MCP, Chapter 2.4),
* **gRPC** (a binary, high-performance remote-call system), and
* **HTTP+JSON**, which looks like an ordinary REST web API.

An agent that offers several bindings must provide the **same functionality** through each of them. There are **eleven operations** in total, such as sending a message, getting a task, cancelling a task and subscribing to a task. In the REST binding, "send a message" is `POST /message:send` and "get a task" is `GET /tasks/{id}`.

### 1. The Agent Card: a business card for an agent

Before one agent can use another, it must learn **what the other can do and how to reach it**. The **Agent Card** is a small JSON document that an agent publishes. It is the agent's **business card and capability contract**.

```json
{
  "name": "Returns Agent",
  "description": "Prepares and files sales-tax returns for a customer account. Does not answer general tax-rate questions.",
  "version": "1.2.0",
  "supportedInterfaces": [
    { "url": "https://agents.example.com/returns/a2a", "protocolBinding": "JSONRPC", "protocolVersion": "1.0" },
    { "url": "https://agents.example.com/returns/a2a-legacy", "protocolBinding": "JSONRPC", "protocolVersion": "0.3" }
  ],
  "capabilities": { "streaming": true, "pushNotifications": false, "extendedAgentCard": false },
  "defaultInputModes": ["text/plain"],
  "defaultOutputModes": ["text/plain", "application/json"],
  "skills": [
    {
      "id": "file-return",
      "name": "File a return",
      "description": "Validate and file the return for a given period, after the user approves.",
      "tags": ["returns", "filing"],
      "examples": ["File my December return"]
    }
  ]
}
```

Read the important parts:

* **`description` and `skills`** say, in natural language, what the agent does **and what it does not do**. The orchestrator's routing depends heavily on this text (Chapter 5.6). A vague description leads to wrong routing.
* **`supportedInterfaces`** replaces the single `url` of earlier versions. It is an **ordered list**, and the order is the agent's preference. Each entry names a **binding**, an **address** and the **protocol version** spoken there. A client walks the list and picks the first entry it understands. Listing two entries with different versions, as above, lets one agent serve old and new clients during a migration. An entry may also carry an optional **tenant** string, which the client must send back on every request.
* **`capabilities`** declare optional features, such as streaming, push notifications and whether an extended card exists.
* **`defaultInputModes` and `defaultOutputModes`** list the kinds of content the agent accepts and returns.
* Eight fields are required: `name`, `description`, `version`, `supportedInterfaces`, `capabilities`, `defaultInputModes`, `defaultOutputModes` and `skills`. Cards may also declare how callers must authenticate (`securitySchemes`), an owner (`provider`), an icon and signatures.

**Where the card is found.** The standard place is `https://{domain}/.well-known/agent-card.json`. A *well-known URI* is a fixed, agreed path on a domain, so a client can find a document knowing only the domain name. Older articles show `/.well-known/agent.json`, which belonged to an early version and was renamed in 0.3. A card can also be found through a **registry** (a catalogue of agents) or configured directly. Servers should send caching headers such as `Cache-Control` and `ETag`, so clients can re-check cheaply whether the card changed.

**Two optional extras.** An agent may keep some skills out of the public card and offer them only to authenticated callers through an **extended card**, fetched with a `GetExtendedAgentCard` operation. A card may also be **signed**, using a JSON Web Signature, so that a client can check that it was not altered and really comes from its owner (Chapter 5.9).

The card is the A2A equivalent of the tool list in MCP, but written **in natural language** rather than as strict schemas, because the agent's behaviour is open-ended.

### 2. The Message and its Parts

A **message** is one turn of the conversation, sent either by the caller (role `ROLE_USER`) or by the agent (role `ROLE_AGENT`). Each message holds one or more **parts**. In version 1.0 there is **one kind of part**, and which member is present tells you what it holds:

```text
{ "text": "File my December 2025 return" }
{ "data": { "period": "2025-12", "jurisdictions": 3 }, "mediaType": "application/json" }
{ "url": "https://files.example.com/return-draft.pdf", "mediaType": "application/pdf" }
```

A part holds `text`, or structured `data`, or a `url` pointing to a file, or `raw` bytes. An optional `mediaType` (for example `application/json`) says how to interpret it. Earlier versions used separate part types, each tagged with a `kind` field. That tag no longer exists in 1.0.

### 3. The Task: the unit of work

When one agent asks another to do something that may take a while, the work becomes a **task**, with its own identifier and **lifecycle** (Chapter 5.4). A task can pass through several messages, produce results, and be queried later. This is the same idea as the Task Store of Part 3: the work has an address, so it can outlive any single connection.

A task also belongs to a **context** (a `contextId`), which groups related tasks and messages into one conversation. A server may answer a message **directly with a message** (for something trivial) or **with a task** that it then tracks.

### 4. The Artifact: the result

The finished product of a task (a document, a data file, a structured result) is delivered as an **artifact**, made of parts, as opposed to the conversational messages exchanged along the way.

### A first exchange, step by step

The caller sends a message to the Returns Agent. Every request carries a header saying which version of the protocol it speaks:

```
POST /returns/a2a HTTP/1.1
A2A-Version: 1.0
Content-Type: application/json
```

```json
{
  "jsonrpc": "2.0",
  "id": "1",
  "method": "SendMessage",
  "params": {
    "message": {
      "role": "ROLE_USER",
      "messageId": "m-1",
      "parts": [ { "text": "File my December 2025 return" } ]
    }
  }
}
```

The agent replies with a **task** whose status says it needs more input:

```json
{
  "jsonrpc": "2.0",
  "id": "1",
  "result": {
    "task": {
      "id": "task-9",
      "contextId": "ctx-3",
      "status": {
        "state": "TASK_STATE_INPUT_REQUIRED",
        "message": {
          "role": "ROLE_AGENT",
          "messageId": "m-2",
          "parts": [ { "text": "The return has no errors. Approve filing for December 2025?" } ]
        }
      }
    }
  }
}
```

Read it carefully:

1. The reply is not a plain answer. It is a **task** with identifier `task-9`.
2. The task's **state** is `TASK_STATE_INPUT_REQUIRED`. The agent has paused and is asking a question. This is the **human-in-the-loop** pause from Chapter 3.9, expressed in the protocol itself.
3. The caller shows the question to the user. When the user answers, the caller sends another message **to the same task**, by including `task-9` and `ctx-3`. The agent resumes, files the return, and the state becomes `TASK_STATE_COMPLETED`, with the result delivered as an artifact.
4. **Why did the reply come back already paused?** By default, `SendMessage` is **blocking**. The server waits until the task reaches a terminal state (finished) or an **interrupted** state (waiting for the caller), and only then answers. A caller that does not want to wait sets `returnImmediately` to true and then follows the task by polling, streaming or push notification (Chapter 5.4). Blocking is convenient for a quick lookup and dangerous for a task that takes an hour behind a load balancer that gives up after 60 seconds.

### Version negotiation: the `A2A-Version` header

Because the wire format changed so much between versions, A2A makes versions explicit:

* A client **must send** `A2A-Version` on every request, in the form `Major.Minor`, such as `1.0`. Patch numbers are not part of negotiation.
* A server that cannot serve the requested version must return a `VersionNotSupportedError`.
* **An empty or missing header means version 0.3, not "latest".** A client that forgets the header is therefore silently treated as an old client.

A small simulation of a dual-version agent shows these rules together. In it, the *method name* also decides which shapes the answer uses, as some dual-version servers do. (The simulation models the rules described in the specification material. It is not an SDK.)

```
method=SendMessage   A2A-Version=1.0   -> accept, answer in 1.0 shapes (header said 1.0)
method=SendMessage   A2A-Version=None  -> accept, answer in 1.0 shapes (header said 0.3)
method=message/send  A2A-Version=0.3   -> accept, answer in 0.3 shapes (header said 0.3)
method=SendMessage   A2A-Version=1.0.1 -> accept, answer in 1.0 shapes (header said 1.0)
method=SendMessage   A2A-Version=2.0   -> REJECT VersionNotSupportedError (before the method runs)
```

Notice the second line. A strict server would read the missing header as 0.3 and might refuse a 1.0 method name. This lenient server decided by method name instead. Behaviour here differs between implementations, so a client should never rely on leniency and should **always send the header**.

### Errors

In 1.0, errors keep the familiar JSON-RPC codes but carry **typed details**: an `ErrorInfo` object with a machine-readable `reason` (for example `TASK_NOT_FOUND`) and a domain (`a2a-protocol.org`). The REST binding uses the standard `google.rpc.Status` shape. Code that matches on reasons keeps working across bindings, whereas code that matches on message text breaks.

> **Pause and check yourself.**
>
> 1. What is a protocol binding, and name the three in A2A 1.0. *(The concrete way messages travel. They are JSON-RPC over HTTPS, gRPC and HTTP+JSON.)*
> 2. Why did `supportedInterfaces` replace the single `url` of the Agent Card? *(One agent can offer several bindings and versions, each with its own address, in order of preference.)*
> 3. Where is an Agent Card normally found? *(At `/.well-known/agent-card.json` on the agent's domain, or through a registry.)*
> 4. How do parts differ in version 1.0 compared with 0.3? *(There is one part type, identified by which member is present, instead of separate types tagged with `kind`.)*
> 5. Why did the first reply in the example already show `TASK_STATE_INPUT_REQUIRED`? *(`SendMessage` is blocking by default, so it returns at a terminal or interrupted state.)*
> 6. What does a missing `A2A-Version` header mean, and why does that matter? *(Version 0.3. The caller silently gets old behaviour.)*

---

## Chapter 5.4 — The task lifecycle

A2A tasks move through named states. These are close to the task states in Chapter 3.3, because both solve the same problem. Version 1.0 defines **nine** values, written in capitals with a prefix.


| State                       | Group           | Meaning                                                                                                |
| --------------------------- | --------------- | ------------------------------------------------------------------------------------------------------ |
| `TASK_STATE_SUBMITTED`      | Active          | The task has been received but not started.                                                            |
| `TASK_STATE_WORKING`        | Active          | The agent is actively processing.                                                                      |
| `TASK_STATE_INPUT_REQUIRED` | **Interrupted** | Paused. The agent needs information or approval from the caller or user.                               |
| `TASK_STATE_AUTH_REQUIRED`  | **Interrupted** | Paused. Further authorisation is needed before it can continue.                                        |
| `TASK_STATE_COMPLETED`      | **Terminal**    | Finished successfully. Results are in artifacts.                                                       |
| `TASK_STATE_FAILED`         | **Terminal**    | Ended with an error.                                                                                   |
| `TASK_STATE_CANCELED`       | **Terminal**    | Stopped on request.                                                                                    |
| `TASK_STATE_REJECTED`       | **Terminal**    | The agent declined to take the task on.                                                                |
| `TASK_STATE_UNSPECIFIED`    | (none)          | A placeholder that exists because the underlying data format needs a zero value. Treat it as an error. |


```
SUBMITTED ─► WORKING ─► COMPLETED
                │  ▲
                ▼  │ (caller responds on the same task)
     INPUT_REQUIRED / AUTH_REQUIRED
                │
                ├─► FAILED
                ├─► CANCELED
                └─► REJECTED
```

The states that end the task (`COMPLETED`, `FAILED`, `CANCELED`, `REJECTED`) are called **terminal**: once reached, the task does not continue. A caller must handle each of them. A frequent mistake is to handle only `COMPLETED` and to leave the caller hanging forever if the task fails. A second frequent mistake is to treat the two **interrupted** states as errors. They are pauses. The task keeps its identifier and continues when the caller replies.

### Rules worth knowing

* **A follow-up message must go to an interrupted task, not a finished one.** Sending a message to a task already in a terminal state is rejected with `UnsupportedOperationError`. A follow-up after completion ("also file January") belongs in a **new task in the same context** (same `contextId`).
* **Reply on the same task.** To answer a question from `INPUT_REQUIRED`, the new message carries the same task identifier and context identifier.
* **One response pattern per call.** For a single request an agent either answers with **one message**, or creates a **task and then updates it** until it reaches a terminal state. Mixing the two patterns is a protocol violation, and at least one source reports that version 1.0 implementations now enforce this at runtime.
* **`AUTH_REQUIRED` grants nothing by itself.** Moving into that state does not authorise anything. The credential is obtained out of band (outside the protocol, for example through a sign-in page), and it must **not widen** what the task is allowed to do.

A short simulation of the follow-up rule (real output):

```
while waiting for input : accepted by task-9 (state TASK_STATE_INPUT_REQUIRED)
after completion        : UnsupportedOperationError: task task-9 is TASK_STATE_COMPLETED; start a NEW task in context ctx-3
new task, same context  : accepted by task-10 (state TASK_STATE_WORKING)
```

### How a caller learns about progress

A long task cannot keep a connection open indefinitely. A2A supports several patterns, each suited to different needs:


| Pattern                            | How it works                                                                                                                   | Good for                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| **Blocking request** (the default) | Send a message and wait. The reply arrives at a terminal or interrupted state                                                  | Short tasks                                                |
| **Non-blocking request**           | Set `returnImmediately`. The reply returns at once with the task in an in-progress state                                       | Anything long, combined with one of the patterns below     |
| **Streaming**                      | `SendStreamingMessage` keeps a connection open and delivers events as they happen, using **Server-Sent Events (SSE)** (Part 2) | Live progress shown to a user                              |
| **Polling**                        | Call `GetTask` every so often                                                                                                  | Simple clients, flaky connections                          |
| **Push notification (webhook)**    | The agent calls a web address supplied by the caller when something changes                                                    | Very long tasks, where holding a connection is impractical |


**What a stream contains.** If the agent returns a task, the stream **begins with the task itself**, followed by status updates and artifact updates. Each event is wrapped so that exactly one member is present (`task`, `message`, `statusUpdate` or `artifactUpdate`). There is **no "final" flag**: the stream **closes** when the task reaches a terminal state, and that closure is the signal.

**If the connection drops.** The caller calls `SubscribeToTask`. By specification, the stream starts again with the **current task**, so nothing is lost between an earlier `GetTask` and the new subscription. This is exactly the reconnection pattern of Chapter 3.6: the *work* and the *connection* are separate things. Several concurrent streams on one task are allowed, and each receives the same events in the same order.

**Finding earlier work.** Version 1.0 added `ListTasks`, which lists tasks page by page using a cursor. The specification sets a default of 50 tasks per page and a maximum of 100. A caller that restarted can therefore find tasks it started before. The next section shows every pattern in action.

### The five ways to follow a task, with worked examples

The table above names the patterns. This section shows each one working, using one running scenario: *a caller asks the Returns Agent to prepare a December 2025 return, which takes about an hour.* The wire examples show the JSON-RPC form. The simulations use **synthetic** work (one unit of work per "tick" of a pretend clock), so they show behaviour, not real timings.

#### Pattern 1: Blocking (the default)

The caller sends `SendMessage` and the connection stays open until the task reaches a terminal state or an interrupted state. The specification says the reply then carries the latest task state with all artifacts. A simulation compares a server with no time limit against a path (for example a load balancer) that cuts connections after 3 ticks:

```
no limit: reply after 5 ticks with state COMPLETED
load balancer limit 3 ticks: connection cut at tick 3; caller holds NO task id; agent keeps working -> now WORKING, step 3/5
```

The second line is the danger. The connection died, the caller never received a task identifier, and the agent is still working. The caller cannot ask about the task, cannot cancel it, and may start it a second time. **Blocking suits quick lookups where the answer arrives in seconds.** For anything that can outlast the shortest timeout on the path, use one of the next patterns.

#### Pattern 2: Non-blocking request plus polling

The caller sets `returnImmediately` to `true`. The server creates the task and answers **at once** with the task in an in-progress state. The caller now holds an identifier and can ask for the status whenever it likes with `GetTask`.

```json
{
  "jsonrpc": "2.0",
  "id": "2",
  "method": "SendMessage",
  "params": {
    "message": {
      "role": "ROLE_USER",
      "messageId": "m-10",
      "parts": [ { "text": "Prepare my December 2025 return" } ]
    },
    "configuration": { "returnImmediately": true }
  }
}
```

The reply comes back in milliseconds:

```json
{
  "jsonrpc": "2.0",
  "id": "2",
  "result": {
    "task": {
      "id": "task-11",
      "contextId": "ctx-4",
      "status": { "state": "TASK_STATE_SUBMITTED" }
    }
  }
}
```

Later, the caller checks progress. `historyLength` limits how many earlier messages come back, and `0` asks for none:

```json
{
  "jsonrpc": "2.0",
  "id": "3",
  "method": "GetTask",
  "params": { "id": "task-11", "historyLength": 0 }
}
```

A good poller does not hammer the server. It waits longer between checks and stops at every state that needs a decision. A simulation with an interval that doubles up to a cap of 4 ticks:

```
SendMessage(returnImmediately=true) -> task-1 in SUBMITTED
  poll 1 at tick 1: WORKING
  poll 2 at tick 3: WORKING
  poll 3 at tick 7: COMPLETED
done after 3 polls (interval doubled up to a cap of 4 ticks)
```

Three polls were enough, where polling every tick would have used seven. The poller must stop on **terminal** states (finished) and on **interrupted** states (the agent is waiting for the caller). Polling suits simple clients and unreliable networks, because each check is a separate short request. Its weakness is delay: news arrives only at the next poll.

Two details from the specification:

* If the server answers a request with a **direct message** instead of a task, there is nothing to follow, and `returnImmediately` has no effect.
* `returnImmediately` has no effect on **streaming** operations, which always deliver updates in real time, and it is independent of push-notification settings.

#### Pattern 3: Streaming

With `SendStreamingMessage` the connection stays open and the server **pushes events down it** as work progresses, using **Server-Sent Events (SSE)** (Part 2). An agent can use this only if its Agent Card says `"streaming": true`. Each event arrives as a `data:` line holding a JSON-RPC response, and each wraps exactly one of `task`, `message`, `statusUpdate` or `artifactUpdate`:

```
data: {"jsonrpc":"2.0","id":"4","result":{"task":{"id":"task-12","contextId":"ctx-4","status":{"state":"TASK_STATE_SUBMITTED"}}}}

data: {"jsonrpc":"2.0","id":"4","result":{"statusUpdate":{"taskId":"task-12","contextId":"ctx-4","status":{"state":"TASK_STATE_WORKING"}}}}

data: {"jsonrpc":"2.0","id":"4","result":{"statusUpdate":{"taskId":"task-12","contextId":"ctx-4","status":{"state":"TASK_STATE_COMPLETED"}}}}
```

*(Artifact events are left out here for brevity. Their inner fields are defined in the specification.)* A simulation shows the order of events and what happens when a connection drops halfway:

```
SendStreamingMessage: events in arrival order
  1 task          state=SUBMITTED
  2 statusUpdate   WORKING
  3 artifactUpdate a-1
  4 statusUpdate   COMPLETED
  stream closes (task is terminal) -> that closure is the end signal

Connection drops after 2 ticks, caller missed events. Calls SubscribeToTask:
  first event is the CURRENT task: id=task-1 state=WORKING (step 2/5)
  then artifactUpdate: a-1
  then statusUpdate: COMPLETED
```

Read it carefully:

1. The stream **starts with the task itself**, then continues with updates.
2. There is **no "final" flag**. The stream **closing** after the terminal state is the signal that the task is over.
3. After a dropped connection, `SubscribeToTask` starts a new stream whose **first event is the current task**. The caller learns where things stand and then receives what follows. Nothing is lost between an earlier `GetTask` and the new subscription.
4. The task never depended on the connection. The *work* and the *connection* are separate things, the same idea as in Chapter 3.6.

Streaming suits **live progress shown to a person** ("checking totals… validating… done"). Its cost is an open connection for the whole task, which is a poor fit for very long tasks and for callers that cannot hold connections.

#### Pattern 4: Push notification (webhook)

Here the caller supplies a web address, and the agent **calls it** when something changes. The caller needs no open connection and no polling loop. This works only if the Agent Card says `"pushNotifications": true`. If it does not, configuration requests fail with `PushNotificationNotSupportedError`. The cleanest approach is to register the webhook **inside the first request**, with the task identifier left out because the task does not exist yet. That leaves no gap in which an early update could be missed:

```json
{
  "jsonrpc": "2.0",
  "id": "5",
  "method": "SendMessage",
  "params": {
    "message": {
      "role": "ROLE_USER",
      "messageId": "m-12",
      "parts": [ { "text": "Prepare my December 2025 return" } ]
    },
    "configuration": {
      "returnImmediately": true,
      "taskPushNotificationConfig": {
        "url": "https://hooks.caller.example/a2a/7f3c",
        "token": "t_7f3c_9b1e",
        "authentication": { "scheme": "Bearer", "credentials": "whsec_for_this_one_webhook" }
      }
    }
  }
}
```

For a task that already exists, `CreateTaskPushNotificationConfig` adds a webhook later (for example after the caller restarted). The specification defines create, get, list and delete operations, and the stored configuration must persist until the task completes or is deleted. One source notes that there is no update operation, so a webhook is replaced by creating a new configuration and deleting the old one.

Each notification is an HTTP POST whose body has the same shape as a stream event. Delivery is **at least once**, which means **duplicates can happen**, so the receiver must cope. A simulation of a receiver that ignores duplicates and treats each notification as a prompt to fetch the real state:

```
task-1 created with returnImmediately=true and a webhook config; connection closed
  webhook got statusUpdate WORKING -> GetTask says COMPLETED
  webhook got artifactUpdate a-1 -> GetTask says COMPLETED
  webhook got statusUpdate COMPLETED -> GetTask says COMPLETED
  duplicate statusUpdate COMPLETED: ignored
```

*(In this simulation the notifications were read after the work had finished, which is why `GetTask` already says COMPLETED. That is realistic: notifications can be delayed or arrive out of order, so the receiver trusts `GetTask`, not the order of arrival.)*

Rules for a safe receiver:

* **Answer with a 2xx status quickly**, and do the heavy work afterwards.
* **Verify the sender.** Anyone who learns the webhook address could post fake notifications. Check the credential, check that the task identifier is one the caller created, and use the extra `token` as a second check.
* **Make handling idempotent**, so a duplicate changes nothing.
* **Treat a notification as a hint, and fetch the truth with `GetTask`.**
* **Give each webhook its own single-purpose secret.** The credential is handed to another organisation's server, which stores it. It must authorise one thing only (posting to that webhook), and never be the caller's own API credential.

Push suits **very long tasks and disconnected callers**. Its costs are a public receiver to build and secure, and a delivery that may be delayed or repeated.

#### Pattern 5: Finding tasks again with `ListTasks`

The first four patterns assume the caller still knows the task identifier. Suppose the caller **restarted** and lost its memory. `ListTasks` lets it **rediscover** its tasks. It is not a way to follow one task. It is a way to find which tasks exist.

```json
{
  "jsonrpc": "2.0",
  "id": "6",
  "method": "ListTasks",
  "params": { "contextId": "ctx-3", "pageSize": 2 }
}
```

The specification defines these optional filters and controls: `contextId`, `status`, `pageSize`, `pageToken`, `historyLength`, `statusTimestampAfter` and `includeArtifacts`. A reply:

```json
{
  "jsonrpc": "2.0",
  "id": "6",
  "result": {
    "tasks": [
      { "id": "task-7", "contextId": "ctx-3", "status": { "state": "TASK_STATE_WORKING" } },
      { "id": "task-5", "contextId": "ctx-3", "status": { "state": "TASK_STATE_INPUT_REQUIRED" } }
    ],
    "nextPageToken": "opaque-cursor-1",
    "pageSize": 2,
    "totalSize": 4
  }
}
```

What the specification requires:

* **Newest first.** Tasks are sorted by their last status update, most recent first.
* **Cursor paging.** The caller passes the previous reply's `nextPageToken` as the next `pageToken`. The token is opaque, which means it should be treated as a ticket and never decoded or built by hand. On the last page `nextPageToken` is present and is an **empty string**.
* **Page size.** At most 50 tasks if `pageSize` is not given. The minimum is 1 and the maximum is 100.
* **Visibility.** Only tasks the caller is **allowed to see** are returned. An agent must scope the list to the authenticated caller.
* **Artifacts are left out by default.** With `includeArtifacts` false (the default), the `artifacts` field must be **absent** from each task, not empty. This keeps replies small. Set it to true only when results are needed.

A simulation with seven tasks of mixed states:

```
7 tasks exist. Caller restarted and lost its ids. ListTasks(pageSize=3), newest update first:
  page 1: ['task-7:WORKING', 'task-6:WORKING', 'task-5:INPUT_REQUIRED'] nextPageToken='3' totalSize=7
  page 2: ['task-4:WORKING', 'task-3:FAILED', 'task-2:COMPLETED'] nextPageToken='6' totalSize=7
  page 3: ['task-1:COMPLETED'] nextPageToken='' totalSize=7
filter status=INPUT_REQUIRED -> ['task-5']  (waiting for a person)
filter contextId=ctx-3, pageSize=2 -> ['task-7', 'task-5'] nextPageToken='2' totalSize=4
includeArtifacts=false -> keys ['id', 'status'] (artifacts field absent)
includeArtifacts=true  -> keys ['artifacts', 'id', 'status']
pageSize=500 requested -> server applies the maximum: pageSize=100
```

*(The simulated tokens look like numbers only because the toy server uses simple positions. A real token is opaque. The "page size 500 becomes 100" line shows what a server that applies the stated maximum would do. A real server may instead report an error, so check how the target agent behaves.)*

Useful recipes:

* **After a restart:** `ListTasks` with `status = TASK_STATE_INPUT_REQUIRED` finds every task waiting for a person, which is the quickest way to rebuild a "needs attention" list.
* **One conversation:** filter by `contextId` to see all work in one chat.
* **Recent changes only:** `statusTimestampAfter` returns tasks updated since a given time.

A caveat, offered as a design observation and not as a rule of the specification: because the order is "most recently updated first", a task that changes **while** the caller is paging can move position. A caller that needs an exact inventory should not assume that a single pass is a perfect snapshot, and should confirm important tasks with `GetTask`.

#### Choosing between the five


| Situation                                            | Best fit                             | Why                                                             |
| ---------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------- |
| Quick lookup, answer in seconds                      | **Blocking**                         | Simplest. No follow-up calls                                    |
| Long task, simple caller, flaky network              | **`returnImmediately` plus polling** | Each check is a short independent request                       |
| A person is watching and wants live progress         | **Streaming**                        | Immediate updates, with `SubscribeToTask` to recover from drops |
| Task may take hours, caller cannot hold a connection | **Push notification**                | The agent calls back. Requires a secured receiver               |
| Caller restarted, or needs "what tasks exist?"       | **`ListTasks`**                      | Rediscovers task identifiers by context, state or time          |


These patterns **combine** well. A robust long-task design is: `returnImmediately` **plus** a webhook for the common case, **`GetTask`** to confirm each notification, a **poll as a safety net** if no notification arrives for too long, and **`ListTasks`** to recover after a restart. Whichever way the caller follows the task, it must handle every terminal state and both interrupted states.

### Interrupted tasks need an expiry

A task in `INPUT_REQUIRED` or `AUTH_REQUIRED` can wait **forever**, if the person never answers, and it keeps holding resources while it waits. The protocol does not set a time limit, so a careful design adds its own and moves stale tasks to a terminal state. *(This is design advice, not a rule of the specification.)* A simulation with a one-hour limit for questions and a 24-hour limit for authorisation shows the effect:

```
task-a: waited 2.0 h in an interrupted state -> moved to TASK_STATE_CANCELED
task-b: waited 10 min in TASK_STATE_INPUT_REQUIRED -> still allowed
task-c: waited 25.0 h in an interrupted state -> moved to TASK_STATE_CANCELED
```

> **Pause and check yourself.**
>
> 1. Give two reasons for using several agents, and two reasons for caution. *(Reasons for: separate owners, focused context, security boundaries. Caution: latency, cost, error amplification, context loss, harder debugging.)*
> 2. What is the difference between a tool and an agent, using the vending machine and contractor pictures? *(A tool takes precise input and returns a precise output. An agent takes a goal and decides how to pursue it.)*
> 3. What is an Agent Card, and why does its description matter? *(A published capability contract. The orchestrator's routing depends on it.)*
> 4. What does the state `TASK_STATE_INPUT_REQUIRED` represent, and is it an error? *(A pause where the agent needs information or approval. It is not an error, and the task continues when the caller replies on the same task.)*
> 5. Why must a caller handle every terminal state, not just `COMPLETED`? *(Otherwise a failed, canceled or rejected task leaves the caller waiting forever.)*
> 6. What should a caller do to ask a follow-up question after a task completed? *(Start a new task in the same context. Messages to a terminal task are rejected.)*
> 7. How does a stream signal that a task has ended? *(By closing. There is no final flag in 1.0.)*
> 8. Why should interrupted tasks have an expiry? *(They can wait forever and hold resources.)*
> 9. Why is a blocking `SendMessage` risky for a task that takes an hour? *(Any timeout on the path can cut the connection. The caller then holds no task identifier, while the agent keeps working.)*
> 10. What does `returnImmediately` change, and when does it have no effect? *(The server answers at once with the task instead of waiting. It has no effect when the reply is a direct message, for streaming calls, or on push configuration.)*
> 11. After a dropped stream, what is the first event of `SubscribeToTask`, and why does it matter? *(The current task. The caller learns the present state and then receives what follows, so nothing is lost.)*
> 12. Why must a webhook receiver be idempotent and still call `GetTask`? *(Delivery is at least once, so duplicates occur, and notifications can be delayed or reordered. `GetTask` holds the authoritative state.)*
> 13. What does `ListTasks` return when the last page is reached, and what is left out by default? *(`nextPageToken` is present and empty. Artifacts are omitted unless `includeArtifacts` is true.)*

---

## Chapter 5.5 — How agents are arranged: topologies

A **topology** is the pattern of who may talk to whom. The choice shapes security, debugging and reliability more than almost any other decision in a multi-agent design.

### 1. Orchestrator (hub-and-spoke)

One central agent, the **orchestrator** (also called a supervisor or manager), receives every request, decides which specialist should handle it, delegates, collects the results and replies. The specialists talk to the orchestrator, not to each other.

```
            ┌──► Specialist A
User ─► Orchestrator ──► Specialist B
            └──► Specialist C
```

*Picture: a hotel front desk. Guests ask the desk, and the desk coordinates housekeeping, the kitchen and maintenance.*

**Strengths:**

* **One place to enforce rules:** identity checks, permissions, content guardrails and audit logging can all be applied at the orchestrator.
* **Predictable paths:** every conversation follows the same shape, so it is easier to test and debug.
* **Loops are harder:** specialists cannot call each other in circles.

**Weaknesses:**

* The orchestrator can become a **bottleneck** and a **single point of failure**.
* It must **know about every specialist**, so adding a new one means registering it.
* Its routing quality limits the whole system.

### 2. Peer-to-peer (mesh)

Any agent may call any other directly.

```
A ◄──► B
▲ ╲   ╱ ▲
│   ╳   │
▼ ╱   ╲ ▼
C ◄──► D
```

*Picture: colleagues in an open office who simply walk up to whoever can help.*

**Strengths:** flexible, no central bottleneck, agents can collaborate in unplanned ways. **Weaknesses:** it is hard to see who called whom, **cycles are easy to create** (Chapter 5.10), permissions multiply (every pair is a trust relationship), errors travel unpredictably, and auditing is difficult. Some organisations therefore **forbid direct agent-to-agent calls** and require everything to pass through an orchestrator.

### 3. Hierarchical

Orchestrators arranged in layers: a top-level orchestrator delegates to domain-level orchestrators, which delegate to specialists. This helps when there are many specialists, because each orchestrator only needs to know a handful. The cost is extra hops and latency.

### 4. Pipeline (sequential hand-off)

Agents are chained in a fixed order, each passing its output to the next, such as *draft → review → format*. It is simple and predictable, but inflexible.

### 5. Blackboard (shared workspace)

Agents do not call each other. They read from and write to a **shared workspace**, the "blackboard", and each acts when it sees something it can contribute to. *Picture: detectives around a case board, each adding clues.* It decouples agents nicely, but needs careful rules for **conflicting writes** and for knowing when the work is finished.

### Choosing


| Situation                                                 | A reasonable topology            |
| --------------------------------------------------------- | -------------------------------- |
| Enterprise product, many teams, need for audit and policy | **Orchestrator**                 |
| Very many specialists                                     | Hierarchical                     |
| Fixed, repeatable workflow                                | Pipeline                         |
| Open-ended collaboration among a small trusted group      | Peer-to-peer, with strict limits |
| Many contributors working on one evolving artifact        | Blackboard                       |


A pattern many organisations settle on is **centralised orchestration with specialists as sub-agents**, because accountability, security and observability stay in one place.

---

## Chapter 5.6 — Routing: choosing the right agent

When a request arrives at an orchestrator, it must answer: *which agent (or agents) should handle this?* This is **routing**, and it is the most important quality factor in an orchestrated system. A brilliant specialist is useless if requests never reach it, and harmful if the wrong one receives them.

### Ways to route

1. **Rules.** "If the request comes from the returns screen, use the Returns Agent." Fast, predictable, free. Use rules wherever the context already makes the answer obvious. Not every decision needs a model.
2. **A model reading Agent Cards.** The orchestrator's model is shown each agent's name, description and skills, and chooses. Flexible, but quality depends on the descriptions and on how many agents there are.
3. **Retrieval over descriptions.** For many agents, embed the descriptions and search them (Part 1) to shortlist a few candidates before the model chooses.
4. **A capability registry or knowledge graph.** A structured catalogue that records what each agent and tool can do, and **who is entitled** to use it. The registry narrows the candidates to those that are both relevant and **permitted** for this user (Chapter 3.5). The model then chooses among a short, safe list.
5. **A cheap classifier first.** A small, fast model decides the *kind* of request, and a second step handles the details.

These are usually **combined**: rules for obvious cases, then a registry for permissions, then a model for the remaining judgement.

### What makes routing fail

* **Overlapping descriptions.** Two agents both say they "handle tax questions". The router cannot tell them apart. Descriptions should state **what the agent does, and also what it does not do**.
* **Requests that span several domains.** "Compare my invoice total with the filing amount" needs two agents. The orchestrator must **split** the request, send the parts (in parallel if independent, in sequence if one depends on the other) and **combine** the answers.
* **Requests no agent can answer.** The system needs an explicit "decline or ask the user" path. Otherwise it forces a poor match.
* **Drift.** When a team edits its Agent Card, routing for other requests can change without anyone noticing. Routing needs regression tests (Part 6).

### Measuring routing

Two simple measures are very useful:

* **Routing accuracy:** the fraction of test requests sent to the correct agent.
* **Hand-off success rate:** the fraction of cases where the right agent was chosen *and* actually completed the work after the hand-off.

---

## Chapter 5.7 — Handing a conversation to a human agent

A special and very common case of hand-off is from an AI agent to a **live human agent**, such as a support specialist. It sounds simple. In practice it has several traps.

### When to hand off

* The user **asks** for a person.
* The agent **cannot resolve** the issue, or has failed several times.
* The topic is **sensitive** or **high-stakes** (disputes, legal, security).
* A **policy** requires a human.
* The system detects strong **frustration**.

### What must travel with the hand-off

A person who joins with no context makes the user repeat everything, which is the experience that hand-offs are meant to avoid. A good hand-off carries:

1. The **conversation so far**, as a faithful transcript.
2. A **short summary** and the **reason** for the hand-off.
3. The user's **verified identity** and **entitlements** (for example, which support level they are entitled to).
4. What the agent **already tried**, and with what result, so the human does not repeat it.
5. Any **open tasks** or pending approvals.

### Keeping both sides in step

After the hand-off, messages flow both ways, and the system must keep one **consistent conversation record**:

* Give every message a **unique identifier**, so a message delivered twice is stored once (the same idempotency idea as Chapter 2.9). Without this, transcripts show **duplicate lines** after a reconnect.
* Decide where the **source of truth** lives: usually a durable store, not the browser or a single connection.
* Handle **reconnection**: when the user's connection drops and returns, the history should be rebuilt from the store, not lost.

### Practical issues

* **No human available** (outside hours, long queue): offer a fallback, such as creating a ticket with the full context.
* **Queue state:** show the user whether they are waiting, connected or finished.
* **Privacy:** transcripts contain personal data, so access control and retention rules apply.
* **Returning to the agent:** decide whether the conversation can go back to the AI afterwards, and what the AI should know about what the human did.

---

## Chapter 5.8 — Allocating work by bidding: the Contract Net Protocol

Simple routing assumes someone already knows which agent is best. Sometimes that is not known in advance. Several agents may be capable, with different current workloads, costs or confidence. A classic approach from distributed systems is the **Contract Net Protocol**, which works like **inviting quotes from contractors**.

### The four steps

1. **Announce.** The manager describes the task and what it needs.
2. **Bid.** Capable agents reply with a bid: their estimated cost, time or confidence. Agents lacking the skill decline.
3. **Award.** The manager picks the best bid by its own criteria and tells the winner. The others are told they were not chosen.
4. **Execute and report.** The winner does the work and reports back. If it fails, the manager can award the task to the next bidder.

### A worked example

A small simulation has three agents. Two can do tax work, one cannot. Each bid is calculated as the agent's base cost multiplied by one plus its current load, so a busier agent bids higher. The real output was:

```
manager announces: task t1 needs skill 'tax'
  tax-agent      bids estimated cost 12.0
  returns-agent  declines (no matching skill)
  tax-agent-2    bids estimated cost 10.2
manager awards to: tax-agent-2 | rejects: ['tax-agent']
winner fails -> manager re-awards to next bidder: tax-agent
```

Read it line by line:

* `tax-agent` has a base cost of 10 and a load of 0.2, so its bid is 10 × 1.2 = **12.0**.
* `returns-agent` lacks the skill and **declines**.
* `tax-agent-2` has a cheaper base cost (6) but is busier (load 0.7), so its bid is 6 × 1.7 = **10.2**.
* The manager awards the task to the **lowest bid**, `tax-agent-2`.
* If that winner then fails, the manager **falls back** to the next bidder, `tax-agent`.

The numbers and the bid formula are invented for illustration. A real system would choose its own criteria.

### When to use it, and when not to

* **Use it** when several agents can do the same job and conditions change, such as load or availability.
* **Do not use it** when each skill has exactly one owner. Direct routing is simpler and faster.
* **Costs:** an extra round trip before any work starts, and more messages.
* **Risks:** in a system with agents owned by different parties, an agent might **inflate its confidence** to win work. Bids need to be checked against real results over time.

---

## Chapter 5.9 — Identity and trust between agents

Every connection between agents is a **trust boundary**: a place where one party must decide how far to trust another. Several principles from earlier parts apply here, with a few additions.

1. **Carry the user's identity through every hop, in narrowed form.** The same chain of token exchange from Chapter 2.7 applies. Each agent receives a token made **for that agent** (its own audience), with **narrow scope**, carrying the same subject, so that any service downstream can attribute the action to the real user. Never pass the user's original broad token along.
2. **Record who delegated to whom.** Audit logs should show not only *the user* but the **chain of agents** that acted on the user's behalf.
3. **Treat another agent's output as untrusted input.** An agent may be mistaken, or may have been tricked by injected text (Chapter 2.8). If its output is passed as plain text into the next agent's prompt, it can carry that injection along. Validate and constrain what crosses a boundary, prefer **structured outputs** with a defined schema, and do not let one agent's text become another's instructions.
4. **Verify who you are talking to.** Discovery can be spoofed: a fake Agent Card could attract requests. Maintain an **allow-list** of approved agents, fetch cards over secure channels, and verify card signatures where cards are signed (version 1.0 supports signing an Agent Card with a JSON Web Signature, so a client can check that the card was not altered and comes from its owner).
5. **Send only what the other agent needs.** Passing the full conversation to every sub-agent leaks data and wastes tokens. Share the minimum.
6. **Keep tenants separate.** In a system serving many customers, an agent must never mix one customer's data into another's task. Include the tenant in the identity and enforce it at every agent.
7. **Limit what a sub-agent may do.** Its token's scope, not its good intentions, should define its power.

---

## Chapter 5.10 — How multi-agent systems fail

Multi-agent systems have failure patterns that single agents do not. Knowing them in advance is the best defence.

### 1. Error amplification (the telephone game)

Each agent paraphrases or interprets what the previous one said. A small misunderstanding in the first step can grow with each hop. *Defences:* keep the chain short, pass **structured data with provenance** instead of free-form summaries, and have the final agent verify key facts against the source.

### 2. Cascading slowness

A slow agent at the end of the chain makes everything before it wait, and threads and connections pile up. *Defences:* a **timeout at every hop**, and a **deadline** passed down so that each agent knows how much time is left. Add **circuit breakers** (Chapter 3.4) so that a repeatedly failing agent is skipped for a while.

### 3. Delegation loops

Agent A delegates to B, which delegates to C, which delegates back to A. The task circulates, each lap costing money and time. A simulation shows the guard working, with a shared trace identifier on every hop:

```
  [trace-77] hop 1: agent A received the task (path so far: -)
  [trace-77] hop 2: agent B received the task (path so far: A)
  [trace-77] hop 3: agent C received the task (path so far: A > B)
  [trace-77] hop 4: agent A received the task (path so far: A > B > C)
  [trace-77] GUARD: cycle detected (A > B > C > A) -> stop and report
```

Read it carefully. The task carries its **path so far** with it. At hop 4, agent A sees that **it already appears in the path**, which means the task has gone in a circle, and the guard stops it and reports. Two simple protections work together: a **visited list** (to catch cycles) and a **maximum number of hops** (to catch long, non-repeating chains).

### 4. Context loss at hand-offs

The receiving agent lacks a detail the first agent knew. *Defence:* define clearly what a hand-off carries (Chapter 5.7), and include the original user request, not only a summary of it.

### 5. Conflicting answers

Two agents give different answers to overlapping questions. *Defence:* decide in advance which agent is the **authority** for which facts, and have the orchestrator reconcile or surface the conflict.

### 6. Partial failure

Three agents were asked, and one failed. *Defence:* design the response for this case. Often the best answer is to return what succeeded and **say clearly what could not be completed**, rather than failing entirely or hiding the gap.

### 7. Cost explosion from fan-out

One request spawns many sub-requests, and each spawns more. *Defence:* pass a **budget** (tokens, money, calls) down with the task and decrease it at each hop.

### 8. Duplicate side effects

A delegated action is retried after a timeout and happens twice. *Defence:* **idempotency keys** that travel with the task across agents (Chapter 2.9).

---

## Chapter 5.11 — Seeing and testing a multi-agent system

### Tracing across agents

When a request passes through several agents, a single log in a single place no longer tells the story. The standard technique is **distributed tracing**:

* Assign a **trace identifier** (also called a correlation identifier) when the request first arrives.
* **Pass it to every agent and tool** the request touches, and include it in every log line.
* Later, searching for that identifier reconstructs the **entire journey**: which agent was chosen and why, how long each hop took, which tools were called, how many tokens were used, and where it failed.

The loop demo above prints `trace-77` on every line for exactly this reason.

Record at least: the routing decision and the reason, the agent chosen, latency per hop, tokens and cost per hop, tool calls and results, and the final outcome.

### Evaluating the pieces and the whole

A multi-agent system must be tested at two levels, because a good end-to-end score can hide a weak part, and a poor one gives no hint of where the problem lies.


| Level                     | What is measured                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| **Routing**               | Was the correct agent chosen? Routing accuracy                                                 |
| **Each agent on its own** | Does it complete its tasks correctly given a well-formed request?                              |
| **Hand-off**              | Did the chosen agent receive enough context and finish the task? Hand-off success rate         |
| **Decline behaviour**     | Does the system refuse or ask for clarification when no agent can answer, instead of guessing? |
| **End to end**            | Did the user get a correct, grounded answer, at acceptable cost and delay?                     |


Add regression tests whenever an Agent Card, a routing rule or a specialist's instructions change, because a change in one place can alter routing everywhere. Part 6 returns to evaluation in depth.

---

## Chapter 5.12 — A symptom guide


| What you observe                                                      | Likely cause                                                                                       | Fix                                                                                       |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Requests go to the wrong specialist                                   | Overlapping or vague agent descriptions                                                            | Rewrite descriptions to state what it does and does not do. Add routing tests             |
| The same task bounces between agents                                  | Delegation cycle                                                                                   | Visited list, hop limit, trace id                                                         |
| An early misunderstanding spreads                                     | Free-text paraphrasing between agents                                                              | Structured outputs, provenance, final verification                                        |
| Whole request times out because of one agent                          | No per-hop timeout                                                                                 | Timeouts, deadlines, circuit breakers                                                     |
| An action happened twice                                              | Retry without an idempotency key across agents                                                     | Pass idempotency keys with the task                                                       |
| Human agent asks the user to repeat everything                        | Hand-off lacked context                                                                            | Transfer transcript, summary, identity and attempted steps                                |
| Duplicate lines in a live-agent transcript                            | Messages without unique identifiers                                                                | Unique message ids, idempotent storing                                                    |
| Cannot tell which agent produced a bad answer                         | No distributed tracing                                                                             | Trace id on every hop and every log line                                                  |
| A routing change broke other requests                                 | Agent Card edited without tests                                                                    | Routing regression suite                                                                  |
| A call fails with a version error, or the reply has unexpected shapes | Client omitted `A2A-Version`, so the server assumed 0.3, or the two sides speak different versions | Always send the header. Offer both versions in `supportedInterfaces` during migration     |
| A call hangs or times out on a long task                              | `SendMessage` is blocking by default and the task is long                                          | Set `returnImmediately` and follow the task by stream, polling or push                    |
| A caller sent a long request and never got a task id                  | Blocking call cut by a timeout before any reply                                                    | Use `returnImmediately`, or streaming. After a restart, rediscover tasks with `ListTasks` |
| The same webhook event is processed twice                             | Delivery is at least once                                                                          | Make the receiver idempotent and confirm with `GetTask`                                   |
| `ListTasks` seems to skip or repeat a task                            | The task was updated while paging, so it moved in the newest-first order                           | Confirm important tasks with `GetTask`. Do not treat one pass as an exact snapshot        |
| A follow-up message is rejected                                       | The task is already in a terminal state                                                            | Start a new task in the same context                                                      |
| Tasks pile up and never finish                                        | Interrupted tasks wait forever for a reply                                                         | Add an expiry that moves them to a terminal state                                         |


---

## Chapter 5.13 — Spec versions and migration: from 0.3 to 1.0

### Why this chapter exists

A2A has changed faster than most readers expect. Version 0.3 appeared on 30 July 2025, version 1.0 on 12 March 2026, and a patch release on 28 May 2026. Tutorials, SDK examples and internal design documents written before 1.0 are still widespread. They are not wrong about the **concepts** (agents, cards, tasks, messages, artifacts), but they are wrong about almost every **name on the wire**. Code written from an older tutorial against a 1.0 agent fails in confusing ways.

### What changed, side by side


| Topic                | Version 0.3                                                                                                    | Version 1.0                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Send a message       | `message/send`                                                                                                 | `SendMessage`                                                                                                  |
| Stream a message     | `message/stream`                                                                                               | `SendStreamingMessage`                                                                                         |
| Get, cancel a task   | `tasks/get`, `tasks/cancel`                                                                                    | `GetTask`, `CancelTask`                                                                                        |
| Re-attach to a task  | `tasks/resubscribe`                                                                                            | `SubscribeToTask`                                                                                              |
| List tasks           | not available                                                                                                  | `ListTasks`, with cursor paging                                                                                |
| Extended card        | `agent/getAuthenticatedExtendedCard`                                                                           | `GetExtendedAgentCard`                                                                                         |
| Task state values    | `working`, `input-required`, `completed`                                                                       | `TASK_STATE_WORKING`, `TASK_STATE_INPUT_REQUIRED`, `TASK_STATE_COMPLETED`                                      |
| Role values          | `user`, `agent`                                                                                                | `ROLE_USER`, `ROLE_AGENT`                                                                                      |
| Parts                | Text, file and data part types, each with a `kind` field                                                       | One part type. The member name (`text`, `raw`, `url`, `data`) says what it is. `mediaType` replaces `mimeType` |
| Stream events        | `kind: "status-update"` plus a `final` flag                                                                    | Wrapped in `statusUpdate` or `artifactUpdate`. No `final` flag. Stream closure ends it                         |
| Agent Card endpoint  | Top-level `url`, `preferredTransport`, `protocolVersion`                                                       | `supportedInterfaces[]`, each with `url`, `protocolBinding`, `protocolVersion`                                 |
| Extended card flag   | `supportsAuthenticatedExtendedCard`                                                                            | `capabilities.extendedAgentCard`                                                                               |
| REST paths           | `POST /v1/message:send`                                                                                        | `POST /message:send`                                                                                           |
| Resource names       | Compound names such as `tasks/{id}`                                                                            | Plain identifiers in separate fields                                                                           |
| Errors (REST)        | RFC 9457 problem details                                                                                       | `google.rpc.Status` with typed `ErrorInfo`                                                                     |
| OAuth flows in cards | Implicit and password flows allowed                                                                            | Removed. Device-code flow added. Authorisation-code flow can require PKCE                                      |
| Version signal       | Inside the card                                                                                                | The `A2A-Version` request header, plus a per-interface version in the card                                     |
| Blocking behaviour   | `blocking` flag. The specification default was *answer at once*, but servers differed when the flag was absent | Blocking by default. `returnImmediately` opts out. **The meaning is inverted** (see the next section)          |
| Discovery path       | `/.well-known/agent-card.json` (renamed from `agent.json` in 0.3)                                              | Same path, and registered as a standard well-known URI                                                         |


Several of these are **breaking**: a client that does not know about them fails. Some are quieter. For example, the version header defaults to 0.3 when missing, so a forgetful 1.0 client may silently get old behaviour instead of an error.

### The quiet changes: two renames that break callers without an error message

The loud changes in the table (new method names, new state names) are easy to notice, because a call using an old name fails at once with "method not found". The dangerous changes are the **quiet** ones: the request is still accepted, no error appears, and the behaviour is different. This section explains two of them from the beginning: the waiting flag, and the shape of a message part.

#### Quiet change 1: the waiting flag changed its name and its meaning

**Step 1: what "waiting" means.** Computers talk over the web with a **request** and a **response**. The caller sends a request and then waits for the response. In A2A the request is "here is a message, please work on it". The question is *when the response is allowed to come back*:

* **Wait for the finish.** The server holds the connection open until the work is done (or until it needs something from the caller), and only then answers. This is called a **blocking** call. It is like standing at a counter until your order is ready.
* **Answer at once.** The server creates the task, immediately replies "received, here is your task number", and keeps working. The caller comes back later to ask how it went. This is a **non-blocking** call. It is like taking a numbered ticket and sitting down.

**Step 2: why this matters.** Between the caller and the agent there is often a **gateway** (also called a **load balancer**): a piece of infrastructure that passes traffic along and gives up on connections that stay open too long. That limit is a **timeout**, and a common value is one minute. If a blocking call needs ten minutes, the gateway closes the connection after one. The caller never receives the task number, yet the agent keeps working. Chapter 5.4 showed this with a simulation.

**Step 3: how the two versions name the choice.**


|                                                              | Version 0.3                                  | Version 1.0             |
| ------------------------------------------------------------ | -------------------------------------------- | ----------------------- |
| Field in the request's configuration                         | `blocking`                                   | `returnImmediately`     |
| `true` means                                                 | Wait for the finish                          | **Answer at once**      |
| `false` means                                                | Answer at once                               | **Wait for the finish** |
| What the specification says happens when the field is absent | Answer at once (the flag defaulted to false) | **Wait for the finish** |


Read the third row twice. The new field is not the old field renamed. It is the **opposite question**. "Blocking: false" and "return immediately: true" mean the same thing. Copying a value from the old field to the new one reverses the behaviour.

**Step 4: the default was not applied the same way everywhere.** In practice, version 0.3 servers did not agree on what an absent flag meant, even though the specification said "answer at once". One report says many SDKs behaved as blocking whenever the flag was missing. Another source reports that a Python library and a Java library kept such calls blocking, while a .NET library treated them as "return at once". So, **for a 0.3 server, the same request without the flag could behave differently depending on which library the server was built with.** A caller that never sent the flag may have been depending on its server's library without knowing it.

**Step 5: what goes wrong in a migration.** A 1.0 server reads only `returnImmediately`. A field it does not recognise, such as the old `blocking`, is **ignored** on purpose. (This is a deliberate rule called *forward compatibility*: a receiver should ignore fields it does not know, so that newer senders do not break older receivers. It is useful in general and harmful here.) So a caller that keeps sending `"blocking": false` to a 1.0 server is no longer asking to be answered at once. The server sees no `returnImmediately`, applies its default, and **waits**.

A simulation makes this concrete. The toy 1.0 server needs 5 "ticks" of work, and a gateway cuts connections after 3 ticks. Real output:

```
== A. Same old request sent to a 1.0 server ==
old client, unchanged  {'blocking': False}   config={"blocking": false}                -> waited until the task finished (TASK_STATE_COMPLETED); CONNECTION CUT by gateway at tick 3, caller has no task id
renamed, value copied  returnImmediately=False config={"returnImmediately": false}       -> waited until the task finished (TASK_STATE_COMPLETED); CONNECTION CUT by gateway at tick 3, caller has no task id
translated (inverted)  returnImmediately=True config={"returnImmediately": true}        -> returned at tick 0 (TASK_STATE_SUBMITTED); ok
no configuration at all                      config=null                               -> waited until the task finished (TASK_STATE_COMPLETED); CONNECTION CUT by gateway at tick 3, caller has no task id
```

Notice that **three of the four requests fail**, and none of them produced an error message. Only the correctly **inverted** translation works. The failure shows up as slow responses and cut connections, far from the line of code that caused it.

**Step 6: the fix is a translation step that states intent.** A small piece of code at the edge of the system converts old requests into new ones. It must do two things: invert the meaning when the old flag is present, and, when the flag is absent, **make an explicit decision** instead of trusting a default.

```
== B. What a 0.3 request WITHOUT a blocking flag did, by server library (as reported) ==
  library style 1 (JSON-RPC, Python-like)    -> blocks until done
  library style 2 (Java-like)                -> blocks until done
  library style 3 (.NET-like)                -> returns at once (returnImmediately true)

== C. The translator, case by case ==
  0.3 config={"blocking": false}    caller wants fast reply=True  -> 1.0 config={"returnImmediately": true}
  0.3 config={"blocking": true}     caller wants fast reply=False -> 1.0 config={"returnImmediately": false}
  0.3 config=null                   caller wants fast reply=True  -> 1.0 config={"returnImmediately": true}
  0.3 config=null                   caller wants fast reply=False -> 1.0 config={"returnImmediately": false}
```

*(Block B restates what the sources report, as a table. It is not a measurement of those libraries.)*

**Step 7: architect-level guidance.**

* **Never rely on a default for waiting behaviour.** Defaults differed between libraries in 0.3 and changed between versions. Every call that sends a message should state `returnImmediately` explicitly, as `true` or `false`, so that the intent is written in the request and not hidden in a library.
* **Put the translation in one place.** A single **compatibility layer** (sometimes called an **anti-corruption layer**) between old-style callers and the new endpoint keeps the inversion rule in one tested function. Scattered copies of the rule drift apart.
* **Decide the intent per call, not per system.** A quick lookup should block. A report that takes minutes should return at once and be followed by streaming, polling or a webhook (Chapter 5.4). Both can exist in the same product.
* **Line up the three timeouts.** There is the caller's own timeout, the gateway's timeout and the agent's run time. A blocking call is safe only when the run time is comfortably shorter than both timeouts. Otherwise use the non-blocking form.
* **Test the behaviour, not the field.** A contract test should send a request to a deliberately slow fake agent and **measure how long the reply takes**. It should fail if a request meant to return at once comes back only after the work is done. A test that only checks which field was sent would have passed in the simulation above.
* **Record the chosen mode in logs and traces.** After a migration, "which calls are blocking?" should be a query, not an investigation.

#### Quiet change 2: message parts no longer say what they are

**Step 1: what a part is.** A message is a list of **parts**. Each part is one piece of content: some text, a file, or a block of structured data. The receiver must be able to tell which kind each part is.

**Step 2: two ways to say "what kind".** Version 0.3 used a **discriminator field**: a label named `kind` that states the type. Version 1.0 removed the label. Instead, the **name of the content field itself** tells the type: a part with a `text` member is text, a part with a `raw` or `url` member is a file, and a part with a `data` member is structured data. A part holds **exactly one** of these four content members.

```text
// Version 0.3
{ "kind": "text", "text": "hi" }
{ "kind": "file", "file": { "name": "a.csv", "mimeType": "text/csv", "bytes": "QQ==" } }
{ "kind": "data", "data": { "k": 1 } }

// Version 1.0
{ "text": "hi" }
{ "raw": "QQ==", "filename": "a.csv", "mediaType": "text/csv" }
{ "data": { "k": 1 }, "mediaType": "application/json" }
```

Other details of the change: the nested `file` object is gone, `name` became `filename`, `mimeType` became `mediaType`, and `mediaType` and `filename` can now accompany any kind of part. A file's content is either `raw` (the bytes, written as text using base64 encoding) or `url` (a link to the content).

**Step 3: why this breaks quietly.** Code written for 0.3 often decides what to do by reading `kind`. In a 1.0 message there is no `kind`, so such code does not crash. It simply finds nothing and takes its "unknown" path. A simulation:

```
0.3 parts read by a 0.3-style reader : ['text', 'file', 'data']
1.0 parts read by a 0.3-style reader : ["UNKNOWN (no 'kind' field)", "UNKNOWN (no 'kind' field)", "UNKNOWN (no 'kind' field)"]
1.0 parts read by a 1.0-style reader : ['text', 'raw', 'data']
0.3 parts read by a 1.0-style reader : ['text', 'REJECTED: 0 content members []', 'data']
two members in one part              : REJECTED: 2 content members ['text', 'data']
tolerant reader, mixed input         : ['text (legacy)', 'raw/url (legacy)', 'data (legacy)', 'text (1.0)', 'raw (1.0)', 'data (1.0)']
```

Read it line by line:

1. An old reader on old data works. That is the starting point.
2. An old reader on **new** data sees three parts and understands none of them. Text is silently dropped, files are ignored, and structured data never reaches the screen or the next step.
3. A new reader on new data works.
4. A new reader on **old** data fails on the file part, because the old file part has no `raw`, `url` or `data` member. (The text and data parts happened to work because their member names did not change.)
5. A part carrying **two** content members is invalid. A strict receiver rejects it, because it cannot know which one the sender meant.
6. During a migration, a **tolerant reader** that understands both shapes keeps everything working. It checks for the old label first and falls back to the new rule.

**Step 4: architect-level guidance.**

* **Parse by testing which member exists**, and validate that exactly one is present. Treat zero or two as a malformed message, not as a case to guess.
* **Stop writing `kind` on outgoing 1.0 messages.** A reference implementation is reported to ignore a stray `kind`, but a different receiver may not.
* **Convert at the edge.** Translate old-shaped parts to the new shape (or the reverse) in the same compatibility layer as the waiting flag, so the rest of the system sees one shape.
* **Check custom conventions.** Some systems mark special content, such as a structured user-interface payload, with a custom media type placed in the part's `metadata`. After the change, a media type has an official home on the part (`mediaType`). Decide where the convention will live and make sender and receiver agree. Do not assume that a convention that worked in 0.3 will move by itself.
* **Beware of data that 0.3 could not hold.** In 1.0, `data` can be any JSON value, including an array or a number. Version 0.3 required an object. Converting 1.0 to 0.3 is therefore lossy for such values, so a bridge must agree on how to wrap them.
* **Mind the size of files.** Base64 makes bytes about one third larger in JSON. Prefer `url` for large files, and treat the link as a credential if it carries a token.

### Serving both versions at once

An agent can support both while its clients migrate:

1. List **two interfaces** in the Agent Card, one with `protocolVersion` "1.0" and one with "0.3". They may share a URL or have different ones.
2. Decide per request from the **`A2A-Version` header and the method name** (Chapter 5.3), and answer in the shapes that version uses.
3. Reject unsupported versions with `VersionNotSupportedError` before the method runs.
4. Check dual-format cards carefully. One tool, in its compatibility mode, produced a card whose old-style top-level `url` was empty, so an old client reading it found no address to call.

### A practical migration approach

1. **Inventory** every agent, client and gateway, and record which version each speaks.
2. **Upgrade the SDK** to a version that supports 1.0, and read its notes on compatibility modes.
3. **Make servers dual-version first,** then move clients, then retire 0.3. Moving clients first fails.
4. **Always send `A2A-Version`** from clients, and log the value on the server so stragglers become visible.
5. **Update parsers** for the new state names, the missing `kind` field and the wrapped stream events.
    * **Translate the waiting flag with its meaning inverted** (`blocking: false` becomes `returnImmediately: true`) and send it explicitly on every call. Do not rely on any default.
    * **Read parts by the member that is present,** and accept both the old and the new shape until the migration ends.
6. **Check intermediaries.** Gateways and proxies must pass the version header and the new content type (`application/a2a+json` is preferred for the REST binding) through unchanged.
7. **Add tests:** one request with the 1.0 header, one without it, and one with an unsupported version, plus one that sends a request meant to return at once to a deliberately slow agent and **measures the time of the reply**.
8. **Update human-facing documents,** including diagrams and onboarding notes, because they will otherwise keep teaching the old names.

*Caution on sources.* Version 1.0 was finalised only a few months before this edition. SDK behaviour, compatibility flags and the leniency of servers vary. Confirm the exact behaviour of the SDK and gateways in use.

> **Pause and check yourself.**
>
> 1. Why do old tutorials still teach `message/send`? *(They were written for version 0.3, which used that name. Version 1.0 renamed it `SendMessage`.)*
> 2. What does a missing `A2A-Version` header mean? *(Version 0.3.)*
> 3. How can one agent serve both versions? *(Advertise one interface per version in the card and answer according to the requested version.)*
> 4. In what order should servers, clients and old versions be migrated? *(Make servers dual-version first, then move clients, then retire the old version.)*
> 5. Name two changes that break a client written for 0.3. *(For example, the renamed methods, the capitalised state values and the missing `kind` field.)*
> 6. What does `blocking: false` in 0.3 correspond to in 1.0? *(`returnImmediately: true`. The meaning is inverted, so the value must not be copied across.)*
> 7. A caller keeps sending `blocking: false` to a 1.0 server. What happens, and why is there no error? *(The server ignores the unknown field, applies its default and waits for the finish. Ignoring unknown fields is a deliberate forward-compatibility rule.)*
> 8. Why should every call state `returnImmediately` explicitly? *(Defaults differed between libraries in 0.3 and changed in 1.0, so a default hides the intent and can change behaviour after an upgrade.)*
> 9. Why does a 0.3-style part reader drop content from a 1.0 message without failing? *(It looks for a `kind` field that no longer exists, finds nothing and takes its "unknown" path.)*
> 10. What does a tolerant reader do during migration? *(It understands both shapes: the old `kind` label and the new rule of exactly one content member.)*

---

## Chapter 5.14 — Putting Part 5 together

> **MCP connects an agent to tools, and A2A connects an agent to other agents.** An agent is opaque and goal-driven, so it publishes an **Agent Card** describing its skills in natural language, and work is exchanged as **tasks** with a lifecycle (submitted, working, the interrupted states `input-required` and `auth-required`, completed and the terminal failure states, written with a `TASK_STATE_` prefix in version 1.0). Agents can be arranged as an **orchestrator with specialists**, a mesh, a hierarchy, a pipeline or a blackboard. Orchestration keeps identity, policy and audit in one place, but routing quality then decides success. Work can be allocated by **rules, registries or bidding**. Hand-offs to humans must carry context and stay in sync. Every agent boundary is a **trust boundary**, so tokens are narrowed, outputs are treated as untrusted, and identities are recorded. Failures such as **loops, error amplification, cascades and duplicate actions** are prevented by hop limits, structured outputs, timeouts, budgets and idempotency keys, and the whole system is made understandable with **trace ids** and layered evaluation.

> **Final self-check.**
>
> 1. State one situation where a single agent with tools is better than several agents, and one where several agents are justified.
> 2. Explain how MCP and A2A differ, and how they can be used together.
> 3. What does the `TASK_STATE_INPUT_REQUIRED` state let an agent do?
> 4. Compare the orchestrator and peer-to-peer topologies on security and debugging.
> 5. In the contract-net example, why did `tax-agent-2` win despite being busier?
> 6. In the loop demo, which two protections stop the circulating task, and what does each catch?
> 7. Why should one agent's output be treated as untrusted input by the next?
> 8. What should travel with a hand-off to a human agent?
> 9. Why is a trace identifier essential in a multi-agent system?
> 10. What does a missing `A2A-Version` header mean, and how can one agent serve both 0.3 and 1.0 clients?
