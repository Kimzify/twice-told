# Put Twice Told online

The site is open to everybody, and friends with an invite link get more searches. The page is on GitHub Pages, so it opens at once. The search is on Google Cloud Run: one container with the program, the library and Qdrant. It sleeps when nobody visits, and then costs nothing. The page wakes it when somebody comes in, so it is usually ready before the story is written.

```
visitor, or friend with an invite link ──> GitHub Pages: the page
                               │ story and pass
                               v
                          Cloud Run: search + Qdrant + library ──> Gemini (about 1.3 cents a search)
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

3. For the page: write its address in `site.env` as `TWICE_TOLD_PAGE`, such as `https://<name>.github.io/<repository>/`, with / at the end. `deploy/page.sh` puts the page in the branch `gh-pages` of this repository, which must be public. After the first time, turn on Pages for that branch in the settings on GitHub. Without this setting, the server shows the page itself.

   With your own domain, `TWICE_TOLD_PAGE` is `https://<domain>/`, and `deploy/page.sh` tells GitHub the name in the file `CNAME`. Where you bought the domain, first add these DNS records: four `A` records for `@` with 185.199.108.153, 185.199.109.153, 185.199.110.153 and 185.199.111.153 ([GitHub's list](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site), which also has the `AAAA` records), and a `CNAME` record from `www` to `<name>.github.io`. At Cloudflare, set them to "DNS only". The server only answers the page at the address it knows, so change it there too, without a new version of the program:

```bash
gcloud run services update twice-told --region europe-west4 --update-env-vars TWICE_TOLD_PAGE=https://<domain>/
```

   Then turn on "Enforce HTTPS" in the settings of Pages. The old address sends people on. Browsers remember invites and saved stories for each address, so friends must open the invite link again.

4. Optional, for visitor statistics: make a free account on [Umami Cloud](https://cloud.umami.is), add a website, and write its Website ID in `site.env`.

5. Optional, to be found on Google: search engines may show the page when `TWICE_TOLD_OPEN=1`, and are told to stay away otherwise. To tell Google about it, open [Search Console](https://search.google.com/search-console), add the address of the page as a "URL prefix", choose "HTML tag", and write the code in `site.env` as `GOOGLE_SITE_VERIFICATION`. Run `deploy/page.sh`, press Verify, then hand in `sitemap.xml` and ask for indexing.

   While the site is open, `deploy/page.sh` also publishes pages to read, made by `src/twice_told/reading.py`: scenes by subject (`reading.json`), the list of books, how it works, and `llms.txt` for AI assistants. They need no JavaScript, because most AI assistants don't run it. After each publish the script tells Bing and others through [IndexNow](https://www.indexnow.org) which pages to read again. Google does not take part in that, and finds new pages through the sitemap. There is no `robots.txt`: without one everybody may read everything.

6. In the Google Cloud console, under Billing → Budgets & alerts, make a budget. Choose one with a spend cap if it can be chosen for Gemini.

## Every new version

The page (drawings, texts, buttons). Ready after about a minute, but a browser may show the old page for 10 minutes:

```bash
deploy/page.sh
```

The server (search, library, limits, invite):

```bash
deploy/deploy.sh
```

When both change, the old page must still work with the new server, because they are never replaced at the same moment. Publish the server first, and start `deploy/laptop.sh` again if it is running.

At the end it shows the invite link. To take away every invite, write another `TWICE_TOLD_INVITE` in `site.env` and deploy again.

### Open to everybody, or only to friends

`TWICE_TOLD_OPEN=1` in `site.env` lets everybody search. Empty: only people who opened the invite link. The server decides this, so after a change only `deploy/deploy.sh` is needed.

| | Guest | Friend with the invite link |
|---|---|---|
| Searches a day | 5 for each internet address | 20 for each browser |
| Part of the daily limit | 70%, together | all of it |
| Is the story kept? | Only after a tick at "Save my story" | The same |
| Who answers | Only Google's server | Your own computer first, when it is on |

Before opening it: make the budget from step 6 above. The privacy page sends people to the GitHub profile, or to an email address if you write one in `TWICE_TOLD_CONTACT`. Everybody can see that address.

### Buy me a coffee

A book on the first page, in the pile, can lead to your page at [Ko-fi](https://ko-fi.com). Write the name of that page in `site.env` as `TWICE_TOLD_COFFEE`, then run `deploy/page.sh`. The book and the line about it on the privacy page appear together. To take both away, empty the setting and run it again. A name that can't be right stops the publishing. It is a normal link: nothing from Ko-fi is loaded, and Umami only counts `click: buy me a coffee`. In the free test (`--test`) the book leads to an example address, which can't be published.

## Search on your own computer

[Tailscale Funnel](https://tailscale.com/kb/1223/funnel) gives your computer an address on the internet. Once: `brew install tailscale`.

```bash
deploy/laptop.sh
```

The first time, it shows a link to sign in, a link to allow Funnel, and a line for `site.env` (`TWICE_TOLD_LAPTOP`). After that, run `deploy/page.sh` once, so that the page knows the address. The address stays the same.

- **On:** friends search on your computer, as long as it is awake and online.
- **Off:** press Ctrl+C or close the window. The connection is cut at once, also for a search that is running. The page then asks Google's server.
- **What can be reached:** only the search on port 8020, with the invite link. Not your files, Qdrant or the review page. Anyone can see the address, but not the invite.
- The 100 searches a day are counted together with Google's server, and the stories are saved in the same place.

## Check the answers

```bash
uv run --env-file cloud.env --env-file site.env python -m twice_told.review
```

Then open http://127.0.0.1:8010. Mark the scenes as right, partly right or wrong, and the page adds up how good the search is. Delete a story here when somebody asks for it.

## What guards the money

| | |
|---|---|
| Invite link | Nobody else can search, unless `TWICE_TOLD_OPEN=1` |
| 100 searches a day together | About $1.30 a day, and $2.60 from January 2027. A second try after an error counts too. Change it in `site.env` |
| 20 searches a day for each browser | One person can't use up the day. Forgotten when the container sleeps |
| 5 searches a day for each internet address of a guest | Slows down one person or a simple robot. Forgotten when the container sleeps |
| 30% of the day is only for invited people | Guests can't close the library for friends |
| One container at most | A crowd waits instead of costing more |

## What is kept about people

- **Firestore:** the story, the scenes that were read and shown, the time, the thumbs and our marks. No name, address or visitor number. Deleted about 6 months later. Saved only after a tick at "Save my story" before the search, for guests and friends. "Delete my saved stories" on the privacy page deletes it at once, in the browser that saved it. Without the tick, a thumb is only counted in Umami. A search that failed is never saved.
- **Memory of the server:** how often each guest searched today, by internet address, in a form that can't be read back. Never written down.
- **In the browser:** the numbers of the stories saved from there, never their words, so that the privacy page can delete them. For friends also a random number that says "invited". It is never saved with a story. The page sends it itself, because many browsers block a cookie between two addresses. The code of the invite link stands after # in the address, which browsers do not send to GitHub, and the page takes it out before Umami starts.
- **GitHub:** sees who loads the page, like every host. Never a story.
- **Umami:** visits and events. `search`, `found`, `nothing fits`, `thumb` and `share` are results, `click: …` is a button, and `problem: …` is anything that went wrong. Never words of a story, a book or the message of an error. No cookies.
- **Logs:** how long a search took and the kind of an error, never the story. The list of visits is turned off.
- **Gemini:** gets the story to make its vector and to compare it with the scenes.

## Good to know

- The image is built by Google from `.deploy/`, which `python -m twice_told.pack` makes from a short list of files.
- `deploy/restore.py` checks the checksum of Qdrant and that the vectors are complete. If not, the build stops and the old version stays online.
- To go back to one address: empty `TWICE_TOLD_PAGE` in `site.env` and run `deploy/deploy.sh`. The server still has the page.
- To take the search offline: `gcloud run services delete twice-told --region europe-west4`. The stories in Firestore stay.
