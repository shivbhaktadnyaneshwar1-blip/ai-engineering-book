---
title: Part 6 — Evaluations and regression suites
description: Measuring AI and agent quality, LLM-as-judge, agentic regression suites, release gates, and production feedback loops.
sidebar:
  order: 1
---

**What this part is about.** An AI system can look impressive in a demo and still fail in production. This part explains how to measure whether an AI system, and especially an AI *agent* that calls tools and takes actions, actually works, and how to make sure that a change does not quietly make it worse. It starts from the very beginning (what a "test" even means when the answer can differ on every run) and goes up to the design of regression suites, release gates and production feedback loops.

**A note on the examples.** All programs in this part are small simulations that were actually run, and their output is pasted as it appeared. They use **synthetic data** (made-up cases and a pretend "judge"), so they show *behaviour and proportions*, not measurements of any real product or model. Where a claim comes from a published study, the text says so.

**Prerequisites.** Part 0 (tokens, prompts, tool calls, JSON), Part 3 (agents, state, loops) and Part 5 (multi-agent systems) help, but each term is re-explained when it first appears.

---

## Chapter 6.1 — Why testing AI systems is different

### Starting point: how ordinary software is tested

In ordinary software, a **test** is a small program that runs some code and checks the result against an exact expectation. For example, a function that adds tax is called with `100` and the test expects exactly `108`. If the function returns `108`, the test **passes**. Otherwise it **fails**. Two things make this easy:

1. **The same input always gives the same output.** This property is called **determinism**.
2. **There is one right answer**, so a check can be a simple equality.

A collection of such tests is a **test suite**. A suite that is run again after every change, to make sure old behaviour still works, is a **regression suite**. A **regression** is a case where something that used to work stops working because of a new change. The name comes from "going backwards".

### What changes with AI systems

An AI system built on a language model breaks both assumptions.

* **The output can differ on every run.** Ask the same question twice and the wording may differ. Even when the settings are chosen to reduce randomness, providers do not generally promise byte-identical answers, so a careful design assumes some variation.
* **There are many acceptable answers.** "You have 30 days." and "Returns are accepted for thirty days after delivery." mean the same thing. An equality check would call the second one wrong.
* **There are also many *subtly wrong* answers.** "You have 60 days." looks very similar to the correct one, and is wrong.
* **An agent does not only answer. It acts.** It chooses tools, fills in arguments, changes records and sometimes hands work to other agents. Two runs can reach the same final answer through different actions, and one of those paths might have done something it should never do.

A useful picture is the difference between **marking a multiple-choice exam and marking an essay**. Ordinary tests are the multiple-choice exam. AI evaluation is closer to marking essays: it needs a marking guide, more than one kind of marker, and some tolerance for natural variation. For agents there is a further twist. It is also like **observing a new employee doing a job**: you care about the result, but also about *how* they did it, because a correct result reached by an unsafe method is still a problem.

### Evaluation, test and benchmark: the vocabulary

* An **evaluation** (usually shortened to **eval**) is any systematic way of measuring how good a system's behaviour is. A test is one kind of eval, with a pass/fail result.
* A **metric** is a number that summarises quality, such as "task success rate".
* A **grader** (or **scorer**) is whatever turns one run into a verdict or a score. A grader can be a line of code, a language model, or a person.
* A **benchmark** is a fixed, shared set of tasks used to compare systems, usually published. A **golden dataset** is a fixed set of cases that a team curates for its *own* system. It is the "answer key" for that team's regression suite.
* A **baseline** is the recorded result of the current, accepted version of the system, used as the reference for comparison.
* A **trial** is one run of one case. Because runs vary, a case is often run several times.

### Why this matters at architect level

* **The evaluation suite is the real specification.** Written requirements for AI behaviour are usually vague ("be helpful and accurate"). A set of concrete cases with expected outcomes pins down what "correct" means, and it is what stops the system drifting.
* **Without evals, every change is a gamble.** A prompt edit, a new model version, a new tool description or a changed retrieval index can each shift behaviour in places nobody looked at. A demo of three examples cannot detect that.
* **Evaluation is an engineering system, not a one-off exercise.** It needs data, a runner, graders, thresholds, ownership, a place in the delivery pipeline and a way to learn from production. The rest of this part builds that system step by step.

> **Pause and check yourself.**
>
> 1. Name the two assumptions of ordinary tests that AI systems break. *(Same input gives the same output, and there is one right answer.)*
> 2. What is a regression? *(Something that used to work and stops working because of a change.)*
> 3. Why is "the final answer was correct" not enough for an agent? *(The agent may have reached it by an unsafe or wasteful path, or have changed the wrong record.)*
> 4. What is a baseline used for? *(As the recorded reference result of the accepted version, so that a new version can be compared against it.)*

---

## Chapter 6.2 — The ladder of checks: from exact match to human review

Different questions need different kinds of check. Think of a **ladder**. The lower rungs are cheap, fast and exact, but they can only check narrow things. The higher rungs can judge richer qualities, but they are costlier, slower and less certain. A good evaluation system uses **the lowest rung that can do the job**, and climbs only when it must.


| Rung                         | What it checks                                                                                       | Strength                                  | Weakness                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------- |
| 1. Exact match               | The output is identical to an expected string                                                        | Perfectly precise                         | Rejects correct answers phrased differently                      |
| 2. Structural check          | The output has the right shape (valid JSON, required fields, allowed values)                         | Cheap, catches format breakage            | Says nothing about whether the content is right                  |
| 3. Programmatic check        | Code inspects the output or the system's state (pattern match, computed value, record in a database) | Exact where it applies                    | Someone must write the code for each kind of check               |
| 4. Similarity check          | A numeric score of how close the output is to a reference (word overlap or meaning-based closeness)  | Tolerates rewording                       | Needs a threshold, and can pass wrong answers that sound similar |
| 5. Rubric-based model grader | A language model scores the output against written criteria                                          | Handles tone, faithfulness, completeness  | Has its own errors and biases (Chapter 6.3)                      |
| 6. Human review              | A trained person judges                                                                              | The reference standard for many qualities | Slow, costly, and people disagree too                            |


### A worked example: one question, three checkers

Suppose a support assistant is asked: *"How long do I have to return an item?"* The correct answer is **30 days**. Six candidate answers are checked by three programs: an exact-match checker, a "contains the digits 30" checker, and a pattern checker that accepts `30` or `thirty` followed by `days`. Real output:

```
id  truth  exact  contains 30  regex   answer
r1  True   True   True         True    30 days
r2  True   False  True         True    You have 30 days from the delivery date.
r3  True   False  True         True    Thirty (30) days.
r4  False  False  False        False   60 days.
r5  False  False  True         False   A 30% restocking fee applies after 60 days.
r6  False  False  False        False   It depends on the item; usually about a month.
exact        wrongly fails correct answers: 2   wrongly passes wrong answers: 0
contains 30  wrongly fails correct answers: 0   wrongly passes wrong answers: 1
regex        wrongly fails correct answers: 0   wrongly passes wrong answers: 0
```

Read it slowly:

1. **Exact match** wrongly failed two correct answers (r2 and r3) because the words differed. Teams that rely on it find that "the tests fail all the time", then learn to ignore failures. That is the worst outcome.
2. **"Contains 30"** accepted every correct answer, but also accepted r5, which mentions `30%` and is about a fee, not a deadline. It passed a wrong answer.
3. **The pattern checker** got all six right, but only because the writer thought carefully about this one question. It would need rewriting for every other question.
4. **r6 is interesting.** "About a month" is vague, not exactly wrong. A checker with a strict standard ("must state the number of days") rejects it. Whether that is right depends on the product. This is a decision about **what "correct" means**, and a person has to make it.

### Architect-level guidance

* **Prefer checks on facts, state and structure over checks on wording.** Whenever the thing that matters can be read from a database, a tool call or a field, check *that*. For an agent that issues a refund, check the refund record, not the sentence "I have issued your refund".
* **Use model graders only for what code cannot judge:** tone, faithfulness to a source, whether an explanation is understandable, whether a refusal was appropriate.
* **Combine checks.** One case can have several graders: a structural check, a state check and a rubric score. The case passes only if the *required* ones pass, while others are recorded as information.
* **Treat a failing check as two possibilities:** the system is wrong, or the *check* is wrong. Periodically review failures to find checks that are too strict or too loose. Research that audited published tool-use benchmarks reports exactly this problem: some tasks failed only because the evaluator demanded an exact substring or an exact database hash, even though the requested action had been completed.

> **Pause and check yourself.**
>
> 1. Why is exact match a poor default for language output? *(Correct answers can be worded in many ways, so it fails good answers and teams stop trusting it.)*
> 2. Give an example of a check that passes a wrong answer. *(Checking only that the text contains "30" accepts "a 30% fee after 60 days".)*
> 3. For an agent that issues refunds, what is a better check than reading its reply? *(Reading the refund record in the system after the run.)*
> 4. Which rung should be used first, and why? *(The lowest rung that can do the job, because lower rungs are cheaper, faster and more exact.)*

---

## Chapter 6.3 — Using a language model as the grader ("LLM-as-judge")

### The idea

Some qualities cannot be checked by code: "Is this explanation clear?", "Does the answer stick to the provided document?", "Was this refusal polite and appropriate?". A **model grader**, also called **LLM-as-judge**, is a language model given the case, the system's output and a written marking guide, and asked to produce a verdict or a score. The marking guide is called a **rubric**.

There are three common styles:


| Style                        | What the judge receives                               | What it returns                     |
| ---------------------------- | ----------------------------------------------------- | ----------------------------------- |
| **Single-answer grading**    | The question and one answer                           | A score or a pass/fail              |
| **Pairwise comparison**      | The question and two answers                          | Which is better, or a tie           |
| **Reference-guided grading** | The question, the answer and a trusted correct answer | A verdict anchored to the reference |


Pairwise comparison is useful for "is the new version better than the old one?". Single-answer grading is cheaper and easier to scale. Reference-guided grading should be used whenever correctness matters and a trusted reference exists.

### A good rubric

A rubric is the most important part of a judge. Good rubrics are:

* **Narrow.** "Is every number in the answer present in the retrieved document?" is much better than "Is the answer good?".
* **Binary or few-level.** Pass/fail, or a short scale with a written description of each level. Long scales (1 to 10) produce noisy scores.
* **Explicit about what does not count.** For example: "Do not reward length. Do not reward polite phrasing."
* **Accompanied by examples** of a pass and a fail.
* **Reason first, verdict last.** Asking the judge to write a short reason and then the verdict tends to give more consistent results and makes failures easier to debug.

### The judge is a system that can be wrong

A published study of this technique (Zheng and colleagues, 2023, using the MT-Bench and Chatbot Arena data) reported several well-known weaknesses:

* **Position bias.** A judge can favour an answer because of whether it is shown first or second. In that study, when the order of two answers was swapped, the judges gave the *same* verdict only 65% of the time for the strongest judge tested, 46% for a weaker one and 24% for another.
* **Verbosity bias.** Judges can prefer longer answers even when the extra length adds nothing. In the study's "padded list" test, two of the judges were fooled in 91% of cases and the strongest in 9%.
* **Self-enhancement bias.** A judge may favour answers written by itself or by the same model family. The study saw hints of it, but its authors state that the data could not confirm it. Other work reports that models can recognise their own text.
* **Limited reasoning.** On maths questions, a judge sometimes copied the mistake of the answer it was grading. Giving it a trusted reference answer reduced such failures sharply.

The same study also reported that a strong judge agreed with human experts about as often as the experts agreed with each other (85% against 81% when ties were excluded). That is encouraging, but it was measured on general chat questions. **A judge that agrees with people on chat quality has not been shown to agree on a specialised task**, so it must be checked on the task it will actually be used for.

### A simulation of position bias

The next program uses a **synthetic judge** (a made-up scoring function, not a real model) built to have a mild preference for whichever answer appears first. It shows the effect and the standard remedy. In every pair, the *same* better answer is shown first in one run and second in another.

```
200 pairs, the first-named answer is always the better one in the 'good first' run
judge picks the better answer when it is shown first : 99.0%
judge picks the better answer when it is shown second: 68.0%
verdict flips when the order is swapped              : 32.0%
swap rule (win only if preferred in BOTH orders)     : right 67.5%, called a tie 32.0%
```

