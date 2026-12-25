---
title: Part 1 — RAG
description: Ingestion, chunking, hybrid search, re-ranking, freshness, and measuring whether RAG works.
sidebar:
  order: 1
---

# Part 1 — RAG: Giving the Model an Open Book

*This part assumes you have read Part 0. We will use these words: token, tokenizer, embedding, vector, cosine similarity, context window. If any feels fuzzy, revisit its chapter first.*

---

## Chapter 1.1 — The problem RAG solves

### Where we left off

In Part 0 we learned three uncomfortable facts about an LLM: it has never seen your private documents, it cannot act in the world, and it can state false things confidently. RAG addresses the first and third.

### Two ways to give a model knowledge

Suppose your company has a 300-page tax-compliance manual and you want an assistant that answers questions from it.

**Option A: teach the model (training or fine-tuning).** You run the manual through the model's training so it absorbs it. This is slow and expensive. Worse, when page 142 changes next month you must train again. And you cannot easily make the model "unlearn" a document you were not supposed to use. It also does not guarantee the model will remember details accurately; it may blur them.

**Option B: let the model look it up (RAG).** You leave the model alone. When a question arrives, you *search* the manual, pick the few relevant passages, and place them in the prompt along with the question: *"Using only the passages below, answer the question."*

Think of two students. One memorises the textbook before an exam and may misremember a formula. The other is allowed an **open book**: they don't memorise, but they know how to flip to the right page. RAG makes the model the second student.

### What the letters mean

**RAG = Retrieval-Augmented Generation.**

* **Retrieval:** find relevant passages.
* **Augmented:** the prompt is *added to* with those passages.
* **Generation:** the model writes the answer.

### Why this is better in practice

1. **Freshness:** update the document, and the next answer uses the new text. No retraining.
2. **Traceability:** you know exactly which passages the answer came from, so you can show citations.
3. **Access control:** you decide which documents a particular user may retrieve.
4. **Fewer hallucinations:** the model has the facts in front of it and is told to stick to them.

### The most important sentence in this part

> **In RAG, the answer can only be as good as the passages you retrieved.**

If the right passage never reaches the desk (the context window), the model cannot use it. It will either say it does not know, or, worse, fill the gap with something plausible. So nearly all RAG engineering is about **retrieval quality**, not about the model. The next chapters show how retrieval is built.

---

## Chapter 1.2 — The two phases of every RAG system

A RAG system has two separate lives.

**Phase 1: Ingestion (offline, before anyone asks anything).** You prepare the library: collect documents, cut them up, convert them to vectors and store them.

**Phase 2: Query (online, every time a user asks).** You take the question, search the library, build the prompt and call the model.

Keeping these apart in your mind is useful. When something goes wrong, you can ask: *was the right passage ever stored properly (ingestion)? And if it was, did we find it (query)?* Most debugging is just answering those two questions.

```
INGESTION (offline)                         QUERY (online)
Documents → Chunk → Embed → Store     User question → Embed → Search store
                                              ↓
                                   Top passages → Prompt → LLM → Answer
```

---

## Chapter 1.3 — Ingestion, step by step

### Step 1: Collect

Gather documents from wherever they live: wikis, PDFs, tickets, shared drives. Along with each document's text, keep its **metadata**: who owns it, when it was updated, what product it belongs to, and **who is allowed to read it**. That last piece looks boring now and becomes essential for security later.

### Step 2: Clean

PDFs and web pages come with page numbers, menus and broken line breaks. If you embed that noise, search quality drops. Cleaning means removing repeated headers and footers, fixing line breaks, and keeping real structure such as headings and tables.

### Step 3: Chunk (cut into pieces)

This step deserves its own chapter. Read on.

### Step 4: Embed

Run every chunk through the embedding model from Part 0 (Chapter 0.5) to get its vector, its coordinates on the map of meaning.

### Step 5: Store

Save, for every chunk: the **vector**, the **original text**, and the **metadata**. These go into a **vector database**, which is built to answer "find the stored vectors nearest to this one" quickly.

---

## Chapter 1.4 — Chunking: why and how we cut documents

### Why not embed the whole document?

Two reasons, and it helps to see both.

**Reason 1: the desk is small.** A 300-page manual cannot be placed on the context-window desk for every question. You want to hand the model only the *relevant* paragraph or two.

