# Twice Told

Tell a short true story from your life, in any language you like, and get the scenes from 100 classic books where someone lives through something similar.

![The first page: a box to write a story in, in front of a painted library where eight small characters wait](docs/screenshots/story.jpg)

**Status:** the search works from the command line and on a website, which is [open to everybody](https://kimzify.github.io/twice-told/). Together, all visitors have 100 searches a day. The page itself (its drawings and animations) is in the branch [gh-pages](https://github.com/Kimzify/twice-told/tree/gh-pages).

## The website

While the search runs, eight painted friends do what the program is really doing: they look along the shelves, bring twenty books to the table, read them and choose.

| The friends read the twenty scenes | The scene opens as a book |
|---|---|
| ![The characters at a long table with a pile of books. One holds a magnifying glass over a page](docs/screenshots/reading.jpg) | ![An open book. On the left the title and the story, on the right a scene from Adventures of Huckleberry Finn](docs/screenshots/scene.jpg) |

![A wooden cabinet with the eight friends: Luma, Mori, Folio, Pip, Nook, Nova, Inki and Quill](docs/screenshots/friends.jpg)

The characters were made with AI. [deploy/DEPLOY.md](deploy/DEPLOY.md) explains how the site is put online.

## How it works

```
Once, in advance
  100 books -> clean text -> 23,516 scenes -> a story card for each scene -> vectors -> Qdrant

For every story
  story -> vector -> search by scene text and by story card -> 20 candidates -> rerank -> up to 3 scenes
```

1. **Scenes.** Gemini says where each scene starts, and our own code does the cutting.
2. **Story cards.** For each scene, Gemini writes what each important person goes through, without names or places.
3. **Search.** The story is compared with scene texts and cards, and Qdrant merges the two lists. The story can be in another language than the novels: both are compared by meaning, without translation.
4. **Rerank.** Gemini reads the best 20 scenes, grades each one and gives a reason. If no scene is good enough, nothing is shown.

The model returns scene numbers, grades, reasons and a short quote for the picture to share. The novel's text always comes from the database. A quote is only used if the same words are in the scene, so the model can't invent a quotation.

## Results

Thirty very short test stories, about 20 words each. "Found" means that the exact scene behind the story is among the up to 3 scenes shown.

| | Found |
|---|---|
| Search only | 58% |
| + reranking | 80% |
| **+ story cards** | **87%** |

These numbers are from the first 20 novels. With 40 novels the whole path still finds 87%. With 100 books the whole path has not been measured, but the search alone still has the right scene among its 20 candidates almost as often (169 of 180, against 171 with 40). Thirty stories is a small test, and AI models wrote them, so real stories are probably harder.

[COMPARISONS.md](COMPARISONS.md) has every choice that was tested: models, instructions, vector sizes, exact search against an index, and what didn't work.

## Languages

Nothing in the program is made for one language. The reason for a match is written in the language of the story, and the scene is shown in the language of the book (all 100 are in English for now).

The results above are the average of the same stories in English and Persian. In a smaller check, 8 of them were also searched in Dutch, Spanish, Turkish, Arabic and Chinese. In each of the seven languages, the right scene was among the 20 candidates for 7 of the 8. Other languages should work too, but have not been tested.

## Cost

One search costs about 1.3 cents and takes about 8 seconds. Building the library of 100 books cost about $45. The price of Gemini 3.8 Flash doubles after 31 December 2026, and the cost of a search doubles with it. Scenes and cards for new books are asked for at half price (Flex), because they can wait for their answers. Details are in [COSTS.md](COSTS.md).

## Run it yourself

The books, scenes, cards and vectors are not in this repository, so you have to build them first. **Building costs real money** (see above).

You need [uv](https://docs.astral.sh/uv/), the [Qdrant](https://github.com/qdrant/qdrant/releases) program (made with 1.20.4) saved as `.qdrant/bin/qdrant`, and a Google Cloud project with billing turned on and access to the Gemini models.

Sign in to Google Cloud, then copy the settings file and write your project id in it:

```bash
gcloud auth application-default login
```

```bash
cp cloud.env.example cloud.env
```

Start Qdrant and leave it running:

```bash
./start_qdrant.sh
```

In another terminal, build the library. Finished answers are saved, so a step that stops can be run again without paying twice for them. The scenes and cards steps each stop by themselves after about $7, as a safety limit. Run them again until they are complete:

```bash
uv run python -m twice_told.download
```

```bash
uv run python -m twice_told.clean
```

```bash
uv run --env-file cloud.env python -m twice_told.scenes
```

```bash
uv run --env-file cloud.env python -m twice_told.embed
```

```bash
uv run --env-file cloud.env python -m twice_told.cards
```

```bash
uv run python -m twice_told.store
```

Then search:

```bash
uv run --env-file cloud.env python -m twice_told.search "my story"
```

The tests are free. Those that need the books are skipped when the books are not there:

```bash
uv run python -m pytest
```

## Privacy

Your story is sent to Google's Gemini API, to make its vector and to compare it with the scenes. The command-line search does not save it. The website only keeps your story when you tick "Save my story". Then it is saved with the answer for 6 months, to check how good the search is. It never saves who you are. [deploy/DEPLOY.md](deploy/DEPLOY.md) has the details.

## More to read

| | |
|---|---|
| [deploy/DEPLOY.md](deploy/DEPLOY.md) | How to put the website online, and what it keeps about people |
| [PLAN.md](PLAN.md) | The stages of the project, and the list of novels |
| [trial/embedding-instructions.md](trial/embedding-instructions.md) | How one sentence of instruction improved the search |

## License

The code is under the [MIT License](LICENSE). The novels come from [Project Gutenberg](https://www.gutenberg.org) and are in the public domain in the United States. If you live somewhere else, check the rules of your country.
