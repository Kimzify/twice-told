# What Twice Told costs

Made by `python -m twice_told.costs` on 22 December 2026. Run it again after new work, instead of editing this file.

**So far: about $55.** $45.45 built the library of 100 books (23,516 scenes) and $9.09 went to tests and comparisons.

## 1. Building the library (paid once)

| Part | Model | Requests | Cost |
|---|---|---|---|
| Split chapters into scenes | 3.8 Flash | 4,445 | $16.56 |
| Write the story cards | 3.8 Flash | 23,516 | $24.77 |
| Vectors of the scenes* | Embedding 2 | 23,516 | $3.46 |
| Vectors of the cards* | Embedding 2 | 35,719 | $0.66 |
| **Together** | | | **$45.45** |

That is about $0.45 for an average book. After 31 December 2026 a new book will cost about $0.45: the price of 3.8 Flash doubles, but scenes and cards are now asked for at half price (Flex), because they can wait.

## 2. Tests and comparisons (paid once)

| Part | Model | Requests | Cost |
|---|---|---|---|
| Compare models for splitting (*The Great Gatsby*) | 3.1 Pro, 3.5 Flash-Lite | 18 | $0.24 |
| Write the first test stories | 3.8 Flash | 80 | $0.33 |
| Compare embedding models on all scenes* | Embedding 2, Embedding 001 | 11,738 | $1.48 |
| Compare embedding instructions, and try cards* | Embedding 2 | about 11,000 | $1.40 |
| Test the reranker | 3.8 Flash | 327 | $5.10 |
| Test the cheaper reranker | 3.5 Flash-Lite | 63 | $0.54 |
| **Together** | | | **$9.09** |

## 3. Every search on the website

Almost all of it is the reranker, which reads 20 scenes. The vector of the story costs less than a hundredth of a cent, and Qdrant is free because it runs on our own computer.

| Searches | Until 31 December 2026 | After that |
|---|---|---|
| 1 | 1.3 cents | 2.6 cents |
| 100 | $1.31 | $2.62 |
| 1,000 | $13.10 | $26.20 |
| 10,000 | $131.00 | $262.00 |

## Prices

Dollars per 1 million tokens. 3.8 Flash will cost twice as much after 31 December 2026. With Flex it costs half of the price on that day.

| Model | In | Out |
|---|---|---|
| gemini-3.8-flash | $0.75 | $3.75 |
| gemini-3.5-flash-lite | $0.30 | $2.50 |
| gemini-3.1-pro-preview | $2.00 | $12.00 |
| gemini-embedding-2 | $0.20 | – |
| gemini-embedding-001 | $0.15 | – |

## What these numbers leave out

- Rows with * are estimates from the length of the texts. The others use the tokens that Google counted.
- Searches tried by hand are not saved, so they are missing. They cost about 1.3 cents each.
- A request that failed and was asked again may have been billed twice.
- Claude, which wrote the code, is not included.
- Hosting the website is not included, because it isn't online yet.

**The real bill** is in the Google Cloud console under Billing → Reports. It also shows whether credits or the card paid.