**Reason 2: blurry meaning.** An embedding is one set of coordinates for the text you give it. If the text covers 40 topics, the coordinates become an average of everything, which points nowhere in particular. A single paragraph about "sales-tax exemption for resale certificates" has sharp, specific coordinates and is easy to find.

So we cut documents into **chunks**. But how big, and where to cut? That is where the craft is.

### The trade-off in chunk size

* **Too small** (say one sentence): sharp coordinates, but each piece lacks context. "It applies only in these cases." *What* applies? *Which* cases? The chunk cannot answer that on its own.
* **Too big** (say five pages): lots of context, but blurry coordinates and a lot of wasted desk space.
* A common starting point is **200–800 tokens per chunk**, then adjusted by testing on real questions.

### Strategy 1: Fixed-size chunks

Cut every N tokens, regardless of content. It is simple and predictable. Its weakness is that the cut can land in the middle of a sentence, a table row or a code block.

### Strategy 2: Overlapping chunks

This is the idea you suggested earlier, and it is a good one. Let each chunk **repeat the end of the previous one**.

A worked example. Suppose a document is 1,200 tokens long, our chunks are 500 tokens, and we overlap by 100 tokens. Each new chunk starts 400 tokens after the previous one:

```
Chunk 1:   tokens    0 –  500
Chunk 2:   tokens  400 –  900      (shares tokens 400–500 with chunk 1)
Chunk 3:   tokens  800 – 1200      (shares tokens 800–900 with chunk 2)
```

Now imagine an important sentence sits at tokens 480–530, right on the boundary between chunk 1 and 2. Without overlap, it would be cut in half and neither chunk would contain it fully. With overlap, **chunk 2 contains the whole sentence** (it starts at 400). The cost is some duplicated storage, which is usually a fair price.

### Strategy 3: Semantic chunking

Instead of cutting by count, cut **where the topic changes**. The method: embed each sentence, then compare each sentence with the next. As long as neighbours are similar (high cosine score), they belong together. When similarity suddenly drops, the topic has shifted, so you cut there. Chunks end up coherent but vary in size, and the method costs more to run.

### Strategy 4: Structure-aware chunking

Documents already have structure: headings, sections, tables, code blocks. Cut along those lines. A table should usually stay in one piece. A function should not be split. This is very effective for manuals and wikis.

### Strategy 5: Parent–child chunking

This solves the size dilemma by using both sizes. You store **small child chunks** (a few sentences) for precise matching, but each child remembers its **parent** (the whole section). Search works on the children, because they are sharp. But when a child wins, you hand the model its **parent**, because the model needs the surrounding context.

Think of an index card (child) in a library catalogue that points to the full chapter (parent). You find the card quickly, then pull the chapter.

### Strategy 6: Contextual chunks

A chunk pulled out of its document can lose its identity. Take the chunk: *"The rate increased to 7.25% from the prior year."* Which rate? Which place? Which year? On its own it is nearly meaningless to a search system.

The fix is to **write a short label in front of each chunk before embedding it**, such as: *"From the 2024 California sales-tax guide, section on district rates:"* Now the chunk carries its own identity. Often a language model writes these labels during ingestion. The cost is extra work at ingestion time, and the benefit is chunks that remain findable.

Think of clippings from a newspaper. A clipping without a header is hard to place. A clipping labelled "Sports, 12 March" is easy.

### Important: chunking and exact codes

Chunking can cause one specific problem with codes: if a chunk boundary falls inside `TX-8471.30.10`, the code is split across two chunks and neither contains it whole. That is a real concern, and overlap or structure-aware cutting helps. But as we will see in the next chapter, it is **not** the main reason codes get lost in vector search. That has a different cause.

> **Pause and check yourself.**
>
> 1. Why do we not embed the entire document as one vector? *(The desk is small, and the meaning becomes a blurry average.)*
> 2. In our overlap example, why does chunk 2 save the boundary sentence? *(It starts at token 400, so it contains tokens 480–530 completely.)*
> 3. In parent–child chunking, which one do we search and which one do we send to the model? *(Search the small child; send the larger parent.)*

---

## Chapter 1.5 — Dense (vector) search, and why it loses exact codes

### How dense search works

This is the search style we built in Part 0. When a question arrives:

1. Embed the question into a vector.
2. Compare it, using cosine similarity, with the stored chunk vectors.
3. Return the chunks with the highest scores.

