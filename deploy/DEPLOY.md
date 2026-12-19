# Put Twice Told online

The site runs on Google Cloud Run, for a small group of friends. One container holds the page, the program, the library and Qdrant. It sleeps when nobody visits, and then costs nothing.

```
friend ── invite link ──> Cloud Run: page + Qdrant + library ──> Gemini (about 1.3 cents a search)
                               │
                               └──> Firestore: stories, answers, thumbs, and the count of the day
your computer: review page ────────────^
```

## Once

1. Sign in. The first command is for the tools, the second for our own programs.

```bash
gcloud auth login
```

```bash
gcloud auth application-default login
```

2. Prepare the project: services, an account with few rights, the database, the secret of the invite link.

```bash
deploy/setup.sh
```

3. Optional, for visitor statistics: make a free account on [Umami Cloud](https://cloud.umami.is), add a website, and write its Website ID in `site.env`.

4. In the Google Cloud console, under Billing → Budgets & alerts, make a budget. Choose one with a spend cap if it can be chosen for Gemini.

## Every new version

```bash
deploy/deploy.sh
```

At the end it shows the invite link. Only people who opened that link get in. To close the door for everyone, write another `TWICE_TOLD_INVITE` in `site.env` and deploy again.

## Check the answers

```bash
uv run --env-file cloud.env --env-file site.env python -m twice_told.review
```

Then open http://127.0.0.1:8010. Mark the scenes as right, partly right or wrong, and the page adds up how good the search is. Delete a story here when somebody asks for it.

## What guards the money

| | |
|---|---|
| Invite link | Nobody else can search |
| 100 searches a day together | About $1.30 a day, and $2.60 from January 2027. A second try after an error counts too. Change it in `site.env` |
| 20 searches a day for each browser | One person can't use up the day. Forgotten when the container sleeps |
| One container at most | A crowd waits instead of costing more |

## What is kept about people

- **Firestore:** the story, the scenes that were read and shown, the time, the thumbs and our marks. No name, address or visitor number. Deleted about 6 months later. Not saved when the person ticked "Don't save my story".
- **Cookie:** a random number that says "invited". It is never saved with a story.
- **Umami:** visits and events (search, found, nothing fits, failed, thumb, share). Never words of a story. No cookies.
- **Logs:** how long a search took and the kind of an error, never the story. The list of visits is turned off.
- **Gemini:** gets the story to make its vector, to compare it with the scenes, and to notice when someone may be in danger.

## Good to know

- The image is built by Google from `.deploy/`, which `python -m twice_told.pack` makes from a short list of files.
- `deploy/restore.py` checks the checksum of Qdrant and that the vectors are complete. If not, the build stops and the old version stays online.
- To take the site offline: `gcloud run services delete twice-told --region europe-west4`. The stories in Firestore stay.
