"""Fixed answers for trying the website without Gemini: python -m twice_told.web --test

Every story gets the same twenty scenes and the same three results, so it costs nothing and shows
nothing about how good the search is. The scenes are real and come from our own database.
"""

from twice_told.library import load_scenes

# What Gemini once answered to "It was pouring outside and we were dry, with a fire and food".
BEST = {
    42: {
        "grade": 3,
        "reason": "Sheltered inside a dry cavern with a fire and hot food while a furious rainstorm rages "
        "outside, Huck wants to be nowhere else.",
        "quote": "“Jim, this is nice,” I says. “I wouldn’t want to be nowhere else but here.",
    },
    7025: {
        "grade": 2,
        "reason": "The characters enjoy a warm, satisfying meal together inside while watching the cold, "
        "steady rain pour down on the street outside.",
        "quote": "It glistened darkly in the wet, the dim lamps flickered with each gust, the rain splashed "
        "steadily into the puddles and trickled down the water-spouts into the running gutters.",
    },
    845: {
        "grade": 2,
        "reason": "Sheltered from the wet, gloomy weather outside with warm food and tea, they feel "
        "completely peaceful and unwilling to leave.",
        "quote": "",  # a real answer can miss it too: then the page chooses a sentence itself
    },
}
# Where the cup of coffee leads in the test: an address that is kept free for examples (RFC 2606), so it is nobody's page.
COFFEE = "https://example.com/buy-me-a-coffee"
# Any scenes will do here: they only fill the shelves and the magnifying glass.
OTHERS = [59, 6960, 439, 1919, 2845, 5666, 4110, 2637, 591, 6412, 9078, 60, 6961, 440, 1920, 2846, 4111]


def search(story: str) -> list[dict]:
    """The same twenty scenes for every story, in the shape of the real search."""
    ids = [*OTHERS[:5], *BEST, *OTHERS[5:]]
    scenes = load_scenes(ids)
    return [scenes[i] | {"score": 0.0} for i in ids]


def rerank(story: str, scenes: list[dict], model: str) -> tuple[list[dict], None]:
    """The best three first, then the others."""
    best = [s | BEST[s["id"]] for s in scenes if s["id"] in BEST]
    return best + [s for s in scenes if s["id"] not in BEST], None
