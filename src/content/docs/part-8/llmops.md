---
title: Part 8 — LLMOps, Cost, Caching and Performance Architecture
description: Production LLM operations — versioning, observability, cost, caching, latency, reliability, routing, releases, and runbooks.
sidebar:
  order: 1
---

LLMOps is the set of practices for running language-model systems in production over time. Part 6 asked whether a change is good. Part 8 asks what happens after the change is live: what it costs, how fast it answers, what breaks, and how the team notices and recovers.

*In plain words:* building a dish once in a kitchen is cooking. Running a restaurant for years, with the same taste every night, stock that arrives on time, a bill that stays within budget, and a plan for the day the oven breaks, is operations. LLMOps is the operations side of an AI system.

---

## Chapter 8.1: What LLMOps Covers

*In plain words:* MLOps was the discipline for running trained models. LLMOps adds the parts that are specific to language models: prompts that act like code, paid tokens on every call, models supplied by outside vendors that change without notice, and answers that are text rather than a single number.

### The main areas


| Area                   | Question it answers                                              | Covered in |
| ---------------------- | ---------------------------------------------------------------- | ---------- |
| Versioning             | Which exact model, prompt, tools and index produced this answer? | 8.2        |
| Observability          | What happened on this request, and how long did each step take?  | 8.3        |
| Cost                   | What does each successful task cost, and who pays?               | 8.4        |
| Caching                | Can a previous answer be reused safely?                          | 8.5        |
| Latency and throughput | How fast, and how many users at once?                            | 8.6        |
| Reliability            | What happens when a provider is slow, down or rate-limited?      | 8.7        |
| Routing                | Which model should handle this request?                          | 8.8        |
| Release                | How do prompt and model changes reach users safely?              | 8.9        |
| Feedback               | How do real failures become tests?                               | 8.10       |
| Operations             | Who responds, and with what runbook?                             | 8.11       |


### Why LLMOps is not just MLOps

* **Prompts are behaviour.** A one-word change to a prompt can change every answer. Prompts need versions, reviews and tests, just like code.
* **Vendors change models.** A provider may update a model behind the same name. Without pinning and monitoring, a regression can appear on a day when nobody deployed anything.
* **Cost is per request.** Every call is billed by tokens (Part 0). A small inefficiency multiplied by millions of calls is a large bill.
* **Outputs are open-ended.** A "wrong" answer is not always an error code. Quality must be measured with the methods in Part 6.

> **Pause and check.** What is the difference between a prompt change and a code change, from an operations point of view? *(Both alter behaviour and need versions and tests. A prompt change can also alter behaviour without any deployment step, if the prompt is loaded from a database.)*

---

## Chapter 8.2: Versioning Everything

*In plain words:* if a customer complains about yesterday's answer, you must be able to say exactly which model, prompt, tool definitions and document index produced it. Without that, you cannot reproduce the problem, and you cannot tell whether a fix worked.

### What must be versioned

1. **The model:** the exact model identifier, not an alias such as "latest".
2. **The prompt:** the full text of the system prompt and templates, with a version number.
3. **Tool definitions:** names, argument schemas and descriptions (Part 2). A changed description can change which tool the model picks.
4. **The retrieval index:** which snapshot of documents and which chunking settings (Part 1).
5. **Generation settings:** temperature, maximum output tokens, stop sequences.
6. **Guardrail rules:** the version of each rule (Part 7, Chapter 7.12).

Store these together as one **configuration record**, and log its ID with every request. The record is the answer to "what produced this?"

### A worked example of a silent change

A support assistant worked correctly on Monday. On Tuesday, nobody deployed code, but the provider updated the model behind an alias the team used. The team's logs show only the alias name, so the team cannot tell whether the model changed.

With a configuration record that pins the exact model version, the on-call engineer can compare Monday's and Tuesday's records. If both say the same pinned version and the answers still changed, the cause is elsewhere (the index, a tool, or user input). If the records differ, the cause is found in minutes instead of days.

### Architect-level guidance