It searches by **meaning**. The question "I forgot my login" finds the chunk titled "Resetting your password", even though the two share almost no words. That is the superpower of dense search.

### A speed problem and its fix: ANN

Imagine 50 million chunks. Comparing the question against each one, one by one, takes too long. So vector databases use **ANN: Approximate Nearest Neighbour** search.

An example of the idea is **HNSW**. Picture a road network over a country: highways for long jumps, then main roads, then lanes. To reach a house you do not check every house in the country. You take the highway towards the right region, then main roads, then lanes. HNSW arranges the vectors in layers like that, so a search hops towards the right neighbourhood in a few steps.

The word **approximate** is honest: very occasionally it misses the true best match. In return, a search that would take seconds takes milliseconds. This is almost always a good trade.

### The real reason codes get lost

Now to the question you raised: why do exact tax codes or product IDs get dropped? Let's walk through it carefully, because it is a chain of three links and every link matters.

**Link 1: the tokenizer shatters the code.** From Chapter 0.3, a rare string never earned its own token. So `TX-8471.30.10` becomes a row of small fragments, and `TX-8471.30.11` becomes nearly the same row. Only the final fragment differs.

**Link 2: the embedding model captures meaning, and codes have little.** The model was trained to place text by what it *means*. A tax code is not a phrase that means something in everyday language. So the model mostly records a vague impression: "this looks like a tax-code-style string beginning with TX-8471". It does not carefully store every digit as a decisive feature.

**Link 3: nearby coordinates produce a near-identical score.** The two codes therefore get almost the same coordinates, and cosine similarity (which measures closeness of meaning, remember) reports them as nearly the same thing. *(The exact scores vary by model. The pattern is what matters: very close, sometimes closer than a correct match from a different chunk.)*

The consequence: you search for `…30.10`, and the chunk about `…30.11` may rank first or equal. In tax work these two codes can trigger entirely different rates.

So the cause is **not mainly chunking**. It is that *similarity of meaning* is the wrong tool for *exact string matching*. Chunking may add a second, separate problem if a boundary cuts through a code, but even with perfect chunking, dense search alone will confuse near-identical codes.

---

## Chapter 1.6 — Sparse (keyword) search with BM25

If dense search is the librarian who understands topics, **sparse search** is the index at the back of a textbook.

### The inverted index

The back-of-book index lists a word and the pages where it appears. A search engine builds the same thing: for every word (or code), a list of the chunks containing it. It is called an **inverted index** because instead of "chunk → its words" we store "word → its chunks".

To find `TX-8471.30.10`, the system jumps directly to that entry. No guessing about meaning. If a chunk does not contain that exact string, it is not returned.

### BM25: scoring the matches

Many chunks may contain your words, so we need a score to rank them. The standard formula is **BM25**. You don't need to memorise the maths, but understanding its three ideas is worth it.

**Idea 1: rare words matter more (IDF).** *IDF* means inverse document frequency. A word found in every document tells you nothing. A word found in two documents is a strong clue. Here is a worked example with 1,000 chunks, using the standard BM25 form of IDF:


| Word            | Appears in how many chunks | IDF score             |
| --------------- | -------------------------- | --------------------- |
| `the`           | 1,000                      | ≈ 0.0005 (worthless)  |
| `refund`        | 120                        | ≈ 2.1                 |
| `TX-8471.30.10` | 2                          | ≈ 6.0 (very valuable) |


The rare code is worth about three times as much as a fairly common business word, and thousands of times more than "the". This is exactly why BM25 is excellent at IDs and codes: **their rarity is their value**.

**Idea 2: repeating helps, but with diminishing returns (term frequency).** A chunk that says "refund" three times is probably more relevant than one that says it once. But a chunk that says it 20 times is not 20 times better. BM25 flattens this. With the usual setting, the contribution grows like this:


| Times the word appears | Contribution |
| ---------------------- | ------------ |
| 1                      | 1.00         |
| 2                      | 1.38         |
| 5                      | 1.77         |
| 10                     | 1.96         |
| 20                     | 2.08         |


Notice how quickly it levels off. That stops "keyword stuffing" from winning.

**Idea 3: long chunks are penalised slightly.** A long chunk contains more words by chance, so a match inside it is less meaningful than the same match in a short, focused chunk. BM25 adjusts for length.

### Strength and weakness

