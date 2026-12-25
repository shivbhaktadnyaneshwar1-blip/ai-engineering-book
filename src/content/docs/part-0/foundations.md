---
title: Part 0 — Foundations
description: LLM basics, tokens, context, embeddings, and vocabulary you need before RAG, MCP, agents, and evaluation.
sidebar:
  order: 1
---

# Part 0 — Foundations

*A note before we begin.* This part is slow on purpose. Every later chapter stands on these ideas, so we take one idea at a time, look at it from a few angles, and work through a small example by hand before we move on. If you ever feel a word was used without being explained, that is a mistake in the book, not in you.

---

## Chapter 0.1 — What is an LLM?

### Start with something you already use
When you type a message on your phone, the keyboard suggests the next word. You type "Good", and it offers "morning". You didn't teach it that. It learned that after "Good", the word "morning" shows up very often.

An **LLM** (Large Language Model) is the same idea, scaled up enormously. The name tells you what it is:

- **Language model:** a program whose one job is to predict what text comes next.
- **Large:** it was trained on a vast amount of text (books, websites, code, articles), and it has billions of internal adjustable numbers (called *parameters*) that store what it learned.

### What "predict the next piece of text" really looks like
Suppose you give the model: `The capital of France is`

The model does not "look up" France in a database. It calculates, for every possible next piece of text, how likely it is to come next. Something like:

| Possible next text | Likelihood the model assigns |
|---|---|
| ` Paris` | very high |
| ` a` | low |
| ` beautiful` | low |
| ` banana` | almost zero |

It picks one (usually a likely one), adds it to the text, and then repeats the whole process for the *next* piece. That is how a long, fluent answer is produced: **one small piece at a time, each piece chosen based on everything before it.**

### Three consequences you must remember
These three facts explain why almost everything else in this book exists.

1. **The model does not know your private information.** It learned only from text it was trained on. Your company's wiki, your customer's invoices, last night's ticket: it has never seen them. *(This is why we need RAG, Part 1.)*
2. **The model cannot do things in the world.** It can only produce text. It cannot send an email or update a record by itself. *(This is why we need tools and MCP, Part 2.)*
3. **The model can be confidently wrong.** Because it is choosing "likely-sounding" text, not checking facts, it may produce a smooth, believable sentence that is false. This is called a **hallucination**. *(This is why we need evaluation and guardrails, Parts 6 and 7.)*

