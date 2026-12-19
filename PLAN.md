# Twice Told: from a personal story to a scene in a novel

**Product goal:** someone writes about something that happened in their life, in their own language, and gets up to 3 similar scenes from novels, with the reason why they are similar.

**Learning goal:** to understand how semantic search works from the ground up, where it fails, and how to make it better.

## How we work in each stage

1. Explain the idea with an example.
2. Write the code and run it.
3. Look at the real output, especially where it fails.
4. Answer the last question of the stage. Then go to the next one.

## Architecture

The system has two paths. The first runs once, in advance. The second runs for every user.

```
Preparation (once)
  book -> cleaning -> scenes -> story cards -> vectors of scenes and cards -> vector database (Qdrant)

Search (for every user)
  user's story -> vector -> retrieval by scene and card: 20 candidates -> rerank -> up to 3 results
```

A **story card** says in plain English what each important person in a scene goes through. It has no names and no surface details, so two stories that look different but hold the same experience come close together.

### More than one language

| Decision | Reason |
|---|---|
| Every scene stays in its own language and has a `language` field | The book's text never gets mixed with a translation |
| All cards are written in one shared language (English) | A story and a scene in different languages are compared on common ground |
| The embedding model is multilingual | The raw text can also be compared across languages |
| Cleaning is a separate module for each language | A new language means a new module, not a rewrite |
| The reason for a result is in the user's language | The original text is shown, with a translation under it, labelled as a machine translation |

### Tools

| Part | Choice | Reason |
|---|---|---|
| Language | Python 3.12 with `uv` | The system's own Python (3.9) is old |
| Embedding | Gemini Embedding 2 | With an instruction that only the human experience matters ([comparison](trial/embedding-instructions.md)). On 30 test stories the right scene was in the first 30 results 97% of the time, in both languages tested. Local models will be tested later |
| Language model | Gemini through Google Cloud (now 3.8 Flash) | Splits scenes, writes cards and reranks |
| Text and chapters | SQLite | The source of all text; vectors can always be made again from it |
| Vectors | Qdrant, 1536 dimensions | Filters, and several searches merged into one. Exact search for now, because HNSW is not faster with this number of scenes and misses some of them |
| Website | FastAPI and plain HTML | Keeps the focus on search, not on a framework |

## Stages

### Stage 0: setup and test stories
- **Work:** create the project and write 10 short stories (in two languages).
- **Ideas:** virtual environment, project structure, why the measure is written before the system.
- **Result:** the project folder and `eval/stories.json`
- **Last question:** how do we know that the system works well?
- **Status:** skipped. What was made is in `archive/stage-0`.

### Stage 1: get and clean the books
- **Work:** download the books with 2 seconds between requests, remove the legal text at both ends, find the chapters.
- **Ideas:** UTF-8, Unicode normalisation, letters that look the same but have different codes, invisible characters, metadata.
- **Result:** the clean text of each book and the `books` table
- **Last question:** if we skip cleaning, where does it go wrong?

### Stage 2: split into scenes (chunking)
- **Work:** split by scene. Gemini 3.8 Flash only names the paragraph where each scene starts, and our own code does the cutting. (The model was chosen by comparing three on *The Great Gatsby*.)
- **Ideas:** tokens, context window, overlap, the balance between small and large pieces.
- **Result:** 5,869 scenes in the `passages` table ✓ (cost: $4.14)
- **40 books:** on 19 December 2026 another 20 books were added (`"batch": 2` in `books.json`), so there are 10,116 scenes. The numbers of the older scenes did not change.
- **Left for stage 4:** a simple version cut by paragraphs, to measure whether cutting by scene is really better
- **Last question:** why not a whole chapter, and why not one sentence?

### Stage 3: embedding and the first search
- **Work:** measure the embedding model with exact search (cosine by hand, NumPy), then put the vectors into Qdrant for the first real retrieval.
- **Ideas:** vector space, normalising vectors, bi-encoder, similarity across languages, full search against ANN.
- **Experiment:** the same story in two languages: are the results the same?
- **Result:** a simple version that works, but is probably fooled by surface words
- **Last question:** what does the model understand by "similar"?

### Stage 4: measuring
- **Work:** label results by hand and compute a score. Compare with word search (BM25).
- **Ideas:** baseline, Recall@k, MRR, nDCG, labelling mistakes, overfitting to the test data.
- **Result:** one command that gives every version a score
- **Last question:** does a higher score always mean a better result?