* **Strength:** exact IDs, codes, names, error numbers, rare technical terms.
* **Weakness:** no understanding. Searching "forgot my login" will not find "reset your password", because they share no words. It also struggles with synonyms and different phrasings.

So dense search and BM25 have opposite strengths. That suggests the obvious idea: use both.

---

## Chapter 1.7 — Hybrid search and RRF

### The idea

Run both searches for the same question, then **merge** the two ranked lists. This is **hybrid search**.

### The merging problem

The two searches give scores on completely different scales. A cosine score lives between −1 and 1. A BM25 score might be 14.7. You cannot simply add or average them; the bigger scale would swamp the smaller.

### Reciprocal Rank Fusion (RRF)

RRF solves this by ignoring the scores and using only the **positions** in each list. A document's fused score is:

`score = 1/(k + rank in list 1) + 1/(k + rank in list 2)`

where `k` is a small constant, commonly **60**. Documents absent from a list simply add nothing from that list.

Think of two judges at a talent show who use different scoring scales. Rather than comparing their raw marks, you ask each judge only for a ranking, then reward contestants who rank high with either judge.

### A worked example

Four chunks, A to D, with their positions in the two lists:


| Chunk | Rank in dense list | Rank in BM25 list | Calculation  | Fused score |
| ----- | ------------------ | ----------------- | ------------ | ----------- |
| A     | 1                  | 3                 | 1/61 + 1/63  | **0.0323**  |
| C     | 5                  | 1                 | 1/65 + 1/61  | **0.0318**  |
| D     | 4                  | 2                 | 1/64 + 1/62  | **0.0318**  |
| B     | 2                  | 50                | 1/62 + 1/110 | **0.0252**  |


Read it carefully. Chunk B is the dense search's #2, which looks strong, but BM25 thinks it is nowhere near relevant (#50), so it drops to last. Chunk C, only #5 for dense but #1 for BM25 (probably because it holds the exact code), comes out near the top. **Being good in both lists beats being brilliant in one and poor in the other.** That is the behaviour we want.

In practice, each list brings maybe the top 50 candidates, and RRF produces one merged list.

---

## Chapter 1.8 — Re-ranking: the second look

### Why a second stage?

Hybrid search is fast, but it is a coarse filter. We now have, say, 50 candidates and want the best 5 to send to the model. For that we use a slower, more careful judge: a **re-ranker**.

### Bi-encoder versus cross-encoder

We need two terms.

**Bi-encoder** (what produced our embeddings): it converts the question into a vector, and each chunk into a vector, **separately**, and only afterwards compares them. The chunk vectors were computed in advance, so this is very fast. But the chunk was encoded without ever "seeing" the question, so some fine detail is lost.

**Cross-encoder**: it takes the **question and one chunk together**, as a single input, and reads them jointly. Every word of the question can interact with every word of the chunk. It outputs one relevance score. This is far more accurate and far slower, because it must run once per candidate; nothing can be pre-computed.

An analogy: the bi-encoder is a librarian who shortlists books by reading only the covers. The cross-encoder is an inspector who reads your question and then reads the candidate page next to it, line by line.

### The funnel

Because the inspector is slow, you only use them on a shortlist.

```
Millions of chunks
   → hybrid search (fast, coarse)      → ~50 candidates
   → cross-encoder (slow, careful)     → best ~5
   → prompt for the LLM
```

Each stage trades speed for accuracy, and each narrows the field for the next.

---

## Chapter 1.9 — Helping the question itself

Users write short, vague or chat-style questions. Several techniques improve the question before retrieval.

