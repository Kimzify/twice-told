# What we compared, and why we chose what we chose

**Twice Told** takes a personal story in any language and finds the most similar scenes in 148 classic books (30,937 scenes). Comparisons 1 to 9 were made with the first 20 novels (5,869 scenes, 3.1 million words); numbers 10 to 13 show what the next 128 changed. This page lists every place where we tried more than one option.

Last updated: 24 December 2026.

## Summary

| # | Question | Options tried | Chosen | Main reason |
|---|---|---|---|---|
| 1 | Which model splits chapters into scenes? | Gemini 3.1 Pro, 3.8 Flash, 3.5 Flash-Lite | **3.8 Flash** | Close to Pro's cuts at a third of the price |
| 2 | Is meaning-based search better than word search? | BM25, embeddings | **Embeddings** | Right scene in the first 30: 87% against 20% |
| 3 | Which embedding model? | Gemini Embedding 001, Gemini Embedding 2 | **Embedding 2** | Puts the right scene higher |
| 4 | How many dimensions? | 3072, 1536, 768, 256 | **1536** | Half the storage, about the same quality |
| 5 | Exact search or an index? | Exact, HNSW with several settings | **Exact** | Just as fast at our size, and misses nothing |
| 6 | Which instruction for the embedding model? | Six versions | **Version F** | Right scene in the first 30: from 87% to 97% |
| 7 | Which model reranks the 30 scenes? | No reranking, Gemini 3.8 Flash, 3.5 Flash-Lite | **3.8 Flash** | Right scene among the 3 shown: from 58% to 80% (short stories not written by Gemini) |
| 8 | How many scenes does the reranker read? | 10, 20, 30 | **20** | About the same quality as 30, for a third less money |
| 9 | Should we also search by story cards? | Text, cards, both | **Both** | Short Persian stories: right scene among the 3 shown from 73% to 87% |

**The cheapest improvement:** changing one sentence of instruction (number 6) helped about as much as changing the embedding model (number 3). Reranking (number 7) helped the most in our tests, but it costs about 1.3 cents and 7 seconds per search.

## How we measured

- **Test stories:** 30 scenes were picked from the novels. Gemini rewrote each one as a modern personal story, in English and in Persian, with different people, places and objects. So we know the right answer for each story. These are only the languages of the tests: the program is not made for one language (see "A small check: other languages").
- **Second test:** 30 other scenes, with stories written by Claude instead of Gemini, in a long version (about 90 words) and a short one (about 20 words). See "The second test" below.
- **Search:** every story is compared with all scenes.
- **Recall@k:** how often the right scene is among the first k results.
- **MRR:** how high the right scene is. 1 means always first, 0.5 means always second.

## 1. Splitting chapters into scenes

Tested on *The Great Gatsby*, with the same prompt for each model.

| | 3.1 Pro | 3.8 Flash | 3.5 Flash-Lite |
|---|---|---|---|
| Scenes found | 81 | 91 | 58 |
| Finds Pro's cuts* | – | 66 of 72 (92%) | 45 of 72 (63%) |
| Cost for this book | $0.21 | $0.07 | $0.03 |

*A cut counts if it is at most 2 paragraphs away. The start of a chapter is not counted, because every model has it.

**Chosen: 3.8 Flash.** Flash-Lite missed over a third of Pro's cuts. All 20 books cost $4.14.

**Limit:** Pro is our reference, not a proven correct answer.

## 2. Word search or meaning search

| English stories | Recall@1 | Recall@10 | Recall@30 | MRR |
|---|---|---|---|---|
| BM25 (word search) | 13% | 20% | 20% | 0.15 |
| Gemini Embedding 2 | 47% | 83% | 87% | 0.57 |

**Chosen: embeddings.** This also shows that the test stories don't simply repeat words from the books.

## 3. Embedding model

Both with 1536 dimensions and Google's standard search instruction.

