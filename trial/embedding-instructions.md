# Which instruction to give the embedding model

Gemini Embedding 2 reads a short instruction in front of each text. We compared six, on 19 December 2026, with the 30 test stories in `eval/model_choice.json`, 1536 dimensions and exact search.

## All 5,869 scenes

| | Recall@1 en / fa | Recall@10 en / fa | Recall@30 en / fa | MRR en / fa | 10 nearest scenes from the same book |
|---|---|---|---|---|---|
| A. Google's standard search instruction | 0.47 / 0.50 | 0.83 / 0.80 | 0.87 / 0.87 | 0.573 / 0.581 | 99.4% |
| B. New instruction for the story only | 0.50 / 0.53 | 0.83 / 0.73 | 0.90 / 0.87 | 0.612 / 0.614 | 99.4% |
| D. The same new instruction for both | 0.63 / 0.70 | 0.87 / 0.90 | 0.93 / 0.93 | 0.709 / 0.746 | 95.4% |
| **F. Chosen: one for stories, one for scenes** | 0.60 / 0.63 | 0.90 / 0.90 | 0.97 / 0.97 | 0.714 / 0.720 | 98.3% |

## 600 scenes only

C (Google's "sentence similarity") and E (a plain sentence, "Represent only the human experience...") found the right scene less often than A, so they were not tried on all scenes. E had the fewest neighbours from the same book (57%, against 96% for A), so that number does not tell how good the search is.

## The chosen instruction

- **Story:** `task: find the scene from a novel where someone goes through the same human experience; names, places, objects, time period and writing style do not matter | query: `
- **Scene:** `title: the human experience: what happens between the people, what they feel and how it ends; names, places, objects, time period and writing style do not matter | text: `

## How sure are we?

- F is better than A: MRR is 0.14 higher on average, 95% range 0.04 to 0.24.
- D and F are too close to call. F was chosen because the reranker only sees the first 30 scenes.
- The numbers are probably a little too good. The instruction was chosen with the same 30 stories, and Gemini wrote those stories from a similar request. Real stories from people are the better test.