* **Query rewriting.** In a chat, the user says: "What about Texas?" Alone this means nothing. The system rewrites it using the conversation: "What are the sales-tax exemption rules for resale certificates in Texas?"
* **Multi-query.** Generate three different phrasings of the question, search with each, and merge the results. This covers wording you did not anticipate.
* **HyDE (Hypothetical Document Embeddings).** Ask the model to *write an imaginary ideal answer first*, then embed that imaginary answer and search with it. Why does this work? An answer looks more like a document than a question does, so its coordinates land nearer to real documents.

    **A fair question: what if the imaginary answer is wrong?** It can be, and often is, partly wrong. The model is writing from memory, and as Part 0 told us, memory can be mistaken. So why is HyDE still useful? Because of *how the imaginary answer is used*. It is **never shown to the user and never used as evidence**. It is only a *search key*, a way of pointing the search at the right neighbourhood of the map. The final answer is written later from the **real documents** that the search brings back.

    Think of asking a friend, "Roughly what would the answer sound like?", then using their rough sketch to find the right shelf in a library. If the sketch has one wrong number, you still reach the right shelf, because the sketch captured the *topic and style*, not the exact facts. You then read the real book.

    **But it can fail, and you should know when:**
    * If the model knows nothing about your domain, the sketch may point to the *wrong shelf*, and results become worse than the plain question.
    * If it **invents an exact code or number**, dense search will faithfully search for that invented value.
    * So a safe pattern is: use HyDE **only for the dense (meaning) search**, keep the **original question** for BM25, and **merge both with RRF**. That way, a bad sketch cannot take over.
    * Do not rely on HyDE for questions dominated by exact IDs. Use it for short, vague, conceptual questions.
    * Always check it with a test set: compare recall@k with and without HyDE. If it does not help on *your* data, switch it off.

    **The cost problem.** There is a second, very practical drawback: **HyDE adds an LLM call to every single search.** Two things are paid each time:
    * **Money:** you pay for the tokens the model reads and, more importantly, the tokens it writes.
    * **Waiting time (latency):** from Part 0, a model writes its reply one token at a time. A 150-token imaginary answer means 150 small steps *before* the search can even begin. The user waits for that. Plain vector search takes milliseconds, so HyDE can easily become the slowest step in the whole pipeline. How much slower depends on your model and setup, so measure it rather than guess.

    **Ways to keep the cost under control:**
    * **Use a small, cheap model** for the imaginary answer. It only needs the right topic, not perfect facts.
    * **Cap the length** (for example, 2–3 sentences). A short sketch is enough to point at the right shelf.
    * **Use it only when needed (gating).** Run the normal search first. If the top scores look weak or the question is short and vague, *then* trigger HyDE. Clear questions skip it.
    * **Cache it.** Many users ask the same question in different words. Store the imaginary answer for repeated queries and reuse it.
    * **Run it in parallel.** Start the plain search at once, and run HyDE alongside it. Merge with RRF when both finish, so the user is never blocked on HyDE alone.
    * **Compare against cheaper options first.** Hybrid search plus a re-ranker (Chapters 1.7 and 1.8) often improves quality more per unit of cost. Treat HyDE as a tool you add *after* those, not before.
* **Step-back.** Before searching for a very specific question, also search for the broader concept, to fetch background the specific passage may assume.
* **Routing.** Decide *where* to search: the wiki, a database, or nowhere at all if the question is general chit-chat.

---

## Chapter 1.10 — Going beyond plain RAG

**Metadata filtering and permissions.** Before searching, restrict the candidates: only this customer's documents, only this year, only documents *this user may read*. The last one is a security control, not a convenience. If a retrieval system ignores permissions, it will happily place a confidential document on the desk for someone who should never see it.

**GraphRAG.** Some questions need relationships, not similar paragraphs: "Which services depend on the auth service that failed last night?" The answer is spread over many documents. GraphRAG extracts *entities* (things such as services or people) and *relationships* (depends on, owns) into a **knowledge graph**, where dots are things and lines are relationships. Answering becomes following the lines. It is powerful for multi-step ("multi-hop") questions, but expensive to build, so use it only when relationships truly matter.

**Corrective RAG and Self-RAG.** Instead of trusting retrieval blindly, add checks. Score the retrieved passages. If they look weak, rewrite the query or try another source. After the answer is written, check that each claim is supported by the passages.

**Agentic RAG.** The agent itself decides whether to search, what to search for, and whether to search again after seeing results. We return to this in Part 3.

---

## Chapter 1.11 — Keeping the library fresh without wasting money

### The question you answered earlier

You said: if ingestion is daily, create a new index every time. That works for a small library. Let's see where it breaks, and why the alternative exists.

Embedding costs money and time. If you have millions of chunks and only a few hundred changed today, re-embedding everything repeats nearly all the work for nothing.

**Incremental ingestion.** Give each document a **hash** (a short fingerprint calculated from its content; if the content changes, the fingerprint changes). Each night, compare fingerprints. Re-embed only documents whose fingerprint changed, and update (*upsert*) them.

**A fair question: if we upsert, don't we have to re-process the whole vector database?** No, and the reason is worth understanding. *Upsert* means "update if it exists, insert if it is new". Two facts make it cheap:

