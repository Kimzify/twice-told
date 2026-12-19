# Lesson 0: the exam paper first

## 1. Why measure before building?
Semantic search always gives an answer, even when no good answer exists. And when we see a result, we look for similarities without noticing it (confirmation bias). That is why the `essence` and `false_match` fields were written before any result was seen. In research this is called pre-registration.

## 2. Every story tests one thing
| Type | Its question |
|---|---|
| `basic` | Does it find the normal case? |
| `cross_language` | Does one story in two languages give the same results? |
| `lexical_trap` | Is it fooled by surface words? |
| `out_of_corpus` | What does it do when there is no good answer? |

With only one overall score we would know that the system is bad, but not why.

## 3. Schema
The `Story` class in `src/twice_told/stories.py` is the contract for our data. If a field is misspelled, the program stops at once. Without it, the mistake would show up several stages later as a strange score.

## 4. Virtual environment and lock file
- `pyproject.toml` says what we need.
- `uv.lock` keeps the exact version of every library, so the result is the same on every computer.
- `.venv` holds the libraries themselves. If it is deleted, `uv sync` makes it again.

## 5. The first trap in Persian
The name Ali can be written with the Persian letter yeh (`U+06CC`) or the Arabic one (`U+064A`). They look almost the same, but to a computer they are two different words. Stage 1 solves this for all texts.

## The weakness of this exam paper
The stories with `author: claude` were written by someone who knew the list of books, so they may be close to those novels without meaning to, and raise the score (data leakage). Stories with `author: user` don't have this bias, and we report their score separately. Ten stories is also a small sample: only large differences between versions can be trusted.

## Last question
Suppose the system answers s06 (a wedding after a husband's death) with a happy dancing scene from *Pride and Prejudice*. What grade does it get, and what does this mistake tell us about how the system works?