* **Pin exact versions** and upgrade on purpose, after running the regression suite (Part 6, Chapter 6.10).
* **Keep old versions available** long enough to roll back.
* **Do not let configuration change without a record.** A prompt loaded from a database must write a new version each time it changes.
* **Log the configuration ID**, not the full prompt text in every log line, to control log size and data exposure.

> **Pause and check.** Why is the alias "latest" a risk for production? *(The model behind it can change without any change on your side, so a result cannot be reproduced.)*

---

## Chapter 8.3: Observability: Seeing What Happened

*In plain words:* observability is the ability to answer "what happened, and why?" from the records alone, without repeating the request. Think of a flight recorder in an aircraft. It is not there to fly the plane. It is there so that investigators can reconstruct the flight.

### The three kinds of signal

* **Traces** follow one request through its steps: retrieval, prompt building, model call, tool calls, guardrails. Each step has a start time, an end time and its own status. A trace shows where the time went.
* **Metrics** are numbers aggregated over time: requests per minute, error rate, time to first token, cost per day.
* **Logs** are detailed event records. They explain a single failure.

### What to record for one LLM call


| Field                          | Why it matters                                               |
| ------------------------------ | ------------------------------------------------------------ |
| Configuration ID (8.2)         | Reproduces the setup                                         |
| Model name and version         | Attributes changes to the vendor or to your team             |
| Input tokens and output tokens | Drives cost and context-limit problems                       |
| Time to first token (TTFT)     | The delay the user feels before text appears                 |
| Total latency                  | The full time for the call                                   |
| Stop reason                    | Shows truncated answers (for example, a token limit was hit) |
| Guardrail decisions (Part 7)   | Shows what was blocked and why                               |
| Tool calls and their outcomes  | Shows what the agent did                                     |
| Cost estimate                  | Feeds budgets (8.4)                                          |


### What not to record

Full prompts and responses may contain personal data. Record them only when needed, with access controls, short retention and redaction (Part 7, Chapter 7.7). Many teams store full text for a small sample and metadata for everything else.

### A worked example of reading a trace

A user reports a slow answer. The trace shows:

* retrieval: 120 ms
* prompt building: 5 ms
* model call: 6,400 ms, of which time to first token is 5,900 ms
* guardrail: 15 ms

The model call is the cause. The high time to first token suggests a queue at the provider or a very long prompt, not slow generation. The next question is the input token count on that request. If it is 60,000 tokens when the usual figure is 6,000, the cause is a context-building bug, not the provider.

### Architect-level guidance

* **Define a request ID** at the edge and pass it through every component, so that logs from different services can be joined.
* **Set alerts on user-facing numbers**, such as p95 latency and error rate, not only on server health.
* **Watch cost per successful task**, not only cost per call (8.4).
* **Sample traces** if volume is high, but keep every trace that has an error.

> **Pause and check.** Why is time to first token tracked separately from total latency? *(In a streaming answer, the user sees text after the first token. Users judge speed partly by that first delay, and the cause can differ from the cause of a slow total.)*

---

## Chapter 8.4: Cost Engineering

*In plain words:* a language model is billed like a taxi meter. The meter counts tokens (Part 0) for what you send and what comes back, and output tokens usually cost more than input tokens. Cost engineering is about reducing the number of tokens that do useful work, and about choosing the cheapest model that is good enough.

### A worked example of per-request cost

Use invented prices for illustration: $3 per million input tokens and $15 per million output tokens.

* One request uses 2,000 input tokens and 500 output tokens.
* Input cost: 2,000 / 1,000,000 × $3 = $0.006.
* Output cost: 500 / 1,000,000 × $15 = $0.0075.
* Total per request: **$0.0135**.

At 10,000 requests a day, the daily cost is $135, or about $4,050 a month.

### Reducing the bill: a worked example

Suppose 1,600 of the 2,000 input tokens are the same system prompt and tool definitions on every request, and the provider offers a prompt-caching discount that charges 10% of the normal input price for cached tokens (invented terms, check your provider).

* Cached input: 1,600 / 1,000,000 × $3 × 10% = $0.00048.
* Uncached input: 400 / 1,000,000 × $3 = $0.0012.
* Output: $0.0075 (unchanged).
* New total per request: **$0.00918**, which is about **32% less** than $0.0135.