> **Pause and check yourself.** If someone says "just ask the model about our internal refund policy", what is the problem? (Answer: it never saw that policy, so it will either say it doesn't know or, worse, invent something plausible.)

---

## Chapter 0.2 — What is a token?

### The surprising fact
You would think the model reads letters, or maybe whole words. It does neither. It reads **tokens**.

A **token** is a small chunk of text. Sometimes a token is a whole word. Sometimes it is part of a word. Sometimes it is just punctuation or a single character.

### Why not just use letters?
If the model read letter by letter, the sentence "The capital of France is Paris" would be 30 steps long. Everything would be slow and expensive, and the model would have to re-learn that `p`, `a`, `r`, `i`, `s` means Paris every single time.

### Why not just use whole words?
The language has too many words: names, typos, new slang, product codes, words in other languages. A dictionary of every possible word never ends. And what do you do when the model meets a word that is not in the dictionary?

### The compromise
Use **pieces**. Common words get their own single piece. Rare words are built by combining smaller pieces. This way:
- the vocabulary stays a manageable size (tens of thousands of pieces), and
- *any* text can still be written, because in the worst case you fall back to single characters.

### Think of Lego
Common shapes you use all the time come as one big brick. A rare shape, you build from several small bricks. Tokens work the same way.

| Text | How it might be split into tokens | Count |
|---|---|---|
| `apple` | `apple` | 1 |
| `unbelievable` | `un` · `believ` · `able` | 3 |
| `TX-8471.30.10` | `TX` · `-` · `847` · `1` · `.` · `30` · `.` · `10` | 8 |

*(The exact splits differ from one model to another. The pattern is what matters: common things stay whole, rare things shatter.)*

### Why you should care as an engineer
- **Cost:** most AI services bill you per token, both what you send and what comes back.
- **Memory limit:** the model's working space is measured in tokens (Chapter 0.4).
- **Search quality:** as you will see in Part 1, the way rare codes shatter into pieces is the reason search by "meaning" struggles with exact codes.

A rough conversion for English: 100 tokens is about 75 words.

---

## Chapter 0.3 — What is a tokenizer, and how does it decide the pieces?

### Its two jobs
The **tokenizer** is a small program that sits in front of the model. It has two jobs:

1. **Chop** your text into tokens.
2. **Convert** each token into a number, called a *token ID*, because the model only works with numbers, never with text.

Picture a supermarket cashier. The cashier doesn't care that the item is "milk". They scan it, and the system sees barcode `48213`. The tokenizer is the scanner plus the catalogue that says which piece has which barcode.

```
"I love tea"  →  chop  →  [ "I", " love", " tea" ]  →  look up IDs  →  [ 40, 3021, 8891 ]
```
*(The numbers here are made up to show the idea.)*

### The big question: who decides the pieces?
Nobody types them in by hand. The list of pieces, called the **vocabulary**, is *learned* from a huge pile of text before the model is trained. The most common method is called **BPE**, short for **Byte-Pair Encoding**.

The idea in one sentence: **start with single characters, and repeatedly glue together the two pieces that appear side by side most often.**

That sounds abstract, so let's do it by hand, slowly, on a tiny example. I ran this on a computer so the counts are exact.

### A worked example: building a vocabulary from scratch

Imagine our entire "training text" is just four words, with how many times each appears:

| Word | Times it appears |
|---|---|
| `low` | 5 |
| `lower` | 2 |
| `newest` | 6 |
| `widest` | 3 |

We add a small end-marker `_` to each word so the tokenizer knows where a word stops. (Without it, it couldn't tell the end of "low" from the start of "lower".)

**Step 0 — Start with single characters.**

```
5 ×   l o w _
2 ×   l o w e r _
6 ×   n e w e s t _
3 ×   w i d e s t _
```
The starting vocabulary is just the letters: `l, o, w, e, r, n, s, t, i, d, _`.

**Step 1 — Find the most common neighbouring pair.**
We look at every pair of pieces sitting side by side and count them, remembering to multiply by how often the word appears. The pair `t` followed by `_` appears in `newest` (6 times) and `widest` (3 times), so **9 times in total**. That ties for the top spot (`s`+`t` and `e`+`s` are also 9, ties are broken by a fixed rule), and the computer picked `t_`.

We glue `t` and `_` into a single new piece `t_` and add it to the vocabulary:

```
5 ×   l o w _
2 ×   l o w e r _
6 ×   n e w e s t_
3 ×   w i d e s t_
```

**Step 2 — Repeat.** Now `s` followed by `t_` is the most common pair (9 times). Glue them into `st_`:

```
6 ×   n e w e st_
3 ×   w i d e st_
```

**Step 3 — Repeat.** `e` followed by `st_` (9 times) becomes `est_`:

```
6 ×   n e w est_
3 ×   w i d est_
```

Notice what just happened. The ending `-est` is shared by "newest" and "widest", and the process **discovered it on its own**, purely because it is common.

**Step 4 — Repeat.** `o` + `w` appears 7 times (5 in `low`, 2 in `lower`). It becomes `ow`.

**Step 5 — Repeat.** `l` + `ow` (7 times) becomes `low`:

```
5 ×   low _
2 ×   low e r _
```

After just five merges, our vocabulary contains whole useful pieces: `low` and `est_`. If we keep going, eventually `newest_` becomes a single piece too (the computer got there at merge 8), while the rarer `widest` stays as `w i d est_`, because `w`, `i`, `d` are too uncommon together to be worth gluing.

### What this small example teaches you

> **Common patterns end up as single tokens. Rare patterns remain broken into small pieces.**

That is the entire personality of a tokenizer. A real one does the same thing with billions of words and tens of thousands of merges. After training:
- `the`, `and`, `tax` are each a single token, because they are everywhere.
- A name like `Dnyaneshwar` splits into a few pieces.
- A code like `TX-8471.30.10` splits into many tiny pieces, because that exact sequence never showed up often enough to earn its own token.

### One more important point
The tokenizer is **fixed**. It is created once, then frozen, and the model is trained with it. You cannot swap the tokenizer of an existing model, and different models use different tokenizers. The same sentence can have different token counts on different models, which is why costs vary.

> **Pause and check yourself.**
> 1. In our example, why did `est_` become a piece but `widest` did not become one piece early on? *(Because `est_` is shared by two words, so its count was high. `widest` alone is rare.)*
> 2. If a product code appears once in the whole training text, will it be one token or many? *(Many. It never earned a merge.)*
> 3. Why does the model need token IDs instead of text? *(Models do arithmetic, and arithmetic needs numbers.)*



---

## Chapter 0.4 — The context window, prompts and tool calls

### The context window: the model's desk
Imagine the model sitting at a desk. It can only work with the papers that are **on the desk right now**. It has no filing cabinet behind it. Whatever is not on the desk does not exist for it.

The **context window** is the size of that desk, measured in tokens. A model with a 128,000-token window can hold about 96,000 English words at one time. Everything shares this one desk:

- the standing instructions,
- the conversation so far,
- any documents you paste in,
- results returned by tools,
- and the answer the model is currently writing.

Two things follow, and both matter for design.

**First, the desk fills up.** In a long conversation, the early messages eventually have to be dropped or summarised to make room. The model genuinely forgets them. This is not a bug. It is how the desk works.

**Second, a bigger pile is not always better.** Every paper on the desk costs money (you pay per token) and takes time to read. Piling on 50 loosely related documents can hide the one that matters. So architects treat the context window as a **budget** and decide deliberately how much goes to instructions, how much to retrieved documents, and how much to tool results.

### Prompt and system prompt
- A **prompt** is simply the text you send to the model.
- A **system prompt** is a set of standing instructions placed at the top by the developer, for example: *"You are a tax assistant. Answer only from the provided documents. Never reveal another customer's data."* The user never types this, but the model reads it every time.

### Tool calls: how a text-only model "does" things
We said the model can only produce text. So how can an AI assistant create a support ticket?

Through a simple arrangement:

1. You tell the model, in the prompt, which tools exist and what each needs. For example: *"There is a tool `create_ticket` that needs a `title` and a `priority`."*
2. When the model decides it needs it, it writes a **structured request** instead of an ordinary sentence:
   `{"tool": "create_ticket", "title": "Login fails", "priority": "high"}`
3. **Your program**, not the model, reads that request, checks it is allowed, and actually performs the action.
4. Your program gives the result back to the model as more text: `{"ticket_id": 5521}`.
5. The model reads the result and writes its reply: "I've created ticket 5521."

Think of a manager in a closed room with no phone. The manager writes a note: "Please call the warehouse." An assistant outside does the call and slips the answer under the door. The manager never touches the phone. This matters for security, because **the thing that actually acts is your code, and your code can refuse**.

---

## Chapter 0.5 — Embeddings: turning meaning into numbers

### The problem
We want a computer to find text that is *about the same thing*, even when the words differ. "I forgot my login" and "How do I reset my password?" share almost no words, yet a human sees they are the same question. How can a program see it too?

### The idea: give every piece of text an address on a map
Imagine a huge map where **similar meanings live close together**. Questions about passwords cluster in one neighbourhood. Questions about pizza cluster far away. If each sentence had GPS coordinates on this map, then finding "similar meaning" becomes simple: **find the nearest neighbours.**

An **embedding** is exactly that: the coordinates of a piece of text on the map of meaning. The **embedding model** is the program that works out the coordinates.

### A tiny map you can picture
Real maps for text have hundreds or thousands of directions, which no one can picture. So let's shrink it to just **two** directions and invent the numbers to see the idea:

- Direction 1: "how much is this about technology/accounts?"
- Direction 2: "how much is this about food?"

| Sentence | (Tech, Food) |
|---|---|
| "How do I reset my password?" | (9, 0) |
| "I forgot my login" | (8, 1) |
| "Best pizza in Pune" | (0, 9) |

Plot them. The first two sit near each other. The third is far away. Even though "reset my password" and "forgot my login" share no words, they are neighbours on the map. That is what an embedding gives you.

### The real thing
A real embedding is a list of numbers, called a **vector**, typically 384 to 3,072 numbers long. Each number is one **dimension** (one direction on the map). Nobody assigns names like "tech" or "food" to them. The model discovers useful directions by itself during training. The principle is identical to our two-number map, just with far more directions.

A **vector database** is a database built to store millions of these lists and to answer quickly: "which stored vectors are nearest to this one?"

---

## Chapter 0.6 — Cosine similarity: measuring "how near" two meanings are

### The question
Once we have two vectors, we need a single score that says **how similar** they are. The most common score is **cosine similarity**.

### The flashlight picture
Stand at the centre of a dark room and imagine each vector as a **flashlight beam** starting from you and pointing in some direction.

- Two beams pointing the same way: the angle between them is 0°. Score **1.0**. Same meaning.
- Two beams at a right angle: 90°. Score **0**. Unrelated.
- Two beams pointing in opposite directions: 180°. Score **−1**. Opposite.

So cosine similarity looks only at **which way** each vector points, and ignores how long it is. Why ignore length? Because length can change for unimportant reasons (such as how long the text was), while direction carries the meaning.

### Working it out with real numbers
First a tiny 2-number example, so the idea is clear.

Take A = (3, 4) and B = (6, 8). B is just A doubled, so it points the same way. They should score 1.0.

The recipe has three steps:
1. **Dot product:** multiply the numbers position by position, then add. 3×6 + 4×8 = 18 + 32 = **50**.
2. **Length of each:** square each number, add, take the square root. A: √(9+16) = **5**. B: √(36+64) = **10**.
3. **Divide:** 50 ÷ (5 × 10) = **1.0**. ✓ Same direction.

Now a 3-number example where they are *close but not identical*. Take A = (1, 2, 3) and B = (2, 1, 3).
1. Dot product: 1×2 + 2×1 + 3×3 = 2 + 2 + 9 = **13**.
2. Lengths: both are √(1+4+9) = √14 ≈ **3.742**.
3. Divide: 13 ÷ (3.742 × 3.742) = 13 ÷ 14 ≈ **0.929**.

A score of 0.929 means "pointing in nearly the same direction". In real use, a retrieval system takes your question's vector, compares it with thousands of stored vectors this way, and returns the ones with the highest scores.

### The most important thing to understand
> **Cosine similarity measures closeness of meaning. It does not measure whether the characters are the same.**

A score of 0.95 does **not** mean "95% of the letters match". It means "these two are about nearly the same thing".

For ordinary sentences, that is exactly what we want. But for something like a tax code, a product ID or an error number, we usually want *exact* match: `…30.10` and `…30.11` must never be confused. Because these strings have no real "meaning" to the model, and because the tokenizer breaks them into almost identical fragments (Chapter 0.3), their vectors land very close together, and cosine similarity says "nearly the same". **This single fact is the reason Part 1 introduces hybrid search.**

> **Pause and check yourself.**
> 1. Two vectors score 0.0. What does that say about their meanings? *(Unrelated.)*
> 2. Why does cosine ignore vector length? *(Length varies for irrelevant reasons; direction carries meaning.)*
> 3. Why can a score of 0.99 still be the wrong tax code? *(Because it measures similarity of meaning, not exact characters.)*

---

## Chapter 0.7 — A glossary of everyday engineering words used later

Take these one at a time. Each has a small story attached, so it sticks.

**API.** A defined way for one program to ask another to do something. Like a restaurant menu: you order from it, you never walk into the kitchen. The *endpoint* is one specific dish on the menu.

**JSON and schema.** JSON is a plain text way to write structured data, such as `{"name": "Asha", "age": 30}`. Think of a form that has been filled in. A *schema* is the blank form that says which boxes exist and what may go in each one. We use schemas so that a program can reject a malformed request automatically.

**Latency and throughput.** Latency is how long *one* request takes, like your wait at a counter. Throughput is how many requests are served per second, like customers handled per hour. A system can have low latency but poor throughput, and the other way round.

**SLA.** A promise about service quality, for example "99.9% uptime and answers within 2 seconds". It is what you commit to the customer.

**Stateless vs stateful.** A stateless service forgets you after every request, like a goldfish. A stateful one remembers, like a waiter who knows your usual order. Agents need memory, so *where* that memory lives becomes a design decision.

**Idempotent.** An action is idempotent if doing it twice has the same effect as doing it once. Pressing a lift button five times still takes you to the same floor, once. This matters because networks fail and requests get retried. If "charge the card" is not idempotent, a retry charges the customer twice.

**JWT, OAuth, scope, audience.** A *JWT* is a digitally signed ID card that says who you are and what you may do, like a wristband at a concert. *OAuth* is a standard that lets an app act on your behalf without ever receiving your password, like giving a valet a key that starts the car but does not open the boot. The permissions written on that key are its *scope*. The *audience* says which service the key is meant for, like a ticket valid for one specific cinema.

**Queue.** A line of jobs waiting for a worker to pick them up. It lets you accept work quickly and finish it later.

**Cache.** A saved answer kept close by so you don't recompute it, like notes on your desk instead of walking to the library each time.

**Sandbox.** A sealed testing room where untrusted code can run without being able to touch anything outside it.

**Observability.** Logs, metrics and traces that let you see what a system actually did, like a plane's black box recorder.

---

## Chapter 0.8 — Pulling it together

Here is the whole foundation in one connected story, so the pieces feel like one thing and not a pile of vocabulary.

> You type a question. A **tokenizer** chops it into **tokens** and turns them into numbers. The **LLM** predicts a reply one token at a time, but only from what fits on its **context-window** desk. It knows nothing private, so we first convert your question into an **embedding** and use **cosine similarity** to find the stored passages with the nearest meaning, then put those on the desk (that is RAG). If the model needs to act, it writes a structured **tool call**, and our code, not the model, performs it.

If this paragraph makes sense, you are ready for Part 1. If any phrase in it is fuzzy, go back to the chapter for that word before continuing.

*Co-authored with AI from Glean · gen:0747d153ccc247ce848248c239294780.1 · 2026-12-25T11:47:47Z*