| | Language | Recall@1 | Recall@10 | Recall@30 | MRR |
|---|---|---|---|---|---|
| **Embedding 2** | English | 47% | 83% | 87% | 0.57 |
| Embedding 001 | English | 20% | 70% | 83% | 0.39 |
| **Embedding 2** | Persian | 50% | 80% | 87% | 0.58 |
| Embedding 001 | Persian | 33% | 80% | 87% | 0.51 |

| | Embedding 2 | Embedding 001 |
|---|---|---|
| Price per 1M tokens | $0.20 | $0.15 |
| Longest text | 8,192 tokens | 2,048 tokens (cut 4 of our scenes) |

**Chosen: Embedding 2.** Its MRR is 0.13 higher on average (95% range: 0.02 to 0.25). Stories in another language are compared directly with the English scenes, without translation.

**Not measured yet:** the local models bge-m3 and Qwen3-Embedding-0.6B. A short speed test suggested about 25 and 40 minutes for all scenes on an Apple M4, so they wait for a stronger computer. The code is ready in `local_models.py`.

## 4. Number of dimensions

Gemini Embedding 2, standard instruction, English / Persian:

| Dimensions | Recall@30 | MRR | Size of all vectors |
|---|---|---|---|
| 3072 | 87% / 87% | 0.56 / 0.58 | 72 MB |
| **1536** | 87% / 87% | 0.57 / 0.58 | 36 MB |
| 768 | 83% / 87% | 0.50 / 0.56 | 18 MB |
| 256 | 80% / 70% | 0.43 / 0.35 | 6 MB |

**Chosen: 1536.** With the new instruction from number 6 we checked again: 1536 and 3072 are still about equal.

## 5. Exact search or HNSW index

In the Qdrant vector database, measured with the standard instruction. HNSW is faster on large collections because it checks only some of the scenes.

| | Found of the true first 30 | Right scene in the first 30 |
|---|---|---|
| **Exact search** | 100% | 87% |
| HNSW, common settings (m=16, ef=128) | 87% | 78% |
| HNSW, stronger (m=32, ef=256) | 99% | 87% |

All of them took about 1 to 2 milliseconds.

**Chosen: exact search.** With 5,869 scenes an index saves no time. With far more scenes, the stronger HNSW settings are the ones to try.

## 6. Instruction for the embedding model

**What made us look:** on a map of the vectors, every book was its own island. 99.4% of a scene's 10 nearest scenes came from the same book. So we asked the model to ignore names, places, objects, time period and style, and to look at what happens between people, what they feel and how it ends.

Six versions were tried on 600 scenes. The best ones were then measured on all scenes, English / Persian:

| | Recall@1 | Recall@10 | Recall@30 | MRR |
|---|---|---|---|---|
| A. Google's standard instruction | 47% / 50% | 83% / 80% | 87% / 87% | 0.57 / 0.58 |
| B. New instruction for the story only | 50% / 53% | 83% / 73% | 90% / 87% | 0.61 / 0.61 |
| D. Same new instruction for both | 63% / 70% | 87% / 90% | 93% / 93% | 0.71 / 0.75 |
| **F. One for stories, one for scenes** | 60% / 63% | 90% / 90% | **97% / 97%** | 0.71 / 0.72 |

**Chosen: F.** Its MRR is 0.14 higher than A (95% range: 0.04 to 0.24). D and F are too close to call. F was chosen because the next step, reranking, only sees the first 30.

**A surprise:** the islands are still there (98.3%), but the search is much better. The version that broke up the islands most was worse at finding the right scene. So a nice-looking map is not a measure of good search.

The exact instructions are in [trial/embedding-instructions.md](trial/embedding-instructions.md).

## 7. Reranking

A model reads the story together with the 30 scenes from the search. It picks the 10 best, gives each a grade from 0 to 3 and writes a one-sentence reason. Both models got the same prompt and the same scenes, in a shuffled order, so that they couldn't see what the search thought.

A person sees 3 scenes: only grades 2 and 3, and at most one from each book.

