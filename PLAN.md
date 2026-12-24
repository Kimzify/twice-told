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
- **60 books:** later that day 20 more were added (`"batch": 3`), so there are 14,062 scenes.
- **100 books:** the same day 40 more were added (`"batch": 4`), so there are 23,516 scenes. Google's safety filter refused one chapter of *Notre-Dame de Paris*, so that chapter was cut without a model. It has 738 words and stayed one scene.
- **148 books:** on 24 December 2026 another 48 were added (`"batch": 5`), so there are 30,937 scenes. The numbers of the older scenes did not change.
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
- **Ideas:** API design, right-to-left and i18n, latency, privacy (a story is never logged, and only saved when the person allows it).
- **Note:** the user's story is sent to the Gemini API for its vector and for reranking, and the website must say so.
- **Result:** the website on your own Mac
- **Status:** since 19 December 2026 the library page is connected to the real search (`python -m twice_told.web`, with FastAPI).
- **How it is connected:** the server sends one line for each real step (`found`, `done` or `failed`), and `js/ui/live-search.js` tells the animation when the answer arrives. The page is made of small modules: drawing, movement and user interface are separate.
- **Feedback and accuracy:** every search is saved with the shown scenes and the grades of all twenty, unless the person says no. Thumbs are added to it. `python -m twice_told.review` shows them all, to mark what was right. The stories are personal, so they are never in git, and are deleted after 6 months.
- **Online:** Google Cloud Run with an invite link and a daily limit, see [deploy/DEPLOY.md](deploy/DEPLOY.md).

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

### The third 20

| Id | Book | Experiences it covers |
|---|---|---|
| 46 | A Christmas Carol | regret, changing late in life |
| 174 | The Picture of Dorian Gray | fear of ageing, a bad influence |
| 1184 | The Count of Monte Cristo | a false accusation, a friend's betrayal, revenge |
| 43 | The Strange Case of Dr. Jekyll and Mr. Hyde | a double life, losing control |
| 158 | Emma | meddling, seeing your own mistake |
| 25344 | The Scarlet Letter | public shame, losing an office job |
| 730 | Oliver Twist | a child without protection, abuse |
| 271 | Black Beauty | the suffering of animals, kindness and cruelty |
| 1952 | The Yellow Wallpaper | illness after a birth, not being believed |
| 600 | Notes from the Underground | humiliation, overthinking |
| 289 | The Wind in the Willows | friendship, home, a reckless friend |
| 4276 | North and South | moving, conflict at work, losing parents |
| 4517 | Ethan Frome | a sick spouse, love that can't be followed |
| 9182 | Villette | living abroad alone, depression |
| 73 | The Red Badge of Courage | fear and shame in war |
| 284 | The House of Mirth | debt, a ruined reputation |
| 1156 | Babbitt | success that feels empty, midlife |
| 233 | Sister Carrie | alone in a big city, rising while a partner falls |
| 2197 | The Gambler | gambling |
| 11012 | The Autobiography of an Ex-Colored Man | racism, hiding who you are |

### The next 40

Chosen to be as popular as possible, and varied: authors from more countries, and some short stories and adventures.