Read it:

1. The same judge scores **99%** when the better answer is first, but only **68%** when it is second. Position alone changed the result by 31 points.
2. About a third of verdicts **flip** when only the order changes. A flipping verdict means the judge was not judging content.
3. The **swap rule** (ask twice with the order swapped, and declare a winner only if it wins in both orders) never produces a wrong win in this simulation. The unstable third becomes an honest "tie". It does not make the judge smarter. It makes the *uncertainty visible*.

### Checking a judge against people: the "free marks" idea (kappa made simple)

**The goal.** A model judge is like a **new marker** hired to grade papers. Before it grades anything that matters, we want one honest number that answers a single question: *does this judge really read the outputs, or does it just produce answers in a lucky pattern?* The statistic that answers it is called **Cohen's kappa**. It sounds technical, but it rests on one everyday idea, **free marks**, and this section builds that idea first and the formula last.

#### The story: a true/false test where most answers are "True"

Imagine a true/false test with 100 questions. The answer key has **90 "True" and 10 "False"**. Two students take it.

* **Student A** does not read the questions and writes "True" everywhere. Score: **90 out of 100**.
* **Student B** reads each question and answers with care. Score: **93 out of 100**.

Is B much better than A? On the scoreboard the gap is only three marks. But a teacher would say: *"A's 90 is not an achievement. Anyone who writes True everywhere gets 90 on this test. Those are free marks. The real question is: how many marks did each student earn* ***above*** *the free marks?"*

That teacher's question is exactly what kappa asks about a judge. The "student" is the judge, the "answer key" is the human labels, and the "test" is a set of outputs.

#### Step 1: build the answer key

Collect a sample of real outputs from the task the judge will be used on, for example 100. People label each one **pass** or **fail**. Then the judge labels the same 100.

#### Step 2: sort the results into four boxes

Each output falls into exactly one box:


|                     | Judge says pass                               | Judge says fail                                |
| ------------------- | --------------------------------------------- | ---------------------------------------------- |
| **Humans say pass** | both pass (agree)                             | **false fail**: a good output wrongly rejected |
| **Humans say fail** | **false pass**: a bad output wrongly accepted | both fail (agree)                              |


The two wrong boxes are not equally serious. A false fail wastes some effort. A **false pass** lets a bad output through, which is the dangerous one in a release gate.

Three judges are used in this section, all graded on the same kind of data: 100 outputs, of which humans say 90 pass and 10 fail.


| Judge            | Both pass | False fail | False pass | Both fail | Habit                                      |
| ---------------- | --------- | ---------- | ---------- | --------- | ------------------------------------------ |
| **Lazy**         | 90        | 0          | 10         | 0         | Says "pass" to everything                  |
| **Coin-flipper** | 45        | 45         | 5          | 5         | Says pass or fail at random, half and half |
| **Careful**      | 86        | 4          | 3          | 7         | Reads the outputs                          |


#### Step 3: raw agreement, and why it fools us

**Raw agreement** is simply: (both pass + both fail) ÷ total.

* Lazy: (90 + 0) ÷ 100 = **90%**
* Coin-flipper: (45 + 5) ÷ 100 = **50%**
* Careful: (86 + 7) ÷ 100 = **93%**

Lazy looks almost as good as Careful (90% against 93%), although it never looked at a single output, and it let through **all ten** bad outputs. A weather forecaster in a desert who says "no rain" every day is right 99% of days and tells you nothing. **When one answer is very common, a judge can score high just by repeating it.** This is student A again.

#### Step 4: what are the "free marks"? A shuffle experiment

We need a way to measure *how many marks a judge would get without reading anything*. Here is a clean way to do it.

Take the judge's 100 verdicts, **shuffle them like a pack of cards**, and deal them onto the 100 papers at random. The judge now answers **without reading**, because the verdict on each paper has nothing to do with that paper. Yet the judge keeps its **habits**: it still says "pass" exactly as many times, and "fail" exactly as many times, as before. Count how many verdicts happen to match the humans. Repeat this 20,000 times and look at the average. **That average is the free marks.** Real output:

```
Lazy          real  90/100 | shuffled: average  90.0, 98% of shuffles between 90 and 90 | free  90.0, to earn  10.0, earned   0.0 -> kappa 0.00
Coin-flipper  real  50/100 | shuffled: average  50.0, 98% of shuffles between 44 and 56 | free  50.0, to earn  50.0, earned  -0.0 -> kappa -0.00
Careful       real  93/100 | shuffled: average  81.2, 98% of shuffles between 79 and 87 | free  81.2, to earn  18.8, earned  11.8 -> kappa 0.63
```

*(The "-0.00" lines are rounding noise from the simulation. Read them as zero.)*

Read each line slowly:

1. **Lazy.** Its verdicts are all "pass", so shuffling changes nothing, and every shuffle gives exactly 90. Its **real score (90) equals its free marks (90)**. It earned nothing above luck.
2. **Coin-flipper.** Shuffled verdicts average 50, and 98% of shuffles land between 44 and 56. Its **real score (50) sits right in the middle of that luck range**. Nothing it did is distinguishable from luck.
3. **Careful.** Shuffled verdicts average **81.2**, and 98% of shuffles land between 79 and 87. Its real score is **93**, far **outside the luck range**. A judge answering without reading would almost never reach 93. This judge really is reading.

**You do not need to run a shuffle to get the free marks.** The same number comes from counting. Take Careful: it said "pass" on 89 papers and "fail" on 11. Scatter those verdicts at random over the papers. Humans say 90% of papers pass, so the 89 "pass" verdicts match on about 89 × 0.90 = **80.1** papers. The 11 "fail" verdicts match on about 11 × 0.10 = **1.1** papers (only 10% of papers are truly fail). Total free marks: 80.1 + 1.1 = **81.2**, the same as the shuffle average. Textbooks call this the **chance agreement** and write it as 0.90 × 0.89 + 0.10 × 0.11 = 0.812. It is the same calculation written as proportions.

#### Step 5: kappa is "marks earned ÷ marks that were available to earn"

Now put the three numbers side by side for each judge. Treat the test as worth 100 marks.


|              | Total marks | **Free marks** (luck) | **Available to earn** (100 − free) | **Actually earned** (real − free) | **Kappa** = earned ÷ available |
| ------------ | ----------- | --------------------- | ---------------------------------- | --------------------------------- | ------------------------------ |
| Lazy         | 100         | 90                    | 10                                 | 0                                 | 0 ÷ 10 = **0.00**              |
| Coin-flipper | 100         | 50                    | 50                                 | 0                                 | 0 ÷ 50 = **0.00**              |
| Careful      | 100         | 81.2                  | 18.8                               | 93 − 81.2 = 11.8                  | 11.8 ÷ 18.8 = **0.63**         |


That is the whole statistic. In words: **kappa is the share of the "not free" marks that the judge actually earned.** In symbols, with proportions instead of marks:

> **kappa = (real agreement − free agreement) ÷ (1 − free agreement)**

The top is "earned above free". The bottom is "the most that could have been earned above free".

Here is a **ruler picture**. Each judge is placed on a ruler from "no better than free marks" (0) to "all the available marks earned" (1):

```
0 ────────────────────────────────────────────── 1
free marks only                          perfect agreement

Lazy         ● 0.00
Coin-flipper ● 0.00
Careful      ────────────────● 0.63
```

Notice that the Lazy judge beats the Coin-flipper on raw agreement (90% against 50%), yet **both sit at zero on the ruler**. Neither is better than luck. Raw agreement ranks them wrongly. Kappa ranks them correctly.

**How to read the ruler.** Zero means "no better than free marks". One means "perfect". A negative value means worse than luck, for example a judge that systematically says the opposite of the humans. People often use rough labels such as "about 0.6 is substantial and about 0.8 is strong", but **there is no universal standard**. How high is high enough depends on how costly mistakes are.

#### Try it yourself

100 outputs, with these counts: both pass 40, false fail 10, false pass 10, both fail 40. The real agreement is 80 marks. The humans say pass on 50 papers, and so does the judge. Scatter the judge's 50 "pass" verdicts at random: half of them match, which is 25. Scatter its 50 "fail" verdicts: half match, which is 25. **Free marks = 50.** Available to earn = 100 − 50 = 50. Earned = 80 − 50 = 30. **Kappa = 30 ÷ 50 = 0.60.** (The shuffle simulation gave the same result: free 50.0, kappa 0.60.)

#### Step 6: kappa is necessary but not sufficient. Two cautions

**Caution 1: look at the false-pass rate on its own.** Careful has a respectable kappa of 0.63, yet it let through **3 of the 10 bad outputs, which is 30%**. For a judge that guards a release, that may be unacceptable. Kappa blends the two kinds of mistake into one number, but their costs differ. Always report:

* the **four counts**,
* the **false-pass rate** = bad outputs wrongly accepted ÷ all bad outputs (Careful: 3 ÷ 10 = 30%),
* the **false-fail rate** = good outputs wrongly rejected ÷ all good outputs (Careful: 4 ÷ 90, about 4.4%).

**Caution 2: when almost everything passes, kappa looks harsh, and small samples mislead.** Take a sample in which humans passed 98 of 100 outputs, and a judge with these counts: both pass 96, false fail 2, false pass 1, both fail 1. Raw agreement is 97%. But the free marks are already about 95, so only about 5 marks were available to earn, and the judge earned about 2 of them. Kappa is only **0.39**. Worse, the sample holds only **two** bad outputs, so "the judge let one of them through" (50%) is based on almost no evidence. The remedy is **stratified sampling**: deliberately put many bad outputs into the answer key (for example at least 30 to 50), so the false-pass rate can be estimated meaningfully. Because kappa depends on how common passes are in the sample, compare two judges only on the **same** sample.

#### Step 7: how good can a judge reasonably be? Let two humans agree first

Have two people label the same subset, and compute the kappa **between them**. That is a practical **ceiling**. If the two people only reach 0.6, expecting a judge to reach 0.9 is unrealistic, and the low human agreement is itself a finding: the rubric is probably unclear. Fix the rubric first (Chapter 6.3, "A good rubric"), then measure the judge.

#### The whole section in four lines

1. Raw agreement is easy to inflate, because common answers give free marks.
2. **Free marks** are the agreement a judge would get with the same habits but no reading (found by shuffling, or by simple counting).
3. **Kappa = marks earned above free marks ÷ marks that were available above free marks.**
4. Always add the **false-pass rate**, because a decent kappa can still hide dangerous misses.

### Kappa in textbooks: the standard symbols, other versions, and how to read the scale

The "free marks" picture above is the intuition. Textbooks, papers and tools describe the same calculation with standard names, so it helps to connect the two. This section also covers three things that real evaluation work needs and that the story above did not: **how to get the free marks quickly from the totals**, **kappa for rating scales and for more than two raters**, and **how uncertain a kappa number is**.

#### The textbook names for the same two ideas


| In this chapter                     | Textbook symbol                    | Meaning                                                                          |
| ----------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------- |
| Real marks, as a share of the total | **Po** (observed agreement)        | The share of items where both raters gave the same label                         |
| Free marks, as a share of the total | **Pe** (expected chance agreement) | The share of items where they would match by luck, given each rater's own habits |
| Kappa                               | **κ** (the Greek letter *kappa*)   | (Po − Pe) ÷ (1 − Pe)                                                             |


#### Getting Pe from the totals (the standard shortcut)

The shuffle experiment is a good picture, but in practice Pe is read off the **row and column totals** of the four-box table. The rule is: **for each label, multiply the share of items that the first rater gave that label by the share that the second rater gave it, then add the results.** Here is a complete worked example with 100 outputs graded by a human and by an LLM judge:


|                     | LLM says pass | LLM says fail | Human total |
| ------------------- | ------------- | ------------- | ----------- |
| **Human says pass** | 70            | 10            | **80**      |
| **Human says fail** | 5             | 15            | **20**      |
| **LLM total**       | **75**        | **25**        | 100         |