| English / Persian | Right scene first | In the first 3 | MRR | Among the 3 shown |
|---|---|---|---|---|
| Search only | 60% / 63% | 80% / 77% | 0.71 / 0.72 | 70% / 70% |
| **3.8 Flash** | 97% / 97% | 97% / 97% | 0.97 / 0.97 | 97% / 97% |
| 3.5 Flash-Lite | 40% / 47% | 57% / 60% | 0.52 / 0.57 | 47% / 50% |

| | 3.8 Flash | 3.5 Flash-Lite |
|---|---|---|
| Time per search (median) | 7.9 seconds | 2.7 seconds |
| Cost per search | $0.021 | $0.009 |
| Reasons in Persian for Persian stories | 30 of 30 | 2 of 30 |

**Chosen: 3.8 Flash.** It put the right scene first every time the search had found it. Flash-Lite made the results worse than no reranking: its MRR is 0.17 lower than search only (95% range: 0.04 to 0.30 lower).

**The big limit: 3.8 Flash also wrote these test stories,** so it may recognise its own way of seeing a scene. The second test below checks this with stories from another author.

## 8. How many scenes the reranker reads

Reading the scenes is 90% of the price. In the first test:

| Scenes sent | Right scene is among them | Cost per search |
|---|---|---|
| 30 | 97% | 2.1 cents |
| **20** | 97% | about 1.4 cents |
| 10 | 90% | about 0.8 cents |

**Chosen: 20.** The second test below compares 20 with 30 after reranking.

## First check with a real person

Three real stories in Persian were searched, and their writer chose the best of the first 5 results:

| Story | Place of the chosen scene | Was it a real match? |
|---|---|---|
| 1 | 2 | Not sure, only the closest |
| 2 | 1 | Yes |
| 3 | 2 | Yes |

The search finds good scenes but doesn't always put the best one first. That is why we added reranking.

The same three stories after reranking:

| Story | Place in the search | 3.8 Flash | 3.5 Flash-Lite |
|---|---|---|---|
| 1 | 2 | 1 | 1 |
| 2 | 1 | 1 | 11 |
| 3 | 2 | 7 | 3 |

For story 3, 3.8 Flash put a scene from *Jane Eyre* first and no longer showed the scene the writer chose. The writer had only seen the first 5 results, before reranking. With 20 scenes the places are 1, 1 and 6.

## Chosen without a test

| Choice | Other options | Reason |
|---|---|---|
| Search by scene | Chapter, sentence | A scene holds one event. A chapter mixes many, and a sentence has no context |
| Qdrant | pgvector, Chroma, LanceDB | Filters, HNSW and combined word and meaning search in one tool |

## The second test: stories that Gemini did not write

The first test had a weak point: 3.8 Flash wrote the stories that it later had to match. So Claude wrote new ones for 30 other scenes, picked at random. The first 30 scenes with an experience that someone could have today were used, before any search was run.

**Does the instruction (number 6) still help?** Yes, clearly. English / Persian, 1536 dimensions:

| | Right scene first | In the first 10 | In the first 30 | MRR |
|---|---|---|---|---|
| Long stories, A (Google's instruction) | 60% / 53% | 90% / 83% | 97% / 93% | 0.69 / 0.63 |
| **Long stories, F (ours)** | 97% / 83% | 100% / 100% | 100% / 100% | 0.98 / 0.90 |
| Short stories, A | 27% / 30% | 70% / 57% | 77% / 67% | 0.41 / 0.40 |
| **Short stories, F** | 47% / 40% | 90% / 77% | 93% / 80% | 0.60 / 0.51 |

F is better than A by 0.28 in MRR for long stories (95% range: 0.17 to 0.40) and by 0.15 for short ones (0.05 to 0.24).

The long stories were too easy, because they follow the scene step by step. The short ones were added after we saw that. They are closer to what people really type.

**Does reranking (number 7) still help, and are 20 scenes enough (number 8)?** Short stories, English / Persian:

| | Right scene first | In the first 3 | MRR | Among the 3 shown | Cost per search |
|---|---|---|---|---|---|
| Search only | 47% / 40% | 70% / 53% | 0.60 / 0.51 | 63% / 53% | – |
| **3.8 Flash, 20 scenes** | 87% / 73% | 93% / 77% | 0.90 / 0.75 | 87% / 73% | 1.3 cents |
| 3.8 Flash, 30 scenes | 90% / 77% | 93% / 80% | 0.92 / 0.78 | 90% / 77% | 1.9 cents |

- Reranking with 20 scenes raises MRR by 0.27 (95% range: 0.18 to 0.38). So the gain is real, but 97% was too good.
- 20 and 30 are too close to call (MRR difference 0.03, range from 0.08 worse to 0.01 better). We keep 20.
- The limit is now the search, not the reranker. In 51 of 60 cases the right scene was among the 20, and the reranker put it first in 48 of those.
- Persian is weaker than English when the story is very short.
- Half of the answers took 7 seconds or less, but the slowest took 62.

**Does it say "nothing fits" when it should?** In 15 of 20 searches with everyday stories (a mute microphone, a cancelled flight). The other 5 got scenes with grade 2. Some of them are fair: for someone proud of a first 10 km run, it found Levin mowing until he is exhausted in *Anna Karenina*.

## 9. Story cards

A card is written by 3.8 Flash and says in plain English what each important person in a scene goes through, without names or places. "Both" mixes the order by text and the order by card with RRF: a scene gets 1 / (60 + its place) from each list.

All 5,869 scenes, English / Persian. The reranker reads the first 20, so that column matters most:

| | | In the first 3 | In the first 10 | In the first 20 | MRR |
|---|---|---|---|---|---|
| Stories by Gemini | Text (now) | 80% / 77% | 90% / 90% | 97% / 97% | 0.71 / 0.72 |
| | Card | 83% / 80% | 90% / 87% | 90% / 97% | 0.76 / 0.73 |
| | **Both** | 87% / 93% | 93% / 97% | 97% / 97% | 0.83 / 0.83 |
| Long stories by Claude | Text (now) | 100% / 97% | 100% / 100% | 100% / 100% | 0.98 / 0.90 |
| | Card | 97% / 97% | 97% / 97% | 97% / 97% | 0.94 / 0.92 |
| | **Both** | 97% / 97% | 100% / 100% | 100% / 100% | 0.97 / 0.95 |
| Short stories by Claude | Text (now) | 70% / 53% | 90% / 77% | 93% / 77% | 0.60 / 0.51 |
| | Card | 67% / 67% | 87% / 83% | 93% / 90% | 0.72 / 0.66 |
| | **Both** | 90% / 73% | 93% / 87% | 93% / 90% | 0.80 / 0.65 |

- **Both is better than text for short stories:** MRR is 0.17 higher (95% range: 0.08 to 0.26).
- **In the first 20**, the gain is all in short Persian stories. Everywhere else it was already high and stays the same.
- **A card can't replace the text.** It only holds what the model thought was important.
- **Cost:** about $6.30 for all cards, once. 69 scenes have an empty card because nothing personal happens in them, and one scene in *Crime and Punishment* was blocked by Google's safety filter. Those are still found by their text.

A first trial with 660 scenes pointed the same way, and was the reason to make all the cards.

### The whole path with cards

The 30 short stories by Claude, English / Persian. 3.8 Flash reads 20 scenes:

| Search by | Right scene first | In the first 3 | MRR | Among the 3 shown | Cost per search |
|---|---|---|---|---|---|
| Text | 87% / 73% | 93% / 77% | 0.90 / 0.75 | 87% / 73% | 1.3 cents |
| **Both** | 87% / 87% | 93% / 90% | 0.90 / 0.88 | 87% / 87% | 1.3 cents |

- **Persian stories now do as well as English ones** on this test. MRR over both languages is 0.07 higher (95% range: 0.02 to 0.13). English did not change.
- In 55 of 60 cases the right scene was among the 20 (51 before).
- Cards add no cost or noticeable time to a search, because they are made once, in advance.
- Text and card vectors are in the same Qdrant collection, and Qdrant merges the two lists.

## 10. From 20 to 40 books

All comparisons above used 20 books (5,869 scenes). Now there are 40 (10,116 scenes). The same test stories, searched by text and cards together, English / Persian:

| | Books | Right scene first | In the first 20 | MRR |
|---|---|---|---|---|
| Stories by Gemini | 20 | 77% / 73% | 97% / 97% | 0.83 / 0.83 |
| | 40 | 70% / 63% | 93% / 97% | 0.78 / 0.74 |
| Long stories by Claude | 20 | 97% / 93% | 100% / 100% | 0.97 / 0.95 |
| | 40 | 97% / 90% | 100% / 100% | 0.97 / 0.94 |
| Short stories by Claude | 20 | 70% / 53% | 93% / 90% | 0.80 / 0.65 |
| | 40 | 67% / 43% | 93% / 87% | 0.76 / 0.57 |

- **The reranker still gets almost all the right scenes:** 171 of 180 are in the first 20, against 173 before.
- **They come a little lower in the list,** because there are more similar scenes. Part of this may not be a real loss: the test accepts one scene only, and a new book may hold one that fits as well.
- **Cards matter more now.** By text alone, 164 of 180 are in the first 20.
- **Not measured yet:** test stories written from the new books. Six stories made up for themes of the new books each got the intended novel first, but those were written with the novels in mind.
- **Cost of the 20 new books:** $2.98 for scenes, $4.51 for cards and about $0.70 for vectors.

### The whole path on 40 books

The 30 short stories by Claude, English / Persian, searched by text and cards. 3.8 Flash reads 20 scenes:

| Books | Right scene first | In the first 3 | MRR | Among the 3 shown | Cost per search |
|---|---|---|---|---|---|
| 20 | 87% / 87% | 93% / 90% | 0.90 / 0.88 | 87% / 87% | 1.3 cents |
| 40 | 90% / 83% | 93% / 87% | 0.92 / 0.85 | 90% / 83% | 1.3 cents |

- **Twice as many books did not make the results worse.** Each change is one story out of 30, which is too small to mean anything.
- **The reranker repairs the lower places of the search:** the search alone put the right scene first in 67% / 43% of cases.
- **The limit is still the search.** In 6 of 60 cases the right scene was not among the 20. When it was, the reranker put it first in 52 of 54.
- **The new books are used:** 23 of 60 searches showed at least one scene from them, although every right scene is in the first 20 books.
- Half of the answers took 8 seconds or less, the slowest 27.

## 11. From 40 to 60 books

On 19 December 2026 another 20 novels were added, so there are 14,062 scenes. The same test stories, searched by text and cards together, before reranking, English / Persian:

| | Books | Right scene first | In the first 20 | MRR |
|---|---|---|---|---|
| Stories by Gemini | 40 | 70% / 63% | 93% / 97% | 0.78 / 0.74 |
| | 60 | 63% / 63% | 90% / 97% | 0.73 / 0.72 |
| Long stories by Claude | 40 | 97% / 90% | 100% / 100% | 0.97 / 0.94 |
| | 60 | 97% / 90% | 100% / 100% | 0.97 / 0.94 |
| Short stories by Claude | 40 | 67% / 43% | 93% / 87% | 0.76 / 0.57 |
| | 60 | 63% / 43% | 93% / 87% | 0.74 / 0.57 |

- **The reranker still gets almost all the right scenes:** 170 of 180 are in the first 20 (171 with 40 books, 173 with 20). By text alone it is 162.
- **Exact search is still fast enough:** about 9 milliseconds for a search by text and cards, so we still don't need an index.
- **The new books are found for their themes.** For seven made-up stories, a new book was first in six: gambling, ageing, illness after a birth, matchmaking, being alone abroad, and racism. A false accusation found *Crime and Punishment* and *Silas Marner* first. These stories were written with the novels in mind, so this only shows that the books can be found.
- **Not measured yet:** the whole path with the reranker on 60 books.
- **Cost of the 20 new books:** $2.79 for scenes, $4.18 for cards and about $0.70 for vectors.

## 12. From 60 to 100 books

Later on 19 December 2026 another 40 books were added, so there are 23,516 scenes. The same measurement as in number 11, English / Persian:

| | Books | Right scene first | In the first 20 | MRR |
|---|---|---|---|---|
| Stories by Gemini | 60 | 63% / 63% | 90% / 97% | 0.73 / 0.72 |
| | 100 | 63% / 63% | 90% / 93% | 0.72 / 0.71 |
| Long stories by Claude | 60 | 97% / 90% | 100% / 100% | 0.97 / 0.94 |
| | 100 | 93% / 90% | 100% / 100% | 0.95 / 0.92 |
| Short stories by Claude | 60 | 63% / 43% | 93% / 87% | 0.74 / 0.57 |
| | 100 | 53% / 43% | 93% / 87% | 0.66 / 0.56 |

- **The reranker still gets almost all the right scenes:** 169 of 180 are in the first 20 (170 with 60 books). By text alone it is 158 (162 with 60).
- **The right scene is first a little less often,** mostly for the short English stories (63% to 53%, which is 3 of 30 stories). With more books there are more scenes that really are similar, and the test counts only one of them as right.
- **Exact search takes about 10 milliseconds,** so we still don't need an index.
- **The new books are found for their themes.** For eight made-up stories, a new book was first in seven: a controlling family, refusing to work, a present bought with no money, one-sided love, sudden poverty, a bad first job, and a forgiven theft. For shame after one act, *Sister Carrie* was first and *Lord Jim* third. These stories were written with the books in mind, so this only shows that the books can be found.
- **Whole path:** only three stories were tried with the reranker, and all three got fitting scenes. The real test with 30 stories in two languages has not been run on 60 or 100 books.
- **Safety filter:** Google refused to split one chapter of *Notre-Dame de Paris*. It did write a card for it, and the reranker read it without a problem.
- **Cost of the 40 new books:** $6.65 for scenes, $9.78 for cards and about $1.66 for vectors, so about $18.

## 13. From 100 to 148 books

On 24 December 2026 another 48 books were added, so there are 30,937 scenes. Among them are memoirs, short stories and books about everyday life. The same measurement as in number 12, English / Persian. The row for 100 books was measured again on the same day, on the first 23,516 scenes.

| | Books | Right scene first | In the first 20 | MRR |
|---|---|---|---|---|
| Stories by Gemini | 100 | 67% / 63% | 90% / 93% | 0.74 / 0.71 |
| | 148 | 67% / 60% | 90% / 93% | 0.73 / 0.69 |
| Long stories by Claude | 100 | 93% / 90% | 100% / 100% | 0.95 / 0.92 |
| | 148 | 90% / 90% | 100% / 100% | 0.93 / 0.92 |
| Short stories by Claude | 100 | 53% / 43% | 93% / 87% | 0.66 / 0.56 |
| | 148 | 57% / 47% | 93% / 87% | 0.68 / 0.56 |

- **The reranker still gets the same number of right scenes:** 169 of 180 are in the first 20, as with 100 books. By text alone it is 156 (158 with 100).
- **The new books are used:** 15% of all candidates come from them, and 164 of the 180 searches have at least one. *New Grub Street*, *Alice Adams* and *The Woman in White* appear most often. All test stories were written from older books, so this doesn't show whether the new scenes fit better.
- **Exact search takes about 12 milliseconds** on our own computer.
- **Memory:** Qdrant held 902 MB with 100 books and 1,126 MB with 148, after the same searches on a Mac. The server on Google used at most 64% of its 2 GB with 100 books, so we expect about 76% with 148. That is an estimate until the new library is online.
- **Safety filter:** Google refused to write a card for four scenes about abuse in slavery: one in *Narrative of the Life of Frederick Douglass* and three in *Incidents in the Life of a Slave Girl*. The reranker does read them: we wrote eight stories close to these scenes, put one of the four among the 20 candidates each time, and got eight answers. It gave them the highest grade in five of the eight. But the search had not found any of the four by itself, probably because they have no card. Every story still got a fitting scene from one of the two books.
- **Cost of the 48 new books:** $2.45 for scenes, $3.69 for cards and about $1.20 for vectors, so about $7.34. Scenes and cards were asked for at half price (Flex).

### The whole path on 148 books

The same test as on 40 books: the 30 short stories by Claude, English / Persian, and 3.8 Flash reads 20 scenes. Since then the reranker also chooses a quote, so its instructions are a little different.

| Books | Right scene first | In the first 3 | MRR | Among the 3 shown | Cost per search |
|---|---|---|---|---|---|
| 40 | 90% / 83% | 93% / 87% | 0.92 / 0.85 | 90% / 83% | 1.3 cents |
| 148 | 90% / 83% | 93% / 87% | 0.92 / 0.85 | 90% / 83% | 1.4 cents |

- **Nothing was lost:** the right scene is shown in 52 of 60 cases, the same as with 40 books.
- **The limit is still the search.** In 6 of the 8 misses the right scene was not among the 20 candidates. In the other 2 (one story in both languages) a neighbouring scene of the same book was shown instead.
- **Half of the misses are near misses:** in 4 of the 8, another scene of the right book was shown. So the right book was shown in 56 of 60 cases (93%).
- **The new books are used:** 22 of 60 searches showed at least one scene from them, although every right scene is in the first 20 books.
- Every search showed at least one scene. Half of the answers took 8.7 seconds or less, the slowest 14.4. The test cost $0.81.

## A small check: other languages

The first 8 short stories by Claude, translated by Claude into five more languages and searched in all 40 books by text and cards. Place of the right scene in the search, before reranking:

| Language | Place for each of the 8 stories | In the first 20 |
|---|---|---|
| English | 1, 1, 1, 1, 4, 4, 100, 1 | 7 of 8 |
| Persian | 1, 9, 1, 1, 3, 9, 73, 1 | 7 of 8 |
| Dutch | 1, 2, 3, 1, 3, 10, 81, 1 | 7 of 8 |
| Spanish | 1, 2, 1, 1, 2, 5, 73, 1 | 7 of 8 |
| Turkish | 1, 3, 2, 1, 6, 11, –, 1 | 7 of 8 |
| Arabic | 1, 1, 1, 1, 5, 5, –, 1 | 7 of 8 |
| Chinese | 1, 1, 1, 1, 12, 5, –, 1 | 7 of 8 |

A dash means not in the first 100. The story that fails is the same one everywhere, so the language is not its problem. One story was also reranked in Dutch and in Arabic: both times the right scene came first, with a reason in that language.

Nothing in the program is made for one language. But 8 stories are too few to say that all languages work equally well, and languages with little text online may do worse.

## Next comparisons

- **10 scenes instead of 20 for the reranker:** an estimate from saved answers says the right scene would be shown for 87% / 83% instead of 87% / 87%, for a bit more than half the cost. The reranker has not really been run with 10.
- **Flash-Lite** was not tried again on the second test.

## How far to trust these numbers

- **Each test has only 30 stories.** Small differences can be luck. With 30 stories, 87% could really be anything from about 73% to 97%.
- **All test stories were written by AI models,** which had the scene in front of them. Real stories are probably harder.
- **The instruction was chosen with the first 30 stories,** so its 97% there is a little too good. The second test doesn't have that problem.

## Run it again

```bash
uv run --env-file cloud.env python -m twice_told.evaluate
```

This prints the table for the instruction in use now, for every number of dimensions. For the rerankers (Qdrant must be running; saved answers are used again, so it costs nothing the second time):

```bash
uv run --env-file cloud.env python -m twice_told.evaluate_rerank
uv run --env-file cloud.env python -m twice_told.evaluate_rerank eval/independent_short.json gemini-3.8-flash:20 gemini-3.8-flash:20:text
```