1. **A chunk's vector depends only on that chunk's own text** (and the frozen embedding model). It does not depend on any other chunk. So adding or changing a document **cannot change the vectors of the others**. The millions of untouched vectors stay exactly as they are.
2. Vector indexes such as HNSW (Chapter 1.5) can **add new vectors into the existing structure** without rebuilding it. An *update* is really "mark the old vector deleted, then insert the new one".

What you actually redo for a changed document: re-chunk it, re-embed *its* chunks, delete its old chunks, and insert the new ones. Nothing else.

**But there are real costs and limits, and you should know them:**

* **Whole-document re-embedding:** if you edit a paragraph near the top, chunk boundaries after it can shift, so most of that document's chunks change. Comparing hashes per chunk helps only when boundaries stay stable.
* **Index health decays:** after many deletes and inserts, an HNSW index gets "holes" (deleted entries still occupying the structure) and slowly loses speed and accuracy. So systems schedule periodic **compaction or optimisation**, and sometimes a rebuild.
* **BM25 statistics move:** IDF (Chapter 1.6) depends on how many chunks contain a word, so the numbers shift as the library changes. Search engines handle this for you.
* **A full rebuild is still required** when the embedding model or the chunking rules change, because then *every* chunk's vector would differ.

So: daily updates are cheap with upserts, plus an occasional housekeeping job.

**Deletions.** When a document is removed, mark its chunks as deleted (a *tombstone*), then clean up later. This also matters legally: if a customer requests deletion of their data, the vectors must go too.

**When you do need a full new index.** If you switch to a different embedding model, you must rebuild everything. Vectors from different models live on **different maps**, so their coordinates cannot be compared; mixing them gives meaningless scores. The safe method is **blue/green**: build the new index in the background while the old one keeps serving, then switch an *alias* (a pointer) to the new one in an instant. If something is wrong, point back.

So your instinct was right for model changes, and wasteful for ordinary daily updates.

---

## Chapter 1.12 — Measuring whether RAG works

You cannot improve what you do not measure. The popular framework is the **RAG Triad**, three questions asked about every answer:

1. **Context relevance:** were the retrieved passages actually relevant to the question? *(Catches noisy retrieval.)*
2. **Groundedness (faithfulness):** is every claim in the answer supported by those passages? *(Catches hallucination.)*
3. **Answer relevance:** does the answer actually address what the user asked? *(Catches answers that are true but off-topic.)*

Also measure **recall@k**: for a test question where you know the correct passage, did it appear in the top *k* results? If the right passage is not retrieved, no later stage can rescue it.

How is this scored at scale? You build a **test set** of real questions with known good passages and answers, then use a second language model as a *judge* to score each item. Tools such as Ragas and TruLens automate this.

---

## Chapter 1.13 — Diagnosing problems: a symptom guide


| What you observe                                 | Most likely cause                  | Typical fix                                                     |
| ------------------------------------------------ | ---------------------------------- | --------------------------------------------------------------- |
| Wrong product or tax code returned               | Dense-only search                  | Add BM25, use hybrid                                            |
| Right document, but answer misses a detail       | Chunk too small or lacks context   | Parent–child or contextual chunks                               |
| Answer quotes an outdated policy                 | Stale index                        | Incremental ingestion, freshness metadata                       |
| A user sees a document they shouldn't            | No permission filtering            | Filter on access metadata at search time                        |
| Right passage is in the top 10 but not the top 1 | Weak ranking                       | Add a cross-encoder re-ranker                                   |
| Model invents facts despite retrieval            | Weak instruction, or poor passages | Stronger "answer only from context" prompt, groundedness checks |


---

## Chapter 1.14 — Putting Part 1 together

> Before anyone asks, we **collect, clean, chunk, embed and store** documents with their permissions. When a question arrives, we **rewrite** it, then run **dense search** (good at meaning) and **BM25** (good at exact codes) in parallel, merge them with **RRF**, let a **cross-encoder** pick the best few, and place those on the model's desk. We then **measure** with the RAG Triad.

> **Final self-check.**
>
> 1. Name the three links in the chain that make dense search confuse two similar codes.
> 2. Why does BM25 love rare strings?
> 3. In the RRF table, why did chunk B drop to last place?
> 4. Why is a cross-encoder used only on a shortlist?
> 5. When is a full re-index genuinely necessary?