The saving came from making the repeated part of the prompt stable and placing it first, not from changing any answer.

### Cost levers, in order of usual impact

1. **Send less.** Trim retrieved context to what the answer needs. Each extra chunk is paid for on every call.
2. **Route to a smaller model** where it is good enough (8.8).
3. **Cache** repeated prefixes and, where safe, whole answers (8.5).
4. **Limit output length** and ask for concise formats.
5. **Stop loops.** An agent that calls tools in a cycle multiplies cost. Part 3 covers step limits.
6. **Batch** non-urgent work when the provider offers lower prices for batch jobs.

### Budgets and attribution

* **Attribute cost** to a tenant, feature and user group, using the configuration ID and request ID (8.3).
* **Set budgets and alerts** per tenant and per day. A budget breach should slow or stop the feature, not just send an email.
* **Measure cost per successful task.** A cheap call that fails and is retried three times is expensive. Divide total spend by tasks completed.

### Architect-level guidance

* Prices change. Keep them in configuration, not in code, and record which price table produced each cost estimate.
* A discount is only real if the prompt structure allows it. Stable content must come first, and frequently changing content (the user's question) last.
* Cost and quality trade against each other. Judge a cheaper option by the Part 6 metrics, not by price alone.

> **Pause and check.** Why is "cost per call" a weaker measure than "cost per successful task"? *(A call that fails and is retried costs more, and the per-call figure hides that. Cost per successful task shows what the feature really costs to deliver.)*

---

## Chapter 8.5: Caching

*In plain words:* a cache is a notepad next to the phone. If someone asks the same question twice, you read the note instead of working it out again. The risk is reading an old note after the facts have changed, or reading a note written for someone else.

### Three kinds of cache


| Kind                                       | What is reused                                                                 | Typical saving                                 | Main risk                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------ | ---------------------------------------------- | -------------------------------------------------------- |
| **Prompt-prefix cache** (provider feature) | The processed form of a stable prompt beginning                                | Lower input cost and lower time to first token | Almost none for correctness; depends on prompt structure |
| **Exact answer cache**                     | A stored answer for an identical request                                       | Full cost and latency of the call              | Stale answers after data changes                         |
| **Semantic cache**                         | A stored answer for a similar question, found by embedding similarity (Part 0) | Same as above, with more hits                  | Wrong answer for a question that only looks similar      |


### Designing the cache key

A cache entry must be keyed by everything that changes the answer. A key made only from the question text is wrong if the answer depends on the user's permissions, the document version or the prompt version. A safe key includes:

* the normalised question
* the tenant and user scope (Part 7, Chapter 7.11)
* the configuration ID (8.2)
* the source data version

### A worked example of a stale answer

A cache stores "the return window is 30 days" with the key `question + prompt v7`. The policy changes to 14 days, and the team updates the documents but not the cache. For the next week, users receive 30 days. The key included the prompt version, so a prompt change would have cleared the cache, but a document change did not. Adding the index version to the key would have prevented this.

### Semantic caching risks

A semantic cache returns an answer when a new question is close to an old one. "Cancel my order" and "cancel my subscription" may be close in embedding space and far apart in meaning. Use a high similarity threshold, test on pairs of questions that look alike but differ, and never use a semantic hit for actions that change records.

### Architect-level guidance

* **Cache by scope.** Never share a cache entry across users or tenants unless the answer is truly public.
* **Give entries a time limit** and clear them when their source changes.
* **Measure hit rate and wrong-hit rate.** A high hit rate with a rising complaint count means the cache is serving stale or wrong answers.
* **Do not cache answers that depend on live data** unless the data version is part of the key.

> **Pause and check.** Why must the cache key include the source data version, not only the prompt version? *(Documents can change while the prompt stays the same, so an entry can become wrong without any key change.)*

---

## Chapter 8.6: Latency and Throughput

*In plain words:* latency is how long one user waits. Throughput is how many requests the system completes per second. The two are linked, and a system that is fast for one user can still queue when many arrive at once.

### Time to first token and total time

For a streamed answer, the user sees text as it is generated. Time to first token (TTFT) is the wait before the first word. Total time is the wait until the answer ends. Streaming improves the feeling of speed without changing total time. Long answers therefore benefit most from streaming.

### Little's Law: a simple capacity check

Little's Law says that, in a stable system, the number of requests in progress equals the arrival rate multiplied by the average time each request takes:

**L = λ × W**

* L = requests in progress at one time
* λ = arrivals per second
* W = average seconds per request

**Worked example.** 20 requests arrive per second, and each takes 2 seconds. L = 20 × 2 = **40 requests in progress**. If the provider or your service allows only 25 concurrent calls, requests queue, and waiting time grows. The fix is more concurrency quota, shorter requests, or fewer requests.

### Levers for latency

1. **Shorter prompts.** Fewer input tokens means less processing before the first token.
2. **Smaller or faster models** for simple requests (8.8).
3. **Streaming** for user-facing text.
4. **Parallel steps.** Retrieval and independent tool calls can run at the same time, instead of one after another.
5. **Early exit.** Stop an agent when the goal is met, not after a fixed number of steps.
6. **Caching** (8.5), which removes the call entirely for repeated questions.

### Throughput and batching

Batching groups several requests into one call. It improves throughput and cost, but each request waits for the batch, so it suits background jobs more than chat. Choose the batch size from the latency target, not only from the cost saving.

### Architect-level guidance

* **Set latency targets at the 95th percentile**, not the average, because a few very slow calls frustrate users.
* **Plan capacity with Little's Law** and test under load before launch.
* **Protect the system from overload** with queue limits and clear rejection messages, rather than letting every request wait indefinitely.

> **Pause and check.** Using L = λ × W, what happens to concurrency if the average request time doubles while arrivals stay the same? *(Concurrency doubles, so a fixed concurrency quota is reached sooner and queues grow.)*

---

## Chapter 8.7: Reliability: Rate Limits, Retries, Timeouts and Fallbacks

*In plain words:* a provider is like a shop that can close early, run out of stock, or limit how many customers it serves per minute. A reliable system expects these events and has a plan for each.

### The four basic defences

1. **Timeouts.** Every call has a maximum wait. Without one, a stuck call holds resources forever.
2. **Retries with backoff and jitter.** Retry only errors that may succeed later (such as "rate limited" or "temporarily unavailable"). Wait longer each time (1 s, 2 s, 4 s, capped at, say, 30 s), and add random jitter so that many clients do not retry in the same instant.
3. **Circuit breakers.** After repeated failures, stop calling the provider for a short period, and return a fallback. This protects both your system and the provider.
4. **Fallbacks.** Use a second model or provider, a cached answer, or a clear "try again later" message.

### Never retry blindly

A retry of a write action can duplicate it. A payment or a record update must use an idempotency key (Part 3, Chapter 3.8), so that the second attempt is recognised as a repeat.

### Availability arithmetic and its trap

Suppose two independent providers each have 99.5% availability. If your system fails only when both fail, the chance of both failing is 0.5% × 0.5% = 0.0025%, which gives 99.9975% availability.

The trap is the word "independent". Providers often share a region, a cloud network or a common outage. If both fail together, the calculation is wrong. Test failover in practice, not only on paper.

### Architect-level guidance

* **Degrade on purpose.** Decide in advance what users see when the best model is unavailable: a smaller model, a cached answer, or a plain message.
* **Set rate limits per tenant** so that one customer cannot consume the shared quota.
* **Test failure modes** with fault injection in the sandbox or staging environment (Part 4).

> **Pause and check.** Why can two providers not be assumed to fail independently? *(They may share regions, networks or dependencies, so an outage can affect both at once.)*

---

## Chapter 8.8: Model Routing and Fallback

*In plain words:* a hospital does not send every patient to the most senior surgeon. A nurse triages first, and only complex cases go to the specialist. Model routing does the same with models: a small, cheap model handles simple requests, and a larger model handles hard ones.

### How routing works

1. A **router** looks at the request: length, topic, risk level, or a small classifier's score.
2. Simple requests go to a **small model**.
3. Requests that are uncertain, risky or complex go to a **large model**.
4. If the small model's answer fails a check (for example, a confidence score is low, or a guardrail rejects it), the request **escalates** to the large model.

### A worked example

Suppose 70% of requests are simple FAQ questions, and a small model costs one-tenth of the large model per request. If the large model costs $0.0135 per request (Chapter 8.4), then:

* Simple requests on the small model: 0.7 × $0.00135 = $0.000945.
* Hard requests on the large model: 0.3 × $0.0135 = $0.00405.
* Average per request: **$0.004995**, about **63% less** than sending everything to the large model ($0.0135).

Escalation costs extra. If 20% of the simple requests fail the check and escalate, the cost of those is 0.7 × 0.2 × ($0.00135 + $0.0135) = 0.7 × 0.2 × $0.01485 = $0.00208. The new average becomes $0.004995 + $0.00208 = **$0.007075**, still about **48% less** than $0.0135. The saving is smaller than the headline, which is why the escalation rate must be measured.

### Risks of routing

* **Quality drift.** A small model may be worse on rare questions that the router sends to it. Measure quality by segment, not only on average.
* **Router errors.** A bad router sends hard questions to the small model. Test the router against labelled examples (Part 6).
* **Inconsistent answers.** The same question may get different answers depending on the route. Record the route in the configuration ID (8.2).

### Architect-level guidance

* Route on **measured** difficulty, and review the route mix each month.
* Keep **safety-critical and action-taking requests** on the model with the strongest evaluation results, unless the small model has been proven on the same tests.
* Make the route visible in traces (8.3).

> **Pause and check.** In the worked example, why does the saving fall from 63% to 48% after escalation? *(Some simple requests are sent to the large model after the small model fails, so they pay for both calls.)*

---

## Chapter 8.9: Releasing Prompts and Models Safely

*In plain words:* releasing a prompt change is like changing a recipe in a busy restaurant. You do not change every dish on the menu at once. You test it on a few tables, watch the feedback, and keep the old recipe ready to bring back.

### The release path

1. **Change** the prompt, model, tool definition or index, with a new configuration ID (8.2).
2. **Run the offline evaluation suite** (Part 6). Block the change if a critical case fails.
3. **Shadow**: run the new configuration on live traffic without showing its answers, and compare results (Part 7, Chapter 7.12).
4. **Canary**: give the new configuration a small share of real users, such as 5%, and watch quality, latency, cost and guardrail rates.
5. **Roll out** in steps, with a stop rule at each step.
6. **Roll back** immediately if a rule is broken. Rollback should be a configuration switch, not a redeployment.

### A worked example of a canary decision

A new prompt goes to 5% of traffic. The stop rules are: the rate of thumbs-down feedback must not rise by more than 1 percentage point, and p95 latency must stay under 3 seconds.

* Baseline thumbs-down rate: 4.0%. Canary rate after one day: 4.8%. The rise is 0.8 points, which is within the rule.
* Canary p95 latency: 2.6 seconds. Within the rule.

The canary may continue. Note that a rise of 0.8 points on a small sample may be noise. A proper decision needs enough samples to tell a real change from random variation (Part 6, Chapter 6.6).

### Architect-level guidance

* **Decide the stop rules before the release**, not during an incident.
* **Keep the previous configuration live** until the new one has passed every stage.
* **Make rollback fast and tested.** A rollback that has never been practised is a hope, not a plan.
* **Treat model upgrades as releases** (Part 6, Chapter 6.10), even when the provider announces them as minor.

> **Pause and check.** Why is a shadow run useful before a canary? *(It shows how the new version would have behaved on real traffic, without any user seeing its answers, so risk is lower.)*

---

## Chapter 8.10: Feedback Loops: Turning Production into Tests

*In plain words:* every real failure is a free test case, if you capture it. The loop works like a shop that studies returned goods to improve the next batch.

### The loop

1. **Collect signals:** thumbs-up or thumbs-down, escalations to a human, guardrail blocks, and user corrections.
2. **Triage** the signals into failure types, using trace data (8.3).
3. **Reproduce** the failure with the stored configuration ID (8.2).
4. **Turn it into a regression case** (Part 6, Chapter 6.9), after removing personal data (Part 7, Chapter 7.7).
5. **Fix**, test against the full suite, and release through 8.9.

### Consent and privacy

Feedback text can contain personal data. Get consent in line with your policies, store the minimum needed, delete on request, and never place raw production text into a shared test set without redaction.

### A worked example

A week of data shows 40 thumbs-down responses on questions about one tax rule. Triage finds that 31 of them came from one configuration, which used an older document index. The team reproduces three cases, adds them to the regression suite, and fixes the index refresh job. The next canary shows the thumbs-down rate on that topic fall from 7.5% to 1.2%.

The numbers in this example are invented. The point is the sequence: the signal led to a trace, the trace led to a configuration difference, and the difference became a test.

### Architect-level guidance

* **Make feedback easy to give**, but remember that users who give feedback are a biased sample.
* **Review a random sample of unrated traffic** as well, to find failures that users do not report.
* **Assign an owner** to each failure category.

> **Pause and check.** Why is feedback from users who press thumbs-down a biased sample? *(Users who are satisfied often do not click, so the signal mostly shows dissatisfied cases.)*

---

## Chapter 8.11: Operations: Runbooks, Incidents and Capacity

*In plain words:* a runbook is a checklist for a bad day. It tells the on-call engineer what to look at, what to switch off, and whom to call, so that decisions are not made in a panic.

### Common incident types


| Incident                | First checks                                                 | Usual first action                          |
| ----------------------- | ------------------------------------------------------------ | ------------------------------------------- |
| Latency spike           | Trace breakdown (8.3), provider status, input token counts   | Route to fallback, shorten context          |
| Cost spike              | Cost per tenant, retry counts, loop detection                | Apply per-tenant limit, pause the feature   |
| Quality drop            | Configuration ID changes, index version, vendor model change | Roll back configuration (8.9)               |
| Guardrail flood         | Attack traffic or a bad rule                                 | Tighten the rule, or switch to a safer mode |
| Data exposure suspicion | Access logs, cache keys (8.5), memory scopes (Part 7, 7.11)  | Kill switch, then investigate               |


### The kill switch

A kill switch is a control that disables a feature, a tool or a model without a deployment. It must be tested, must be reachable by the on-call team, and must be documented. Decide in advance which features can be switched off by which role.

### Capacity planning

Use the Little's Law check (8.6) with a safety margin, and add the peak-to-average ratio of your traffic. Load-test before launches and before large campaigns. Plan for the provider's quota as well as your own.

### Architect-level guidance

* **Write one runbook per incident type**, with the owner, the checks, the rollback path and the escalation contacts.
* **Run game days**: scheduled drills that simulate an incident, so the runbook is tested before it is needed.
* **Review every incident** for the root cause and for a regression case (8.10).

> **Pause and check.** Why must a kill switch be tested in advance? *(In an incident, an untested switch may fail or be unclear, which turns a small problem into a larger one.)*

---

## Chapter 8.12: The LLMOps Checklist for Architects

*In plain words:* this list is the short version of Part 8. Use it to ask whether a system is ready to run for months, not only to launch once.

1. **Versions:** Are the model, prompt, tools, index and guardrail rules pinned and logged together? (8.2)
2. **Observability:** Can a single bad answer be traced end to end within minutes? (8.3)
3. **Cost:** Is cost tracked per successful task, per tenant, with budgets that act? (8.4)
4. **Caching:** Are cache keys scoped by user, tenant, configuration and data version? (8.5)
5. **Latency:** Are p95 targets set, and has capacity been checked with Little's Law? (8.6)
6. **Reliability:** Are timeouts, bounded retries, circuit breakers and tested fallbacks in place? (8.7)
7. **Routing:** Is the route measured, logged and reviewed for quality by segment? (8.8)
8. **Release:** Is there an offline gate, a shadow run, a canary with stop rules, and a rollback that has been tested? (8.9)
9. **Feedback:** Does each real failure become a regression case, with personal data removed? (8.10)
10. **Operations:** Are there runbooks, a tested kill switch, game days and an owner for each incident type? (8.11)

> **Final self-check.** Pick one feature in your system. Which of the ten questions can you answer today with evidence, and which can you answer only with a guess? The guesses are your next work items.