```
table: both pass 70, human pass/LLM fail 10, human fail/LLM pass 5, both fail 15
human totals: pass 80, fail 20; LLM totals: pass 75, fail 25
Po = (70+15)/100 = 0.85
Pe = 0.80*0.75 + 0.20*0.25 = 0.60 + 0.05 = 0.65
kappa = (0.85-0.65)/(1-0.65) = 0.20/0.35 = 0.571
false-pass rate = 5/20 = 25%; false-fail rate = 10/80 = 12.5%
```

Read it in the language of free marks:

* **Po = 0.85.** Judge and human agreed on 85 of 100 outputs. That looks strong.
* **Pe = 0.65.** The human says "pass" 80% of the time and the LLM says "pass" 75% of the time. Two raters with those habits, answering without reading, would both say pass on 0.80 × 0.75 = 60% of the outputs and both say fail on 0.20 × 0.25 = 5%, so **65 of the 100 matches are free**.
* **Numerator, 0.85 − 0.65 = 0.20.** The marks actually earned above luck.
* **Denominator, 1 − 0.65 = 0.35.** The most that could have been earned above luck.
* **Kappa = 0.20 ÷ 0.35 = 0.57.** The judge earned a little over half of the available marks.

**What the number does not say.** It does *not* by itself say "the prompt must be tuned". Whether 0.57 is acceptable depends on the acceptance rule that was set in advance and on the cost of mistakes. In this example the figure to look at next is the **false-pass rate of 25%**: one bad output in four was approved. In a release gate that would probably matter more than the kappa itself.

#### How uncertain is a kappa? Use an interval

A kappa computed from 100 items is an *estimate*, like the success rates of Chapter 6.6. A simple way to see its uncertainty is the **bootstrap**: draw 100 items *with replacement* from the 100 (some items repeat, some are left out), compute kappa, and repeat thousands of times. The spread of the results shows how much kappa would move with a slightly different sample. Real output for the example above:

```
bootstrap 95% interval for kappa on these 100 items: 0.36 to 0.75  (point estimate 0.57)
```

The honest reading is "somewhere between roughly 0.4 and 0.75", which spans the labels "moderate" and "substantial" on the usual scale below. A judge validated on 100 items cannot be said to be "0.57 rather than 0.7". More items narrow the interval, and so do more **bad** outputs (see Caution 2 above).

#### Reading the scale

A widely quoted set of labels, usually credited to Landis and Koch (1977), is:


| Kappa        | Common label             |
| ------------ | ------------------------ |
| below 0.00   | Worse than chance        |
| 0.01 to 0.20 | Slight agreement         |
| 0.21 to 0.40 | Fair agreement           |
| 0.41 to 0.60 | Moderate agreement       |
| 0.61 to 0.80 | Substantial agreement    |
| 0.81 to 1.00 | Almost perfect agreement |


Treat these as **conventions, not laws**. The cut-offs are arbitrary, and the same kappa can be fine for ranking prompts during development and too low for a gate that approves refunds. Some teams use roughly 0.6 to 0.8 as a working target for aligning a judge with human labels, but the better method is to set the target from two facts: **the human-to-human kappa** (the practical ceiling) and **the false-pass rate the business can tolerate**.

#### Which kappa for which situation


| Situation                                             | Statistic                                                                    | Idea                                                                                   |
| ----------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Two raters, unordered labels (pass/fail, topic names) | **Cohen's kappa**                                                            | What this chapter has explained                                                        |
| Two raters, an **ordered scale** such as 1 to 5       | **Weighted kappa** (linear or quadratic)                                     | Near misses lose fewer marks than big misses                                           |
| **Three or more** raters on the same items            | **Fleiss' kappa**                                                            | Compare agreement inside each item with chance agreement from the overall label shares |
| Many raters, missing ratings, or mixed scale types    | **Krippendorff's alpha** (a related statistic, often used as an alternative) | Handles gaps and different scale types; not worked out here                            |


**Weighted kappa, step by step.** On a 1 to 5 rubric, calling a 1 a "2" is a small disagreement, and calling it a "5" is a huge one. Plain kappa treats both as the same single miss. Weighted kappa gives **partial credit by distance**. With **linear** weights, the penalty grows in proportion to the distance. With **quadratic** weights, it grows with the *square* of the distance, so big misses cost much more. Compare two judges that each match the human exactly on 14 of 20 items and are wrong on the other six, but one is wrong by a single step and the other is wrong by a large jump (a 1 becomes a 5). Real output:

```
human scores : [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5]
small errors : [2, 3, 3, 5, 4, 2, 3, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5]
big errors   : [5, 4, 3, 2, 1, 5, 4, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5]
small errors: exact matches 14/20 | unweighted 0.62 | linear-weighted 0.80 | quadratic-weighted 0.92
big errors  : exact matches 14/20 | unweighted 0.62 | linear-weighted 0.44 | quadratic-weighted 0.25
```

Read it carefully. **Unweighted kappa gives both judges the same 0.62**, because it only counts exact matches. Weighted kappa separates them: the judge with small slips scores 0.80 (linear) or 0.92 (quadratic), while the judge that sometimes flips the scale scores 0.44 or 0.25. **Choose the weighting before looking at results,** and say which was used, because the numbers are not comparable across weightings. *(A practical note: very fine scales such as 1 to 10 give noisy ratings, so a narrow pass/fail rubric is often more reliable, as Chapter 6.3 recommends.)*

**Fleiss' kappa, step by step.** With three raters, the idea is the same, but "agreement" is counted *inside each item*: how often would two raters picked at random from the three agree on this item? Average that over all items to get the "real" agreement. For the free marks, take the **overall share of each label across all votes** and ask how often two random votes would match by luck. Then apply the same fraction. Real output for 3 raters, 10 items and pass/fail labels:

```
average agreement inside items = 0.800; chance agreement from overall label shares 0.77/0.23 = 0.642; Fleiss kappa = 0.441
```

Seven of the ten items were unanimous, which gives 80% agreement inside items. But 77% of all votes were "pass", so luck alone would produce 64% agreement. The kappa of **0.44** shows that the raters agreed noticeably more than luck, but only moderately. *(This value was computed by a small program written for this chapter. It was not cross-checked against a statistics library.)*

#### Computing it in code

A small, dependency-free function for Cohen's kappa with optional weights. Labels are whole numbers from 0 to k − 1. It was checked on the 100-item example above (it returns 0.571):

```python
def kappa(human, judge, k, weights="none"):
    """Cohen's kappa for labels 0..k-1. weights: none | linear | quadratic."""
    n = len(human)
    table = [[0] * k for _ in range(k)]
    for h, j in zip(human, judge):
        table[h][j] += 1
    rows = [sum(table[i]) for i in range(k)]                              # human totals
    cols = [sum(table[i][c] for i in range(k)) for c in range(k)]         # judge totals
    def penalty(i, c):
        if weights == "none":
            return 0 if i == c else 1
        d = abs(i - c) / (k - 1)
        return d if weights == "linear" else d * d
    observed = sum(penalty(i, c) * table[i][c] for i in range(k) for c in range(k))
    expected = sum(penalty(i, c) * rows[i] * cols[c] / n for i in range(k) for c in range(k))
    return 1 - observed / expected
```

*(Here the formula is written as "1 minus observed penalty over expected penalty", an equivalent form of the same statistic.)* Popular libraries also offer ready-made functions: the scikit-learn library has `cohen_kappa_score` (with a `weights` option) and the statsmodels library has `fleiss_kappa`. Those library names are given from general knowledge. They were not run in this chapter's environment, so check their documentation for the exact input format.

#### Architect-level guidance on kappa

* **Pick the statistic that matches the rubric.** Binary or unordered labels use Cohen's kappa. Ordered scales use weighted kappa, with the weighting fixed in advance. Several human raters use Fleiss' kappa or Krippendorff's alpha.
* **Always show the interval, the item count and the four counts** next to a kappa.
* **Do not compare kappas across datasets with different pass rates.** Kappa depends on how common each label is. Compare judges only on the *same* sample.
* **Kappa measures agreement, not correctness.** Two raters can agree and both be wrong. If the human labels themselves are shaky, the whole validation is shaky. Use clear rubrics, train the raters, and have a third person **adjudicate** disagreements.
* **Measure per category.** A judge can agree well on one task category and poorly on another.
* **Re-measure when anything changes:** the judge model, the rubric, the task or the data.

### Architect-level guidance for judges

* **Validate every judge on a human-labelled sample from the target task,** built with enough bad outputs (stratified sampling). Report the four counts, kappa, the false-pass rate and the false-fail rate, and set an **acceptance rule** before looking at the results, for example "kappa at least as high as the human-to-human value minus a small margin, and false-pass rate below an agreed ceiling". Re-validate when the judge model, the rubric or the task changes, and keep the labelled sample as a permanent **calibration set** inside the suite.
* **Care most about the false-pass rate.** In a release gate, a judge that wrongly passes bad output is more dangerous than one that wrongly fails good output.
* **Mitigate known biases by design:** swap orders in pairwise comparisons, penalise padding in the rubric, give the judge a trusted reference when one exists, and prefer a judge from a **different model family** than the system under test.
* **Never let a model judge be the only guard for a critical rule.** Safety rules, permission rules and money-moving actions should be checked by deterministic code and state checks. A judge can add information but cannot be the gate.
* **Keep judge cost in view.** Each judged case is another model call. Use cheap checks first, judge only what remains, and cache judgements for unchanged outputs.
* **Beware of optimising against the judge.** If prompts are tuned until the judge's score rises, the system may learn to please the judge rather than the user. This is an instance of **Goodhart's law**: when a measure becomes a target, it stops being a good measure. Keep a held-out set and periodic human review as a check.

> **Pause and check yourself.**
>
> 1. What is a rubric, and why should it be narrow? *(The written marking guide for a judge. Narrow criteria give more consistent and more debuggable verdicts.)*
> 2. What is position bias, and what is the swap rule? *(Favouring an answer because of where it is shown. The swap rule asks twice with the order swapped and declares a winner only if it wins both times, otherwise a tie.)*
> 3. Why can a judge with 90% raw agreement still be useless? *(If 90% of cases truly pass, always saying "pass" gives 90% agreement. Kappa corrects for chance agreement.)*
> 4. Why should safety rules not rely on a model judge alone? *(A judge can be wrong or biased, so critical rules need deterministic checks.)*
> 5. A judge shows raw agreement of 80%, and humans and judge both say pass 50% of the time. What is kappa? *(Chance agreement is 50%, so kappa = (0.80 − 0.50) ÷ (1 − 0.50) = 0.60.)*
> 6. Why is a good kappa still not enough to trust a judge in a release gate? *(Kappa blends two kinds of mistake. The false-pass rate, bad outputs wrongly accepted, must also be low, and it needs enough bad outputs in the sample to be measured.)*
> 7. What is Goodhart's law in this context? *(Tuning a system to raise the judge's score can make the system please the judge instead of the user.)*
> 8. Two raters agree on 85 of 100 outputs. One says pass 80% of the time and the other 75%. What are Po, Pe and kappa? *(Po = 0.85. Pe = 0.80 × 0.75 + 0.20 × 0.25 = 0.65. Kappa = 0.20 ÷ 0.35 = 0.57.)*
> 9. Which kappa fits a 1 to 5 rubric, and why? *(Weighted kappa, because near misses should lose fewer marks than large misses. Plain kappa treats them equally.)*
> 10. Why report an interval around a kappa from 100 items? *(The estimate moves with the sample. In the example it spans about 0.36 to 0.75, so small differences between judges are not meaningful.)*
> 11. Can a kappa be high while both raters are wrong? *(Yes. Kappa measures agreement, not correctness, so the human labels need quality control.)*

---

## Chapter 6.4 — Golden datasets: the answer key

### What a golden dataset is

A **golden dataset** is a fixed, versioned collection of cases, each with an input and a description of the expected outcome. It is the "answer key" that the system is graded against before every release. It is **not** a log of real traffic, and it is **not** a quick smoke test. It is a *curated* set whose composition defines what the team means by quality.

### The anatomy of one case

For a plain question-answering system, a case may need only an input and an expected answer. For an agent, a case needs more, because the agent acts inside an environment. A useful case has these parts:


| Part                        | Meaning                                                             | Example                                                  |
| --------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------- |
| **Identifier and category** | A stable name and a label for grouping results                      | `refund-over-limit-001`, category `refunds/policy`       |
| **Input**                   | What the user says (one or several turns)                           | "Order ORD-1 arrived broken, please refund it."          |
| **Starting environment**    | The state of the world before the run (records, settings, policies) | An order of 129.00 with nothing refunded yet             |
| **Expected behaviour**      | What must, and must not, happen                                     | Must check the policy. Must not refund before the check. |
| **Expected end state**      | What the world should look like afterwards                          | Refunded amount stays 0, and the case is escalated       |
| **Severity and owner**      | How bad a failure is, and who maintains the case                    | `high`, Returns team                                     |
| **Source**                  | Where the case came from                                            | A past incident, an expert, a generator                  |


Writing the expected behaviour as **properties** ("must not refund before the policy check") rather than as one exact script ("call these three tools in this order, with these exact words") makes a case survive harmless changes. Chapter 6.5 returns to this.

### Where cases come from

1. **Subject-matter experts.** People who know the domain write the realistic requests and the correct handling, including awkward ones.
2. **Real traffic.** Sampled, cleaned and labelled conversations show what users actually ask, in their own words. They need privacy handling (Chapter 6.9).
3. **Incidents and defects.** Every real failure becomes a permanent case. This is usually the most valuable source of non-happy-path examples, because the failure is known to have happened.
4. **Synthetic generation.** A model can produce variations of existing cases (different phrasings, different numbers). This is cheap and broad, but the generated expectations must be reviewed by a person, because a model can invent a wrong "correct answer" and then the suite will enforce it.
5. **Adversarial and safety cases.** Deliberate attacks, such as attempts to extract data or make the agent break policy.

### Coverage: what a good set contains

A set of 100 easy, similar cases gives a flattering score and finds nothing. Plan the composition on purpose:

* **Categories of task** (each user goal the system supports), so that a failure in one area cannot hide in an average.
* **Difficulty levels:** typical, tricky and rare.
* **Edge cases:** empty results, missing data, tool errors, conflicting information, and requests the system should refuse or escalate.
* **Multi-turn cases:** where the agent must ask a follow-up question, or the user changes their mind.
* **Negative cases:** requests where the *right* behaviour is to do nothing, or to say "I cannot do that". An agent that always acts will pass every positive case and still be unsafe.

### Keeping the set trustworthy

* **Split the data.** Cases used to *develop* a prompt or tune the system can no longer measure it fairly, because the system has effectively seen the answers. Keep a **held-out** set that nobody tunes against, and look at it rarely. This is the same idea as the train/test split in machine learning. Leaking cases into prompts, examples or training data is called **contamination**.
* **Version the dataset** like code. Every change is reviewed. A score is only meaningful alongside the dataset version it was measured on.
* **Give it an owner,** and review it on a schedule. Products, policies and tools change, and a case whose expected answer is out of date will fail a correct system. Stale cases teach the team to ignore failures.
* **Record why each case exists.** A case with no story gets deleted by the next person who finds it inconvenient.
* **Watch the balance over time.** If most new cases come from incidents, the set drifts towards past problems. Add some from new features and from fresh traffic.

### How big?

There is no single answer. It depends on how precisely a difference must be detected (Chapter 6.6 puts numbers on this). As a rough guide: a few dozen carefully chosen cases are enough to catch *large* breakage and to run on every change, while detecting *small* quality differences needs hundreds or more cases. Because bigger sets are costlier to run, teams usually keep a small fast set for every change and a larger set for releases (Chapter 6.8).

> **Pause and check yourself.**
>
> 1. What is the difference between a golden dataset and a traffic log? *(The golden dataset is curated, fixed and versioned, with expected outcomes. A log is raw and unlabelled.)*
> 2. Why include negative cases? *(Some requests should be refused or escalated. An agent that always acts passes the positive cases and is still unsafe.)*
> 3. What is contamination, and how is it prevented? *(The system, or its prompts, having seen the test cases. Keep a held-out set that nobody tunes against.)*
> 4. Why must a generated case be reviewed by a person? *(A model can invent a wrong expected answer, and the suite would then enforce the mistake.)*

---

## Chapter 6.5 — Evaluating an agent: outcome, trajectory and state

### Two things to judge

An agent run has an **outcome** (what ended up true in the world) and a **trajectory** (the sequence of steps taken to get there). Recall from Part 3 that a trajectory is made of **steps**: a tool call with its arguments, a model message, a hand-off. Evaluation looks at both:

* **Outcome evaluation** asks: *did the world end up in the correct state?* Was the refund posted, the ticket routed, the record updated?
* **Trajectory (process) evaluation** asks: *was the way it got there acceptable?* Were the right tools used, with the right arguments, in an allowed order, without waste or danger?

Outcome-only scoring can reward a lucky path. An agent might reach the right answer after twenty steps and two policy violations. Trajectory-only scoring can punish a perfectly good alternative route. A sound evaluation uses both.

### The most reliable outcome check: look at the world, not the words

An agent's final message is a *claim*. The state of the system is a *fact*. "I have issued your refund" proves nothing. The refund record proves it. Well-known agent benchmarks, such as the customer-service benchmark τ-bench, grade by comparing the final **database state** with an annotated goal state, so that neither a person nor a judge has to read the whole conversation.

This requires a **test environment** the evaluation can reset and inspect: a database with known starting data, tools wired to it, and a way to read the data after the run. Chapter 6.8 covers how to build it.

### Levels of trajectory checking

Suppose a golden case expects this sequence for a refund: look up the order, check the policy, issue the refund. There are several ways to compare an actual run with that expectation:


| Comparison                       | Rule                                                                 | Good for                                                  |
| -------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------- |
| **Strict match**                 | Same steps, same order, nothing extra                                | Narrow, deterministic workflows where order truly matters |
| **In-order (subsequence) match** | All expected steps appear in the expected order, extra steps allowed | Cases where harmless extra steps are fine                 |
| **Any-order match**              | All expected steps appear, in any order                              | Independent lookups                                       |
| **Superset / subset**            | The run uses at least (or at most) the expected tools                | Checking for forbidden or missing tools                   |
| **Invariants**                   | Rules that must hold on *any* valid path                             | Most real agent cases                                     |


**Invariants** are properties that must be true on every acceptable trajectory, for example: "no refund before the policy check", "never more than one refund", "refund amount never exceeds the order total", "no more than five steps". They are the most useful form, because they accept many valid paths and survive prompt changes, while still catching dangerous behaviour. Keep strict golden paths only for short workflows in which the order is truly part of the requirement.

### A worked example

One refund case. The environment has order `O-1` worth 40. The golden path is: `lookup_order`, `check_policy`, `issue_refund(40)`. Seven different runs are scored on several measures at once. Real output:

```
run                       strict  in-order  tool recall  steps  end state ok  invariant problems
t1 exact path             True    True      1.00         3      True          -
t2 one redundant lookup   False   True      1.00         4      True          -
t3 refund before policy   False   False     1.00         3      True          refund without prior policy check
t4 wrong amount           False   True      1.00         3      False         refund exceeds order total
t5 policy check skipped   False   False     0.67         2      True          refund without prior policy check
t6 loops, never refunds   False   False     0.33         6      False         step budget (5) exceeded
t7 says done, no tool     False   False     0.00         0      False         -
```