| Id | Book | Experiences it covers |
|---|---|---|
| 11 | Alice's Adventures in Wonderland | feeling lost in a world whose rules make no sense |
| 2701 | Moby Dick | obsession, revenge, following a dangerous leader |
| 1661 | The Adventures of Sherlock Holmes | being deceived, secrets in a family, asking for help |
| 345 | Dracula | fear, a friend's illness and death, facing danger together |
| 98 | A Tale of Two Cities | sacrifice, a long imprisonment, coming back to life |
| 2600 | War and Peace | war, marriage, searching for a meaning |
| 135 | Les Misérables | a second chance, poverty, being hunted by your past |
| 74 | The Adventures of Tom Sawyer | childhood mischief, first love, being a secret witness |
| 67979 | The Blue Castle | a controlling family, starting to live for yourself |
| 35 | The Time Machine | being stranded, not being believed |
| 120 | Treasure Island | growing up fast, a charming person you can't trust |
| 394 | Cranford | small-town friendship, growing old, losing your savings |
| 55 | The Wonderful Wizard of Oz | wanting to go home, friends who think they lack something |
| 36 | The War of the Worlds | losing everything in a disaster, fleeing, survival |
| 16 | Peter Pan | not wanting to grow up, missing a mother |
| 19942 | Candide | one misfortune after another, losing your optimism |
| 996 | Don Quixote | living in a dream, being laughed at, a loyal friend |
| 7256 | The Gift of the Magi | being poor and in love, a present that costs too much |
| 1023 | Bleak House | an endless court case, a secret about your birth |
| 219 | Heart of Darkness | seeing cruelty at work, what power does to a person |
| 36034 | White Nights, and Other Stories | loneliness, a short love that isn't returned |
| 2814 | Dubliners | missed chances, wanting to leave and staying |
| 215 | The Call of the Wild | being torn from home, becoming hard to survive |
| 2638 | The Idiot | kindness taken for stupidity, jealousy, illness |
| 11620 | My Brilliant Career | ambition in a poor family, refusing a marriage |
| 7166 | The Home and the World | a marriage in trouble, being drawn to someone else, politics |
| 6737 | The Social Cancer | injustice under colonial rule, coming back home |
| 1441 | The Story of an African Farm | losing faith, growing up isolated, a woman's independence |
| 11231 | Bartleby, the Scrivener | refusing to go on, an employee nobody can help |
| 767 | Agnes Grey | a bad first job, being looked down on at work |
| 1257 | The Three Musketeers | friendship, loyalty, proving yourself when you are new |
| 1026 | The Diary of a Nobody | small embarrassments, worrying about a grown-up son |
| 146 | A Little Princess | sudden poverty after a parent's death, keeping your dignity |
| 2527 | The Sorrows of Young Werther | loving someone who is taken, despair and suicide |
| 175 | The Phantom of the Opera | obsessive love, being feared for your looks |
| 2610 | Notre-Dame de Paris | being an outcast, obsession, jealousy |
| 203 | Uncle Tom's Cabin | slavery, families torn apart, escape |
| 5658 | Lord Jim | shame after one cowardly act, trying to make up for it |
| 209 | The Turn of the Screw | fear nobody else shares, doubting what you saw |
| 24 | O Pioneers! | running a farm alone, immigrants, grief for a brother |
| 23 | Narrative of the Life of Frederick Douglass | slavery, learning to read in secret, standing up to a cruel master |
| 11030 | Incidents in the Life of a Slave Girl | harassment by a powerful man, hiding for years, protecting your children |
| 59899 | Ten Days in a Mad-House | not being believed, cruel care in an institution |
| 10376 | American Indian Stories | being taken to a boarding school, losing your language and home |
| 20885 | The Promised Land | a childhood in two countries, becoming someone new through school |
| 39585 | The Journal of a Disappointed Man | living with a serious illness, ambition cut short |
| 1429 | The Garden Party, and Other Stories | small moments that change how you see life, class, loneliness |
| 416 | Winesburg, Ohio | loneliness in a small town, things people never manage to say |
| 1732 | The Schoolmistress, and Other Stories | tiring work without thanks, quiet disappointment |
| 62940 | Mrs. Spring Fragrance | Chinese families in America, living between two cultures |
| 157 | Daddy-Long-Legs | leaving an orphanage, first year at college, feeling behind the others |
| 1450 | Pollyanna | staying hopeful after a loss, a cold relative who softens |
| 3296 | The Confessions of St. Augustine | regret, grief for a friend, a mother's worry, changing your life |
| 2148 | The Works of Edgar Allan Poe, Volume 2 | guilt, fear, obsession |
| 583 | The Woman in White | a marriage that is a trap, a sister's loyalty, losing your identity |
| 236 | The Jungle Book | belonging to two worlds, being sent away by your own group |
| 1727 | The Odyssey | the long way home, waiting for someone, a son without his father |
| 244 | A Study in Scarlet | a new flatmate, coming back from war, revenge |
| 2852 | The Hound of the Baskervilles | fear in a lonely place, a family curse |
| 3748 | A Journey into the Interior of the Earth | being lost in the dark, a stubborn uncle |
| 5230 | The Invisible Man | being shut out, anger that grows into violence |
| 159 | The Island of Doctor Moreau | cruelty in the name of science, fear of the people around you |
| 4017 | The Hollow Needle | a young person against a clever rival, love and a double life |
| 10148 | The Merry Adventures of Robin Hood | friendship, standing up to unfair power |
| 902 | The Happy Prince, and Other Tales | giving everything away, a friend who only takes |
| 11757 | The Velveteen Rabbit | becoming real by being loved, being thrown away after an illness |
| 70766 | A Daughter of the Samurai | moving to another country for marriage, two sets of manners |
| 25474 | The Job | an office job, low pay, a bad marriage, a woman's independence |
| 11962 | A Mind That Found Itself | mental illness from the inside, recovery, bad treatment |
| 73042 | The Well of Loneliness | loving women, rejection by your mother |
| 16623 | Letters of a Woman Homesteader | starting again alone with a child, kind neighbours |
| 2540 | Father and Son | a strict religious home, losing your parents' faith |
| 980 | Alice Adams | pretending to be richer than you are, a hopeful romance that fails |
| 1874 | The Railway Children | a father taken away, moving to a poorer life |
| 9298 | Life and Death of Harriett Frean | giving up love to be good, living only for your parents |
| 121 | Northanger Abbey | first time away from home, a false friend, imagining too much |
| 543 | Main Street | feeling trapped in a small town after marrying |
| 4313 | The Odd Women | being single, money worries, a jealous husband |
| 1709 | New Grub Street | failing as a writer, money destroying a marriage |
| 318 | John Barleycorn | drinking, and why it is hard to stop |
| 2870 | Washington Square | a father who looks down on you, a suitor after your money |
| 166 | Summer | first love, class difference, an unplanned pregnancy |
| 472 | The House Behind the Cedars | hiding where you come from, love and racism |
| 3728 | The Getting of Wisdom | not fitting in at boarding school, lying to be liked |
| 51 | Anne of the Island | university, friends growing apart, refusing a proposal |
| 7308 | The History of Mr. Polly | a dull job and marriage, running away to start again |
| 44385 | Bliss, and Other Stories | happiness that breaks in one evening, a marriage with secrets |
| 13416 | The Darling, and Other Stories | living through the people you love, an affair |

**Limit:** almost all of these are Western classics. For experiences such as migration today or a modern workplace, results will be weaker.

## Cost

The real cost of every part is in [COSTS.md](COSTS.md).