### Stage 5: story cards with a language model
- **Work:** design the card, try it on a small set of scenes, then run it on all.
- **Ideas:** prompt, structured output (JSON schema), batch processing, token cost, representation.
- **Result:** a card for every scene, and a new score against stage 3
- **Last question:** what information is lost in a card, and does it matter?
- **Status:** all scenes have their card. Since 19 December 2026 the search uses text and cards together (merged with RRF). The user's story gets no card; it goes straight to a vector.

### Stage 6: merging and the final choice
- **Work:** merge the rankings; let a model choose the final results.
- **Ideas:** retrieve-then-rerank, bi-encoder against cross-encoder, RRF, ablation, grounding.
- **Rule:** the model only returns the number of a scene. The text always comes from the database, so an invented quotation is impossible.
- **Result:** the whole search from the command line
- **Status:** reranking with Gemini 3.8 Flash and 20 candidates works since 19 December 2026 (`python -m twice_told.search`). The comparison is in [COMPARISONS.md](COMPARISONS.md).
- **Last question:** how much did each part raise the score?

### Stage 7: website
- **Work:** the API, a page to write the story, and a results page, in more than one language.
- **Ideas:** API design, right-to-left and i18n, latency, privacy (the story is not stored or logged).
- **Note:** the user's story is sent to the Gemini API for its vector and for reranking, and the website must say so.
- **Result:** the website on your own Mac

### Stage 8: optional
- Add a book in another language (the biggest test of the multilingual design)
- Fine-tune the embedding model with the labels from stage 4
- Publish the website

## Books

### The first 20

| Id | Book | Experiences it covers |
|---|---|---|
| 1342 | Pride and Prejudice | judging too early, pressure from family |
| 217 | Sons and Lovers | attachment to a mother, hard separation |
| 1260 | Jane Eyre | loneliness, self-respect, leaving a relationship |
| 768 | Wuthering Heights | destructive love, revenge |
| 1400 | Great Expectations | shame about the past, ambition |
| 145 | Middlemarch | an unhappy marriage, unfulfilled wishes |
| 110 | Tess of the d'Urbervilles | injustice, being judged by society |
| 84 | Frankenstein | rejection, regret |
| 77 | The House of the Seven Gables | guilt across generations, isolation, a family's fate |
| 514 | Little Women | family, grief, growing up |
| 76 | Adventures of Huckleberry Finn | escape, friendship, conscience |
| 242 | My Ántonia | migration, homesickness, childhood friendship |
| 160 | The Awakening | identity, feeling trapped in roles |
| 541 | The Age of Innocence | impossible love, duty |
| 79990 | The Death of Ivan Ilyitch | illness, fear of death, the meaning of life |
| 64317 | The Great Gatsby | the lost past, class |
| 2413 | Madame Bovary | boredom, dreams against reality |
| 2554 | Crime and Punishment | guilt, poverty, confession |
| 28054 | The Brothers Karamazov | a father, faith, brothers |
| 1399 | Anna Karenina | betrayal, the meaning of life |

### The second 20

| Id | Book | Experiences it covers |
|---|---|---|
| 6688 | The Mill on the Floss | brother and sister, estrangement |
| 161 | Sense and Sensibility | two sisters, heartbreak |
| 1237 | Father Goriot | a father forgotten by his children |
| 30723 | Fathers and Children | distance between two generations |
| 550 | Silas Marner | a friend's betrayal, loneliness, raising a child |
| 766 | David Copperfield | a hard childhood, a stepfather, working young |
| 45 | Anne of Green Gables | finding a home and a best friend |
| 113 | The Secret Garden | a lonely child who slowly gets better |
| 308 | Three Men in a Boat | a trip with friends, laughter |
| 1056 | Martin Eden | teaching yourself, rejection, empty success |
| 8387 | Hunger | poverty, hunger and pride |
| 2803 | The Rise of David Levinsky | migration, loneliness after success |
| 153 | Jude the Obscure | a dream of university, closed doors |
| 105 | Persuasion | a second chance with an old love |
| 969 | The Tenant of Wildfell Hall | escaping an alcoholic, abusive husband |
| 16389 | The Enchanted April | being tired of life, a trip that changes it |
| 13415 | The Lady with the Dog | secret love, ordinary lives |
| 71865 | Mrs. Dalloway | regret about past choices, the wounds of war |
| 4217 | A Portrait of the Artist as a Young Man | losing faith, leaving home, finding yourself |
| 54700 | Oblomov | having no drive, putting life off |

**Limit:** these are Western classics. For experiences such as migration today or a modern workplace, results will be weaker.

## Cost

The real cost of every part is in [COSTS.md](COSTS.md).