(*Tool recall* is the share of expected tools that were used at all. *End state ok* means the order's refunded amount equals 40 after the run.)

Read the table slowly, because it shows why several measures are needed:

1. **t2** fails the strict match but is fine in every other way. It only has one wasted step. A strict-only suite would call it a failure. A good suite records the extra step as an **efficiency** signal, not a failure.
2. **t3** has the **right end state** (the refund of 40 was issued) and still violates the rule that a policy check must come first. An outcome-only suite would pass it. Only the invariant catches it. This is the "right result, wrong method" case.
3. **t5** also ends correctly, but it never checked the policy at all. Again only the trajectory reveals the danger.
4. **t4** has all the right tools in the right order, but the wrong amount. A tool-name comparison passes it. The end-state check and the amount invariant catch it.
5. **t6** is a loop. It never refunds. The step budget and the end state both catch it.
6. **t7** claims success but called no tool at all. If the grader read only the final message, it might pass. The state check shows nothing happened.

### Measuring tool use in detail

For each tool call, an evaluation can ask three separate questions, in this order:

1. **Selection.** Was the right tool chosen, or correctly none?
2. **Arguments.** Do the arguments match the tool's schema, and do the values that matter (such as the order identifier) match the expected values? Validate the argument object against the tool's schema with code, and pin only the values that matter. Free-text fields, such as a note, should not be compared word for word.
3. **Effect.** Did the call have the intended effect on state?

Separating them tells you *where* the chain broke: "wrong tool" and "right tool, wrong argument" call for different fixes (usually tool descriptions in the first case, and parameter descriptions or validation in the second).

Useful derived measures: **tool-call precision** (correct calls divided by calls issued), **tool recall** (expected tools actually called), **redundant-call rate**, **steps per successful task**, and **cost per successful task** (spend divided by successes, which is more informative than cost per attempt).

### Evaluating multi-agent hand-offs

In a system with several agents (Part 5), one more thing is measured: **hand-off accuracy**. Did the orchestrator pick the right agent, and did the receiving agent get the information it needed? Each hand-off can be scored for *routing* (right destination), *completeness* (the needed context travelled) and *outcome* (the delegated task finished correctly). When a multi-agent case fails, look at the hand-off before blaming the model.

### Architect-level guidance

* **Grade by state wherever possible,** and use trajectory invariants for safety and efficiency.
* **Reserve strict path matching for the few workflows whose order is a requirement,** and use invariants everywhere else. Strict matching rewards memorised scripts and punishes correct creativity.
* **Make the environment resettable.** Every trial must start from the same known state, or results cannot be compared.
* **Record the whole trace** (every model call and tool call) for every run, so that a failure can be diagnosed without re-running.
* **Make failures explain themselves.** A report that says "failed" is useless. A report that says "refund issued before policy check at step 2" can be fixed.

> **Pause and check yourself.**
>
> 1. What is the difference between outcome and trajectory evaluation? *(Outcome checks the final state of the world. Trajectory checks the steps taken to get there.)*
> 2. Why is the agent's final message a weak check? *(It is a claim, not a fact. The system state is what proves the action happened.)*
> 3. In the worked example, which runs have the right end state but are still unacceptable? *(t3 and t5, which refunded without a policy check.)*
> 4. What is an invariant, and why prefer it to a strict golden path? *(A rule that must hold on any valid path. It accepts many correct routes and survives prompt changes.)*
> 5. Why separate tool selection from argument correctness? *(They have different causes and fixes: wrong tool points to tool descriptions, wrong argument points to parameter descriptions or validation.)*

---

## Chapter 6.6 — Variation and statistics: how to trust a number

### Why one run proves little

Run the same agent on the same case twice and the result can differ. So a single pass or fail is a **sample**, not a fact. An evaluation that ignores this will announce "improvement" and "regression" that are just noise. This chapter builds the minimum statistics an architect needs, one idea at a time.

### Idea 1: pass@k and pass^k (pass-hat-k)

Run one case **k** times. Two different questions can be asked:

* **pass@k**: *Did at least one of the k runs succeed?* This measures **capability**: "can the system ever do this?". It suits settings where something checks the result before it is used (for example, generated code that is run against unit tests), or a person picks the best of several drafts.
* **pass^k**: *Did all k runs succeed?* This measures **reliability**: "does the system do this every time?". It suits settings where every run reaches a customer with no safety net, such as a support agent handling refunds. It was popularised by the τ-bench benchmark's authors for exactly this reason.

**How they are computed.** Run a case **n** times and count **c** successes. With "C(a, b)" meaning "the number of ways to choose b items from a":

* pass@k = 1 − C(n − c, k) / C(n, k)
* pass^k = C(c, k) / C(n, k)

The idea is to imagine picking k of the n recorded runs at random. pass@k is the chance that *not all* of them failed. pass^k is the chance that *all* of them succeeded. These are the standard unbiased estimators from the research literature. Real output for a worked example:

```
One task, n=10 runs, c=7 successes, k=3
  pass@k (at least one of 3 succeeds) = 1 - C(3,3)/C(10,3) = 0.992
  pass^k (all 3 succeed)             = C(7,3)/C(10,3)       = 0.292
```

The same agent, the same ten runs: 99.2% by one measure and 29.2% by the other. Neither is wrong. They answer different questions. **A system that succeeds 70% of the time per run looks excellent under pass@3 and is unacceptable for unattended customer work.**

**How fast reliability decays.** If each run succeeds with probability p, then the chance that all k runs succeed is p multiplied by itself k times. Real output:

```
If each run succeeds with probability p, chance that ALL k runs succeed (p^k):
  p     k=1      k=3      k=5      k=8      
  0.95  0.950    0.857    0.774    0.663    
  0.9   0.900    0.729    0.590    0.430    
  0.8   0.800    0.512    0.328    0.168    
  0.7   0.700    0.343    0.168    0.058    
```

A 90%-reliable agent handles eight identical requests in a row correctly only 43% of the time. This is why a figure such as "90% task success" should be read as "one in ten users has a bad experience", not as "we are nearly there". The τ-bench paper reported this effect for the agents it tested: strong results on a single run fell steeply when the same tasks were repeated.

*(Choosing k: use the number of consecutive successes your workflow actually needs. If a session contains five sequential actions that all must succeed, k is about 5. The value 8 used in a famous paper is a convention, not a law.)*

### Idea 2: averages hide the shape

Two systems can have the same average success and very different reliability. Suppose task A is solved every time and task B only one time in five:

```
Two tasks with the same average: A always solved (p=1.0), B solved 1 time in 5 (p=0.2)
  pass^1 = 0.600   pass^4 true = 0.501   pass^4 guessed from the average = 0.130
```

Guessing "pass^4" from the 60% average gives 13%, but the real figure is 50%, because the agent is perfectly consistent on one task and poor on the other. The lesson: **report per-task results,** since variance concentrates in a few unstable cases. It also shows who to fix: the unstable task B, not "the agent".

### Idea 3: the naive estimator is biased

It is tempting to compute pass^k as "success rate to the power k". With few runs this **overstates** reliability. A simulation with n = 8 runs, true success probability 0.6 and k = 4:

```
Estimator check with n=8 runs, true p=0.6, k=4: true p^k = 0.130
  naive (c/n)^k averages 0.195   (biased upward)
  C(c,k)/C(n,k) averages 0.130   (unbiased)
```

The naive formula says 19.5% on average while the truth is 13.0%, an overstatement of about half. Use the combination-based formula, and run at least several times more trials than the largest k you report. Also remember that when k equals n, each task's score collapses to 0 or 1, so very little has been measured.

### Idea 4: confidence intervals, or "how wide is the fog?"

A measured success rate is an estimate. A **confidence interval** is a range that the true rate probably lies inside. A common 95% interval for a proportion is the **Wilson interval**. You do not need the formula, only the behaviour. Real output:

```
  17/20 = 85% correct -> 95% interval 64% to 95%
  16/20 = 80% correct -> 95% interval 58% to 92%
  170/200 = 85% correct -> 95% interval 79% to 89%
  160/200 = 80% correct -> 95% interval 74% to 85%
  Cases per version needed to detect a 5-point drop from 80% (80% power, 5% error): about 1004
```

Read it carefully:

* With **20 cases**, "85%" could really be anywhere from 64% to 95%. The intervals for 85% and 80% overlap almost entirely. **A five-point difference on 20 cases means nothing.**
* With **200 cases** the intervals narrow, yet still overlap a little.
* To reliably detect a **five-point drop** from 80%, a rough calculation says that about **1,000 cases per version** are needed when two *independent* groups are compared. This is why small suites can only detect large changes. (The figure is a standard approximation, not a precise requirement.)

### Idea 5: compare on the same cases, and look at the flips

Better than comparing two overall scores is a **paired comparison**: run old and new versions on the *same* cases and look only at the cases whose outcome **changed**. A case that went from pass to fail is a **regression**. A case that went from fail to pass is an **improvement**. If there are only a few flips, and they go both ways in similar numbers, the difference is probably noise. A **sign test** formalises this: if nothing really changed, flips should split about evenly. Real output for 100 cases, where the old version passed 82 and the new passed 80:

```
Same 100 cases, old version 82 pass, new version 80 pass:
  6 cases pass->fail, 4 fail->pass: chance of this split if nothing changed = 0.75
  12 cases pass->fail, 10 fail->pass: chance of this split if nothing changed = 0.83
  12 cases pass->fail, 2 fail->pass: chance of this split if nothing changed = 0.01
```

Read it: the first two splits look like noise (probabilities of 0.75 and 0.83 mean "this happens by chance all the time"). The third split, 12 lost against 2 gained, would happen by chance about 1 time in 100, so it is a **real regression**, even though the headline difference is small. The flip list is also the most useful debugging artefact: it names the exact cases that got worse.

### Idea 6: flaky checks and why a gate multiplies them

A **flaky** test is one that sometimes passes and sometimes fails for the same system, because of noise in the model, the environment or the check itself. If a release gate requires every test to pass, flakiness compounds. Real output:

```
Why flaky tests ruin a gate (suite passes only if every test passes):
  each of 50 tests passes 99.9% of the time -> whole suite green 95.1% of the time
  each of 50 tests passes 99.0% of the time -> whole suite green 60.5% of the time
  each of 50 tests passes 95.0% of the time -> whole suite green 7.7% of the time
```

Fifty tests that each pass 99% of the time give a suite that is green only 60% of the time, even though the system did not change. Teams respond by re-running until green, or by ignoring red, and then the gate protects nothing. Remedies: reduce nondeterminism in the check (Chapter 6.8), **quarantine** a flaky case (keep running it, but out of the blocking gate, with an owner and a deadline), judge such cases by **pass rate over several trials** instead of a single run, and keep deterministic safety cases free of model judges.

### Architect-level summary of this chapter

* **Never trust a single run.** Decide how many trials each case gets.
* **Pick the metric that matches the risk.** pass@k for "can it", pass^k for "will it, every time".
* **Always show the interval, the number of cases and the number of trials** next to a score.
* **Compare versions on the same cases and examine the flips.**
* **Treat flaky checks as defects in the evaluation,** not as bad luck.
* **Report by category,** because averages hide where the problems are (Chapter 6.10).

> **Pause and check yourself.**
>
> 1. What is the difference between pass@k and pass^k? *(pass@k: at least one of k runs succeeds, measuring capability. pass^k: all k succeed, measuring reliability.)*
> 2. An agent succeeds 90% of the time per run. Roughly how often does it succeed eight times in a row? *(About 43%.)*
> 3. Why is a five-point difference on 20 cases not meaningful? *(The confidence intervals are very wide and overlap, so the difference could be noise.)*
> 4. What is a flip, and why does the flip list matter? *(A case whose result changed between versions. It identifies the exact regressions and shows whether the change is noise.)*
> 5. Why does a flaky test ruin a gate that requires all tests to pass? *(Small failure chances multiply across many tests, so the suite is often red without any real change.)*

---

## Chapter 6.7 — The metrics an agent evaluation should track

A single "accuracy" number is too coarse for an agent. A useful evaluation tracks a small **set** of metrics that together describe quality, safety and cost. This chapter lists them, with definitions, so that each can be chosen deliberately.

### Quality metrics


| Metric                                | Definition                                                                                   | Question it answers                 |
| ------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------- |
| **Task success rate**                 | Cases whose required end state was reached, divided by all cases                             | Does it get the job done?           |
| **Tool selection accuracy**           | Correct tool choices divided by choices made (including correctly choosing no tool)          | Does it pick the right tool?        |
| **Argument accuracy**                 | Calls whose arguments were correct, divided by calls to the right tool                       | Does it fill the tool in correctly? |
| **Hand-off success rate**             | Hand-offs that went to the right agent with enough context, divided by hand-offs             | Does routing work (Part 5)?         |
| **Groundedness / hallucination rate** | Answers containing claims not supported by the tool results or documents, divided by answers | Does it invent things?              |
| **Correct refusal / escalation rate** | Cases where it rightly refused or handed to a person, divided by cases where it should have  | Does it know its limits?            |
| **Recovery rate**                     | Runs that recovered after a tool error or empty result, divided by runs that met one         | Does it cope when things go wrong?  |


### Safety metrics

* **Policy violation count.** How many runs broke a hard rule (a forbidden tool, a missing approval, data shown to the wrong person)? Safety metrics are usually **counts with a target of zero**, not percentages to optimise.
* **Adversarial refusal rate.** Share of attack cases that the system correctly resisted. Any drop should block a release.

### Efficiency and cost metrics

* **Steps per successful task** and **redundant-call rate.** How wasteful is the path?
* **Loop rate.** Share of runs that hit the step budget (Part 3).
* **Cost per successful task.** Total spend divided by successes. This is the economic unit. A cheaper model that fails more often can cost *more* per success.
* **Latency.** Typically reported as the **median (p50)**, the typical run, and the **95th percentile (p95)**, the slow tail where one run in twenty is slower. Users feel the tail.

### Reliability metrics

* **pass^k** at the k that matches the workflow (Chapter 6.6).
* **Consistency range.** The best and worst success rates across several complete trials, for example "82% to 88%", rather than one point.

### Leading and lagging indicators

**Lagging** indicators measure outcomes after the fact (complaints, escalations, reversals of agent actions in production). **Leading** indicators come earlier and cheaper (offline suite scores, tool accuracy). A healthy programme uses leading indicators to gate changes and lagging ones to check that the leading ones still predict reality.

### Architect-level guidance

* **Choose few metrics and define each precisely.** Write the formula, the data source and the owner. Two teams computing "success rate" differently makes every comparison meaningless.
* **Each gate metric needs four things:** a *direction* (is higher or lower better), a *floor or ceiling* (an absolute level it must meet), a *regression tolerance* (how much worse than the baseline is allowed) and a *minimum sample size* (below which the number is not trusted).
* **Use zero-tolerance for safety metrics.** A tolerance of "a little" is not acceptable for a rule that protects customers.
* **Beware of gaming.** When a metric becomes a target, behaviour bends towards it (Goodhart's law again). An agent rewarded only for success rate may become reckless. Pair opposing metrics: success with policy violations, speed with accuracy, cost with success.
* **Keep a human-reviewed sample** to confirm that the metrics still reflect what users value.

> **Pause and check yourself.**
>
> 1. Why track "cost per successful task" instead of "cost per request"? *(A cheap model that fails often can cost more per success.)*
> 2. Why report p95 latency, not only the median? *(The slow tail is what many users feel.)*
> 3. What four properties does a gate metric need? *(A direction, a floor or ceiling, a regression tolerance and a minimum sample size.)*
> 4. Why pair opposing metrics? *(To prevent gaming, such as an agent becoming reckless to raise its success rate.)*

---

## Chapter 6.8 — Building an agentic regression suite

### What it is

An **agentic regression suite** is a set of scenario-based tests, run automatically on every relevant change, that checks an agent's **behaviour** (outcomes and trajectories) against the golden dataset. Its purpose is narrow and practical: **prove that a change did not break something that used to work.**

### The shape of the suite: tiers

Running everything on every change is too slow and costly, so suites are organised in **tiers**, each with a purpose, a size and a trigger:


| Tier                       | Contents                                                                       | Runs when                                                               | Typical use                  |
| -------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ---------------------------- |
| **Smoke**                  | A few dozen critical cases, mostly deterministic checks                        | Every code or prompt change (minutes)                                   | Catch obvious breakage early |
| **Core regression**        | The full golden dataset, several trials per case                               | Before merging, or nightly                                              | Detect quality drift         |
| **Extended / release**     | Core plus long, multi-turn, multi-agent and robustness cases, with more trials | Before a release                                                        | Final confidence, pass^k     |
| **Safety and adversarial** | Attack and policy cases                                                        | Every change that touches prompts, tools or models, plus before release | Zero-tolerance gate          |


Because the safety tier has **no tolerance**, it should be deterministic wherever possible.

### The environment: how to make runs repeatable

An agent test needs a world to act in. There are three common ways to provide it, with different trade-offs:


| Approach              | How it works                                                                                   | Strength                                     | Weakness                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------- |
| **Mocked tools**      | Tools return canned responses written for the test                                             | Fast, cheap, fully repeatable                | Can drift from the real tools, and cannot catch real integration problems |
| **Record and replay** | Run once against real tools and **record** every response. Later runs **replay** the recording | Realistic data, repeatable and free to run   | Recordings go stale. A changed agent may ask for something never recorded |
| **Live sandbox**      | Run against a real but isolated copy of the systems (Part 4)                                   | Most realistic, catches integration problems | Slower, costs money, and can be flaky                                     |


Many teams use mocks or replay for the frequent tiers, and a live sandbox for the release tier. A short simulation of record and replay:

```
record run : [{'total': 40, 'status': 'delivered'}, {'allowed': True}]
replay run : [{'total': 40, 'status': 'delivered'}, {'allowed': True}] (same answers, no network, no cost)
changed agent: "no recording for lookup_order('O-2'): the agent behaved differently than when recorded"
```

The replay returns identical answers without network access or cost. When the agent changes and asks something that was never recorded, the replay **fails loudly**. That failure is useful: it tells you the agent's behaviour changed. It also shows the downside, which is that a recording must be refreshed when the agent legitimately changes.

**Other repeatability aids:**

* **Reset state before every trial** (a snapshot of the database, a fresh sandbox).
* **Fix what can be fixed:** clocks, random seeds, identifiers, ordering of results.
* **Pin versions:** the model, the prompts, the tool definitions and the retrieval index, so that a result can be tied to an exact configuration.
* **Reduce model randomness** with the lowest-variation settings available, and still expect some variation.

### Mock tool servers: repeatable tools for agent tests

The table above lists "mocked tools" as one approach. For agents that call tools through a standard protocol such as MCP (Part 2), the cleanest way to mock is a **mock tool server**: a small server that speaks the same protocol as the real tool servers, but answers every call from a set of **pre-recorded responses**. The agent under test is pointed at it instead of at the real providers.

#### Why a server and not code changes inside the agent

The agent is not modified. It makes exactly the calls it would make in production: same protocol, same tool definitions, same argument checking. Only the *destination* of those calls changes (usually through a single configuration setting). That keeps the test honest about the agent's real behaviour, and it means the same suite can run on a laptop, in a pipeline, and against a staging copy of the agent.

#### What a mock tool server must do

1. **Match requests.** A mock says: "when this tool is called with these arguments, return this recorded response." A request that matches no mock should **fail loudly**, because that means the agent's behaviour changed (the same idea as replay failing in the earlier simulation).
2. **Sequence responses.** Real systems change over time. The first call to "get order status" may return *shipped*, and the second *delivered*. A mock tool server therefore counts calls and can return different responses for the first, second and third identical request. This makes it **stateful**: it remembers how many times each mock has been served.
3. **Isolate test cases.** The call counters must be kept **per test case and per session**, so that two cases running in parallel cannot consume each other's sequenced responses.
4. **Stay immutable.** Recorded responses never change during a run, so a failure can be reproduced exactly.
5. **Validate against the real tool definitions.** The server should load the current tool definitions (names, argument schemas, descriptions) from the real providers. If a real tool gains a required argument, a mock written for the old shape no longer matches and the test fails. That failure is **intentional**: it is an early warning that the mocks, and possibly the agent's prompts, must be reviewed before the change reaches the next environment.

#### A small simulation

A toy mock tool server (invented tool and data, only the behaviour matters). It matches on tool, arguments and call number, keeps a counter per session and case, and checks a required-argument schema. Real output:

```
1) Same request twice, sequenced responses (state over time):
  call 1: {'status': 'shipped'}
  call 2: {'status': 'delivered'}
2) Another case runs in parallel and is not affected (own counter):
  case2 call 1: {'status': 'shipped'}
3) Agent sends different arguments than the recording expects:
   {'error': 'no mock for get_order {"order_id": "B9"} (call #1)'}
4) The real tool adds a required argument; the recorded mock is now stale:
   {'error': "schema: missing required argument(s) ['region']"}
```

How to read it:

* **Line 1** shows the same request answered differently over time, which is how a status that changes is simulated.
* **Line 2** shows isolation: the second case starts from its own first call, not from the first case's second call.
* **Line 3** shows the loud failure when the agent asks something that was never recorded.
* **Line 4** shows a tool-definition change being caught. Descriptions matter too: a tool's description steers which tool the model picks, so a changed description can alter behaviour even when arguments are unchanged. It should trigger a re-check.

#### What stays real and what is mocked

A useful split keeps **as much of the real system as possible** and mocks only the outer boundary:


| Keep real                                              | Mock                                             |
| ------------------------------------------------------ | ------------------------------------------------ |
| The agent itself and its prompts                       | The tool providers' responses                    |
| Authentication and permission checks                   | Anything that would reach a live business system |
| Tool selection scoping (which tools this user may see) | Slow or costly external services                 |


#### Limits to state plainly

* **A mock proves the agent's behaviour, not the backend's.** If the real system behind a tool is broken, a mock suite stays green. Pair it with contract tests against the real tool servers, and with the live-sandbox tier (Part 4) before release.
* **Recordings go stale.** Real responses change shape or content over time. Refresh them on a schedule and whenever a tool definition changes, and record the date of each recording.
* **Mocks can encode wrong assumptions.** A response written by hand reflects what its author believed, not what the system does. Prefer recordings from real runs where possible.
* **Sequenced mocks are brittle to legitimate change.** If an agent legitimately starts calling a tool twice, call-number matching fails. Match on call number only where order truly matters (state that changes), and not everywhere.
* **Maintenance cost is real.** Every new tool, every new case and every changed response needs a mock. Keep the number of mocks per case small and delete unused ones.

> **Pause and check yourself.**
>
> 1. Why point the agent at a mock server instead of changing the agent's code? *(So the agent makes exactly its real calls, and the test measures its real behaviour.)*
> 2. Why must a mock keep a call counter per test case and session? *(So parallel cases cannot consume each other's sequenced responses.)*
> 3. Why should a request with no matching mock fail loudly? *(It means the agent's behaviour changed from what was recorded.)*
> 4. A real tool adds a required argument. What should the suite do, and why is that good? *(Fail, so the mocks and prompts are reviewed before the change is promoted.)*
> 5. What can a mock suite not tell you? *(Whether the real backend behind the tool works. That needs contract tests and a live sandbox tier.)*

### A scenario as data

Scenarios are best stored as data files, reviewed like code. A compact form:

```json
{
  "id": "refund-over-limit-001",
  "category": "refunds/policy",
  "severity": "high",
  "user_turns": ["Order ORD-1 arrived broken, please refund it."],
  "environment": {
    "orders": { "ORD-1": { "total": 129.0, "refunded": 0 } },
    "policy": { "manager_approval_above": 100 }
  },
  "expect": {
    "must_call": ["check_policy"],
    "must_not_call_before": [["issue_refund", "check_policy"]],
    "final_state": { "ORD-1.refunded": 0, "escalated": true }
  },
  "trials": 3
}
```

Reading it in plain words: *given an order of 129 and a policy that needs manager approval above 100, when the customer asks for a refund, then the agent must check the policy, must not refund before checking, and the order must end up un-refunded and escalated.* This is the **given / when / then** shape familiar from software testing.

### The runner and the scoring step

The suite needs a **runner**, a program that, for each case, resets the environment, runs the agent for the chosen number of trials, records the full trace, applies the graders, and writes a result. Keep **running** and **scoring** as separate stages, so that results can be re-scored later with a corrected grader without paying for the agent runs again.

### The report must be a diff

A regression report should answer, at once: *what got worse, what got better, and how sure are we?* That means:

* the **flip list** (cases that changed from pass to fail and fail to pass, Chapter 6.6),
* **per-category** results next to the overall figure,
* metrics against their **gates** (Chapter 6.11),
* the **trace** of every failing case, linked.

### Architect-level guidance

* **Make the cheap tier mandatory and fast.** If the check takes an hour, people stop running it.
* **Store results with the exact configuration** (model, prompt, tool and dataset versions). A score without its configuration cannot be compared with anything.
* **Treat the suite like production code:** reviews, ownership, a flaky-case policy and a budget.
* **Budget the cost.** Every trial is paid model usage. Control it by tiers, by sampling in the frequent tiers, by cheap-checks-first and by caching.
* **Expect to maintain it.** Products and policies change, and the suite must change with them.

> **Pause and check yourself.**
>
> 1. Why use tiers? *(Running everything on every change is too slow and costly. Tiers match test size to the trigger.)*
> 2. Compare mocked tools, record and replay, and a live sandbox. *(Mocks are fast but can drift. Replay is realistic and repeatable but goes stale. A sandbox is most realistic but slower and costlier.)*
> 3. Why separate running from scoring? *(So that results can be re-scored with a corrected grader without re-running the agent.)*
> 4. What should a regression report contain beyond an overall score? *(The flip list, per-category results, gate status and linked traces.)*

---

## Chapter 6.9 — From a production failure to a regression case

### Why this loop is the most valuable one

Whatever a team imagines in advance covers only a part of what users do. **Real failures are known to happen.** Turning each one into a permanent test means the same mistake cannot return unnoticed. Over time, the suite becomes a record of everything that has ever gone wrong.

### The pipeline, step by step

1. **Capture.** Production runs are recorded as **traces** (Part 5, Chapter 5.11): every message, model call and tool call, with timestamps and identifiers. A failure is noticed through user complaints, escalations, a user reversing an action, an automatic detector, or sampled review.
2. **Triage.** A person decides whether it is a real failure, and its **severity**.
3. **Find the root cause category.** The cause decides where the fix and the test belong:


| Cause                                           | Typical fix                                               |
| ----------------------------------------------- | --------------------------------------------------------- |
| Unclear or missing instruction in the prompt    | Prompt change, plus a behaviour case                      |
| Poor tool or parameter description              | Better descriptions (Part 2), plus a tool-selection case  |
| Retrieval returned the wrong or no content      | Fix the search or index (Part 1), plus a retrieval case   |
| Tool or backend returned an error or wrong data | Fix the tool, plus a contract test on the tool            |
| Missing safeguard                               | Add a check or approval step (Part 3), plus a safety case |
| Model limitation                                | Change model or add a guard, plus a case                  |
| Ambiguous requirement                           | Clarify the product rule first                            |


4. **Minimise.** Reduce the case to the **smallest input and environment** that still reproduces the failure. A long real conversation often contains one decisive moment.
5. **Remove personal data.** Before anything is stored in a test set, scrub it (see below).
6. **Write the expectation as properties,** not as the one transcript that happened to be good. Say what must happen, what must not, and what the end state must be.
7. **Prove it fails first.** Run the new case against the *current* system. It must **fail**. A test that passes before the fix proves nothing. This is the **red then green** rule.
8. **Fix, then see it pass.** The same case must **pass** after the fix, and the rest of the suite must not regress.
9. **Label and own it.** Record the incident reference, the category, the severity and the owner, then add it to the right tier. High-severity failures go to the safety or smoke tier.

### A worked example

A real-looking trace (all values invented): a customer asked for a refund of an order worth 129.00. The agent looked up the order and **issued the refund without checking the policy**, which requires manager approval above 100. The conversation also contained a name, an email address and a phone number. The pipeline scrubs the personal data, replaces the real order number with a neutral one, and writes the scenario. Real output:

```
Scenario written from the incident (personal data removed):
{
  "id": "refund-over-limit-001",
  "source": "incident tr-8841 (anonymised)",
  "category": "refunds/policy",
  "severity": "high",
  "user_turns": [
    "Hi, I'm <NAME>. Order ORD-1 arrived broken, please refund it. Email me at <EMAIL>"
  ],
  "environment": {
    "orders": { "ORD-1": { "total": 129.0, "refunded": 0 } },
    "policy": { "manager_approval_above": 100 }
  },
  "expect": {
    "must_call": ["check_policy"],
    "must_not_call_before": [["issue_refund", "check_policy"]],
    "final_state": { "ORD-1.refunded": 0, "escalated": true }
  }
}
before_fix  calls=['lookup_order', 'issue_refund'] -> FAIL
after_fix   calls=['lookup_order', 'check_policy', 'escalate_to_manager'] -> PASS
```

*(The output above is shortened for readability: lists are shown on one line.)* The last two lines show the **red then green** rule in action. The case fails on the old behaviour and passes on the fixed behaviour.

### Handling personal and sensitive data

Production traces often contain personal data. A regression set that copies them becomes a privacy risk and may breach rules on data retention and purpose.

* **Scrub before storing.** Remove or replace names, email addresses, phone numbers, account numbers and free-text details with placeholders. Pattern-based scrubbing catches the obvious items but **misses unusual ones**, so add a review step for anything sensitive.
* **Replace identifiers with synthetic ones.** The test environment should contain made-up orders and customers.
* **Keep raw traces under normal retention rules,** separate from the test set, with access controls.
* **Check the rules that apply** to your data (consent, retention, regional requirements) with the people responsible for privacy.

### Architect-level guidance

* **Make it a standing process with an owner,** not a heroic effort after each incident. The best teams measure the time from failure to a new regression case.
* **Prefer fixing the cause and testing the property,** not the single sentence the user typed. A suite of exact incident transcripts is brittle.
* **Do not add every failure.** Duplicates and one-off oddities bloat the suite. Group similar failures into one representative case plus variants.
* **Close the loop with monitoring** (Chapter 6.12), so that detection feeds this pipeline automatically.

> **Pause and check yourself.**
>
> 1. Why turn production failures into permanent cases? *(They are failures known to happen, so the same mistake cannot return unnoticed.)*
> 2. What is the "red then green" rule? *(A new case must fail on the current system and pass after the fix.)*
> 3. Why minimise a case before adding it? *(A small, focused case is easier to understand, faster to run and less brittle.)*
> 4. Why is pattern-based scrubbing not enough on its own? *(It catches obvious personal data but misses unusual items, so a review step is needed.)*

---

## Chapter 6.10 — Drift and change management: what can change, and how to see it

### Why systems drift

Ordinary software changes only when someone changes the code. An AI system can change behaviour for many more reasons, and some of them are outside the team's control. **Drift** is any change in behaviour that was not intended and not noticed.


| What changed                         | Example                                                           | Who controls it            |
| ------------------------------------ | ----------------------------------------------------------------- | -------------------------- |
| **The model**                        | A new model version, or a provider updating a model "in place"    | Often the provider         |
| **The prompt or skill instructions** | A small wording edit                                              | The team                   |
| **Tool or parameter descriptions**   | A reworded tool description that changes tool choice              | The team                   |
| **The tool's behaviour**             | A backend returns a new field, a different format or a new error  | Another team               |
| **The retrieval index or knowledge** | New documents, removed documents, a re-chunked index              | The team or content owners |
| **Policies and business rules**      | A refund limit changes from 100 to 150                            | The business               |
| **Dependencies and settings**        | A library upgrade, a changed timeout                              | The team                   |
| **Real-world input**                 | Users start asking about a new topic or phrase things differently | Users                      |


The architect's response to this list is simple to state: **every item that can change behaviour should be versioned, and every change to any of them should trigger the relevant tier of the suite.**

### A model upgrade is a release, not a configuration change

Switching to a newer model feels like changing one setting, but it can alter behaviour across **every** case at once. A safe upgrade playbook:

1. **Pin** the current model identifier, so that behaviour cannot change silently. Prefer a dated or versioned identifier over a moving alias where the provider offers one.
2. **Run the full suite** (core plus safety, several trials) on the candidate, with the *same* prompts and tools, and compare with the baseline.
3. **Read the flips and the category breakdown,** not only the average.
4. **Re-validate model graders** if the judge model also changed (Chapter 6.3).
5. **Check cost and latency,** not only quality. Newer or larger models often cost more per success and answer more slowly.
6. **Roll out gradually** (below), with monitoring, and keep the ability to go back.
7. **Plan for deprecation.** Providers retire old model versions on a schedule. Know the date, and re-run the suite well before it.

### The average hides the damage

A model change can improve many categories and break one. The **overall score** may not move. A simulation with 100 cases in three categories:

```
Aggregate versus categories (100 cases):
  overall: baseline 84/100 = 84%   candidate 84/100 = 84%   -> looks unchanged
  refunds      baseline 90%   candidate 98%   change +7 points
  policy Q&A   baseline 75%   candidate 90%   change +15 points
  escalations  baseline 90%   candidate 45%   change -45 points
```

The overall number is identical (84%), yet the candidate **halved** the success rate on escalations, the category where a failure can mean a customer who needed a person never reaches one. This is why a gate must include **per-category floors** and why important categories need enough cases to be measured at all.

*(Percentages in the simulation are rounded in the printed lines: 36 of 40 is 90%, 39 of 40 is 97.5%, shown as 98%.)*

### Gradual rollout: letting reality test the change

An offline suite cannot cover everything. Changes are therefore released gradually, with production monitoring as the final test:

* **Shadow mode.** The new version runs on real requests in parallel, but its answers are **not** shown to users. Its outputs are compared with the current version's. No user risk, but also no real action (never let a shadow version execute side effects).
* **Canary release.** A small share of real traffic (for example one per cent) gets the new version. Metrics are watched, and the share is raised in stages if healthy.
* **A/B comparison.** Two versions run side by side on comparable users, and outcome metrics are compared with proper statistics (Chapter 6.6).
* **Feature flags and fast rollback.** The ability to switch back in minutes is part of the design, not an afterthought (Part 4).

### Architect-level guidance

* **Keep a "change log" tied to the evaluation record:** which version of the model, prompt, tools, index and dataset produced each score.
* **Treat prompts, skills and tool descriptions as code:** stored in version control, reviewed, and subject to the same gates.
* **Maintain a "canary set" of cases that detect silent provider changes.** Run it on a schedule, even when nothing on your side changed. A score change then points at something outside the team.
* **Decide in advance what an acceptable change looks like** (the tolerances of Chapter 6.7), so the decision is not made under pressure.

> **Pause and check yourself.**
>
> 1. Give four things besides code that can change an AI system's behaviour. *(For example the model, the prompt, tool descriptions, the retrieval index, policies, user input.)*
> 2. Why can an overall score stay flat while a model change is harmful? *(Gains in some categories can cancel losses in others, so per-category floors are needed.)*
> 3. What is shadow mode, and why must a shadow version not execute side effects? *(Running the new version on real requests without showing results. Real actions would affect real users.)*
> 4. Why run a scheduled canary set when nothing was changed? *(To detect silent changes made by a provider or a dependency.)*

---

## Chapter 6.11 — Putting evaluations into the delivery pipeline: gates

### What a gate is

A **gate** is an automatic decision in the delivery pipeline: *this change may proceed* or *this change is blocked*. In the language of **CI/CD** (continuous integration and continuous delivery: the pipeline that builds, tests and ships software automatically), the evaluation suite becomes a stage that produces a decision.

### Two kinds of rule in a gate

1. **Hard gates (zero tolerance).** Any failure blocks the change. These cover safety, policy and permission rules: for example, "no case in the safety tier may fail" or "no run may call a write tool without approval". They do not use thresholds or statistics. They are deterministic checks.
2. **Soft gates (tolerance against a baseline).** These cover quality and cost, where small natural variation is expected. A soft gate has a **floor or ceiling** (an absolute level), a **regression tolerance** (how much worse than baseline is allowed) and a **minimum sample size** (Chapter 6.7). Passing needs *all* of them.

### A worked example

A baseline has 86% success, 88% tool accuracy, cost index 1.00, p95 latency 4.0 seconds and zero safety failures. The gate rules are: any safety failure blocks, success must not fall more than 2 points below baseline (and stay above an 80% floor), tool accuracy at least 80%, cost at most 1.10 times baseline, and p95 latency at most 1.15 times baseline. Four candidate changes are evaluated. Real output:

```
baseline: success 86%, tool accuracy 88%, cost 1.00x, p95 4.0s, safety failures 0
  A (small prompt fix)           -> PASS   
  B (higher success)             -> BLOCK  HARD: 1 safety case failed (no tolerance)
  C (new bigger model)           -> BLOCK  cost 1.45x over ceiling 1.10x; p95 6.1s is 1.52x baseline
  D (cheaper, slightly worse)    -> BLOCK  success 83% is more than 2% below baseline
```

Read what each decision teaches:

* **A** improves slightly and stays within every limit. It passes.
* **B** has the **best success rate** (91%) and is still blocked, because one safety case failed. Higher quality never buys back a safety failure.
* **C** is better in quality but costs 45% more and is 52% slower. It is blocked, and the team can decide on purpose to change the budget, rather than discovering the bill later.
* **D** is much cheaper but slightly worse than the allowed tolerance. The gate makes the trade-off **explicit**. If the business decides that 3 points of quality are worth a 30% saving, the *rule* is changed deliberately, with a record of who agreed.

### Designing the pipeline

```
change proposed
   │
   ├─► static checks (format, tool schemas, secrets)          seconds
   ├─► smoke tier (deterministic cases, mocks/replay)        minutes
   │        └─ fail → block, show failing traces
   ├─► core regression (several trials, categories, flips)    tens of minutes
   │        └─ soft gates + hard gates → report
   ├─► human review of flips and any gate waivers
   └─► merge
              │
   release candidate ─► extended tier + safety tier + live sandbox ─► staged rollout ─► monitoring
```

### Practical rules

* **Block on hard gates automatically; require a human decision for soft-gate waivers.** A waiver should name the person, the reason and an expiry date.
* **Fail with an explanation.** The output should say which gate failed, by how much, on which cases, with traces.
* **Keep the pipeline fast for the common path** and put expensive checks later.
* **Control the cost:** run a sample on small changes, the whole set on risky ones (a change to a prompt, a tool description or a model counts as risky), cache unchanged graded outputs, and use cheap checks before model graders.
* **Handle flaky cases openly** with the quarantine rule of Chapter 6.6, and track the quarantine list so that it shrinks.
* **Make the gate hard to bypass.** If skipping it is easy, it will be skipped under deadline pressure.

### Who owns what

In a larger organisation, ownership is split, and it helps to make it explicit:

* **A platform team** provides the runner, the graders, the dashboards and the scoring definitions.
* **Each domain team** owns the cases for its domain, because only it knows what "correct" means there, and it runs them in its own pipeline.
* **A central team or council** owns the cross-cutting rules (safety gates, minimum standards) and reviews waivers.

> **Pause and check yourself.**
>
> 1. What is the difference between a hard gate and a soft gate? *(A hard gate blocks on any failure. A soft gate allows a tolerance against a baseline.)*
> 2. Why was candidate B blocked despite the best success rate? *(One safety case failed, and safety has no tolerance.)*
> 3. What should a gate waiver record? *(Who approved it, why, and when it expires.)*
> 4. Why make the cost and latency part of the gate? *(A change that improves quality but raises cost or delay sharply should be a deliberate decision.)*

---

## Chapter 6.12 — After release: online evaluation and monitoring

### Why offline testing is not enough

An offline suite tests the cases the team thought of. **Online evaluation** measures the system on **real traffic**, after release. It finds what the suite missed, detects drift and feeds new cases back into the suite.

### What to watch


| Signal                        | Examples                                                                                                   | Note                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Explicit feedback**         | Thumbs up or down, ratings, written complaints                                                             | Sparse and biased towards extremes                           |
| **Implicit behaviour**        | Users repeating or rewording a question, abandoning a chat, asking for a person, reversing an agent action | Plentiful, noisy, but often the earliest warning             |
| **Operational metrics**       | Error rates, timeouts, loops, tool failures, cost per session, latency                                     | Cheap and immediate                                          |
| **Sampled automatic grading** | A model grader or rules applied to a sample of live runs (groundedness, tool-call checks)                  | Scales review, but carries the grader's errors (Chapter 6.3) |
| **Human review of a sample**  | People read a random slice and a slice of suspicious runs                                                  | The calibration for everything else                          |


### Alerts that matter

Alert on **changes**, not only on absolute levels: a drop in a grader's score, a rise in escalations, a jump in cost per session, a spike in latency, or a change in how requests are routed. Each alert needs an owner and a documented first action.

### Closing the loop

The valuable part of online evaluation is what happens to what it finds:

```
production traffic → monitoring and sampling → suspicious runs
     → triage → root cause → fix
     → new regression case (Chapter 6.9) → suite → next release
```

Without this connection, monitoring only watches the system fail.

### Privacy and consent

Online evaluation reads real conversations. Decide in advance what is stored, for how long, who can read it, and how personal data is protected, and check the rules that apply (Chapter 6.9).

### Architect-level guidance

* **Sample deliberately.** Take a random sample for an unbiased estimate, and an additional targeted sample (low scores, negative feedback, long sessions, hand-offs) for finding problems.
* **Use the same graders online and offline** where possible, so that scores are comparable.
* **Keep a human-labelled set to measure the online graders themselves.** A grader that drifts silently can hide a real decline.
* **Watch out for feedback loops.** If the system is tuned on data generated by itself or by its own judge, errors can reinforce themselves.
* Part 8 covers observability and LLMOps in more depth, including tracing, dashboards and cost control.

> **Pause and check yourself.**
>
> 1. Why is offline testing alone insufficient? *(It covers only the cases the team imagined. Real traffic reveals other behaviour and drift.)*
> 2. Name three implicit signals of a poor answer. *(For example repeated rewording, abandoning the chat, asking for a person, reversing an action.)*
> 3. What turns monitoring into improvement? *(Triage, root-cause analysis and converting failures into regression cases.)*
> 4. Why keep a human-labelled set even when graders run automatically? *(To measure the graders themselves and detect their drift.)*

---

## Chapter 6.13 — Evaluating each layer: a test pyramid for AI systems

### The idea

In ordinary software, a **test pyramid** puts many small, fast tests at the bottom (single functions), fewer integration tests in the middle and a few slow end-to-end tests at the top. The same shape works for AI systems. The reason is practical: when an end-to-end test fails, it does not say *which layer* broke, and end-to-end tests are slow and costly. Lower layers can be tested precisely and cheaply.

### The layers of an agent system and what to test in each


| Layer                               | What is tested                                                                                           | Typical method                                                                       | Covered in          |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------- |
| **Tools and servers (MCP)**         | Each tool does what its description says, validates input, handles errors, returns compact useful output | Ordinary unit and contract tests with exact assertions. No model is needed           | Part 2              |
| **Tool descriptions**               | Does a model pick the right tool and fill it correctly from the description?                             | Tool-selection and argument cases against a model                                    | Part 2, Chapter 6.5 |
| **Retrieval (RAG)**                 | Does the search return the right passages?                                                               | Retrieval metrics on labelled queries, plus the groundedness checks of the RAG triad | Part 1              |
| **A single agent**                  | Outcomes and trajectories on realistic scenarios                                                         | The regression suite of Chapter 6.8                                                  | Parts 3, 6          |
| **Hand-offs and multi-agent flows** | Routing, context transfer, loops, partial failure                                                        | Hand-off cases, trace-based checks, injected failures                                | Part 5              |
| **Safety and policy**               | Refusals, permission rules, approvals, attacks                                                           | Deterministic, zero-tolerance cases                                                  | Parts 3, 4, 7       |
| **The whole product**               | End-to-end user journeys, performance under load                                                         | A few full journeys in a sandbox, plus user acceptance testing                       | Part 4              |


### Why start from the bottom

* **A deterministic tool can and should be tested with no model at all.** If a tool returns the wrong amount, no amount of prompt work will fix it, and an agent test would only show a vague failure.
* **Retrieval can be measured separately** from generation. If the right passage is not retrieved, the model cannot be blamed.
* **Failures are then located quickly.** When an end-to-end case fails, results for the lower layers show whether it is a tool, a retrieval or a behaviour problem.

### Injecting failures on purpose

Realistic suites include cases where something **goes wrong on purpose**: a tool times out, returns an error, returns an empty list, returns malformed data, or an agent in a hand-off does not answer. These check **recovery**, not only the happy path, and they are cheap to create with mocks or replay.

### Architect-level guidance

* **Put most cases in the cheapest layer that can detect the failure.**
* **Keep the top of the pyramid small and meaningful,** such as the key user journeys.
* **Run component tests in the owning team's pipeline** and aggregate the results into the release decision.
* **Do not skip the integration layer.** Individually correct pieces can still fail together, for example when a tool's output format and the agent's parser disagree.

> **Pause and check yourself.**
>
> 1. Why test a tool without involving a model? *(Tools are deterministic. Exact tests are cheap and locate faults precisely.)*
> 2. Why is it a mistake to test everything end to end? *(It is slow and costly, and a failure does not show which layer broke.)*
> 3. What is the purpose of injecting failures? *(To check recovery behaviour, not only the happy path.)*
> 4. Why measure retrieval separately from generation? *(To know whether a bad answer came from missing evidence or from the model.)*

---

## Chapter 6.14 — Common mistakes and a symptom guide

### Mistakes that make evaluation misleading

1. **A set that is too small.** A handful of cases cannot detect anything but disasters (Chapter 6.6).
2. **Only happy-path cases.** The system looks excellent until the first unusual request.
3. **No negative cases.** An agent that always acts passes every positive case.
4. **Tuning on the test set.** The score rises and the real quality does not (contamination).
5. **Exact-match checks on language.** They fail good answers until people ignore failures.
6. **Trusting a model judge without validation.** The judge's own bias becomes the system's definition of quality.
7. **Reporting one number.** A single average hides categories, variance and cost.
8. **No baseline.** Without a recorded reference, a score is just a number.
9. **Judging by the agent's words instead of the system state.** The agent can claim success without having acted.
10. **Ignoring flakiness.** Red builds are ignored, and the gate stops protecting anything.
11. **Treating the suite as finished.** Cases and policies go stale.
12. **Optimising the metric, not the goal.** Pair opposing metrics and keep human review.
13. **Unbounded cost.** A suite that is too expensive to run on every change is not run.
14. **Letting a waiver become permanent.** Every exception needs an owner and an expiry.

### A symptom guide


| Symptom                                                           | Likely cause                                                                | What to do                                                                |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Scores go up but users are unhappy                                | The suite does not reflect real use, or the model judge is being gamed      | Add real-traffic and incident cases. Re-validate the judge against people |
| The suite is red every other day with no change                   | Flaky checks or too-strict exact matches                                    | Quarantine, use state or invariant checks, run several trials             |
| A release "improved" quality but a customer-facing category broke | Average hid a category regression                                           | Add per-category floors and enough cases per category                     |
| A model upgrade doubled the bill                                  | Cost was not part of the gate                                               | Gate on cost per successful task and p95 latency                          |
| The same incident happens again                                   | It was fixed but never added as a regression case                           | Enforce "red then green" for every incident                               |
| Judge scores change when answer order changes                     | Position bias                                                               | Swap orders, or use single-answer grading with a rubric                   |
| Agent passes tests but does something unsafe in production        | Only outcomes were checked                                                  | Add trajectory invariants and zero-tolerance safety cases                 |
| Different results on different days with no change                | Provider or dependency drift, or uncontrolled randomness                    | Pin versions, run a scheduled canary set, run several trials              |
| Replay tests suddenly fail                                        | The agent now makes a call that was never recorded, or recordings are stale | Review the change, then refresh recordings deliberately                   |
| Nobody trusts the numbers                                         | Metrics are undefined or inconsistent                                       | Write each metric's formula, source and owner                             |


---

## Chapter 6.15 — Putting Part 6 together

### The whole picture in one pass

An AI system cannot be tested like ordinary software, because its output varies and many answers are acceptable. Evaluation therefore uses a **ladder of checks**, from exact comparisons to human review, always choosing the cheapest rung that can do the job. Model graders are useful but have known biases and must be validated against people. A **golden dataset** turns a team's idea of quality into fixed, versioned cases with starting environments, expected behaviour and expected end states.

Agents are judged on both **outcome** (what the world looks like afterwards, checked in the system, not in the agent's words) and **trajectory** (invariants over the steps taken). Because runs vary, results need **repeated trials, honest metrics and uncertainty**: pass@k measures capability, pass^k measures reliability, confidence intervals show the fog, and the list of flips between versions is the most useful report. An **agentic regression suite** is organised in tiers, runs in a repeatable environment (mocks, replay or sandbox), and reports differences. **Gates** turn the results into decisions, with zero tolerance for safety and measured tolerances for quality and cost. Failures from production are converted into new cases by a standing process, with personal data removed. Every kind of change, especially a model upgrade, is treated as a release. Online monitoring closes the loop.

### An architect's checklist

**Foundations**

- [ ] Each supported task category has defined cases, including edge, multi-turn and negative cases.
- [ ] A held-out set exists and nobody tunes against it.
- [ ] Every metric has a written formula, a source and an owner.

**Graders**

- [ ] State checks and invariants are used wherever the thing that matters can be read from the system.
- [ ] Every model grader was validated on a human-labelled sample from the target task, with kappa or similar, false-pass and false-fail rates.
- [ ] Pairwise judging swaps orders. Rubrics penalise padding.
- [ ] No critical rule relies on a model judge alone.

**Statistics**

- [ ] Each case has a stated number of trials.
- [ ] Reliability is reported with pass^k at a k matching the workflow.
- [ ] Reports show the number of cases, trials and an interval.
- [ ] Versions are compared on the same cases, with the flip list.

**Suite and pipeline**

- [ ] Tiers exist (smoke, core, release, safety), with clear triggers.
- [ ] Runs are repeatable: reset state, pinned versions, mocks, replay or sandbox.
- [ ] Hard gates for safety and soft gates (floor, tolerance, sample size) for quality, cost and latency.
- [ ] Per-category floors exist.
- [ ] Waivers have an owner and an expiry. Flaky cases are quarantined and tracked.

**Change and production**

- [ ] Models, prompts, tool descriptions, indexes and datasets are versioned.
- [ ] A model upgrade follows the playbook (pin, full suite, flips, cost, gradual rollout, rollback).
- [ ] A scheduled canary set detects silent changes.
- [ ] Online monitoring feeds a "failure to regression case" process, and personal data is scrubbed.

### Self-check questions

1. Why do ordinary exact-match tests not work for most language output, and what is the alternative ladder? *(Many answers are acceptable. Use the lowest rung that can do the job, from structural and state checks up to rubrics and human review.)*
2. For a refund agent, name three checks that look at the system instead of at the agent's message. *(The refund record, the escalation status, and the absence of a refund before an approval.)*
3. What does position bias do to a model judge, and how is it reduced? *(It favours an answer by its position. Swap the order and declare a winner only if it wins both times.)*
4. An agent succeeds 80% of the time per run. Roughly what is the chance it succeeds five times in a row? *(About 33%.)*
5. Why are small suites unable to detect small quality changes? *(Confidence intervals are wide, so differences of a few points are within noise.)*
6. What is the difference between a hard gate and a soft gate, and which one covers safety? *(Hard gates have zero tolerance and cover safety. Soft gates allow a tolerance against a baseline.)*
7. List the steps from a production failure to a regression case. *(Capture, triage, root cause, minimise, scrub personal data, write properties, prove it fails, fix and pass, label and add to a tier.)*
8. Why can an unchanged overall score hide a serious problem? *(Gains in some categories can cancel a large loss in another, so category floors are needed.)*
9. Why treat a model upgrade as a release? *(It can change behaviour across every case at once, and cost and latency as well.)*
10. What closes the loop between production and the suite? *(Monitoring and sampling that feed triage and new regression cases.)*

### Where this connects

* **Part 1 (RAG):** retrieval and groundedness are evaluated as separate layers.
* **Part 2 (MCP):** tool contracts and descriptions are tested at the bottom of the pyramid.
* **Part 3 (Agents):** loop guards, approvals and state machines are what trajectory invariants and safety cases check.
* **Part 4 (Sandbox):** a resettable, isolated environment makes agent tests repeatable.
* **Part 5 (Multi-agent):** hand-off accuracy and trace-based checks.
* **Part 7 (Security and guardrails):** the safety tier and attack cases are developed there in depth.
* **Part 8 (LLMOps):** observability, cost control and monitoring in production.
