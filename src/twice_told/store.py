"""Keep the scene vectors in Qdrant, the vector database. Start it first: ./start_qdrant.sh

Every scene has a vector of its text, and one for each experience on its card (0 to 3).
Qdrant holds the vectors and a few facts about each scene. The text stays in SQLite, so there is
only one copy of it. The scene's id is the same in both.
"""

import os
import sqlite3
import time
from functools import cache

import numpy as np
from qdrant_client import QdrantClient, models

from twice_told.cards import load_card_vectors, vectors_path
from twice_told.clean import DB_PATH
from twice_told.embed import load_vectors
from twice_told.evaluate import shorten

URL = os.environ.get("QDRANT_URL", "http://127.0.0.1:6333")
DIMENSIONS = 1536
# Vectors of different models, instructions or lengths can't be compared, so all are in the name.
COLLECTION = f"{vectors_path().stem}-{DIMENSIONS}"
RRF_K = 60  # a scene gets 1 / (60 + its place) from each of the two searches
DEPTH = 1000  # how far down each search counts


@cache
def qdrant() -> QdrantClient:
    return QdrantClient(url=URL, timeout=60)


def load_facts() -> dict[int, dict]:
    """What we want to filter by or show, for every scene."""
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    rows = db.execute(
        "SELECT p.id, p.book_id, b.title, b.author, b.language, p.chapter, p.position, p.words "
        "FROM passages p JOIN books b ON b.id = p.book_id"
    ).fetchall()
    db.close()
    return {row["id"]: {k: row[k] for k in row.keys() if k != "id"} for row in rows}


def build(
    client: QdrantClient,
    ids: np.ndarray,
    vectors: np.ndarray,
    card_ids: np.ndarray,
    card_vectors: np.ndarray,
    facts: dict,
) -> None:
    """Make the collection again from nothing."""
    if set(ids.tolist()) != set(facts) or not set(card_ids.tolist()) <= set(facts):
        raise ValueError("The vectors and the scenes don't belong together: embed the scenes again")
    size = {"size": DIMENSIONS, "distance": models.Distance.COSINE}
    client.delete_collection(COLLECTION)
    client.create_collection(
        COLLECTION,
        vectors_config={
            "text": models.VectorParams(**size),
            # A card counts as close as its closest experience.
            "card": models.VectorParams(
                **size,
                multivector_config=models.MultiVectorConfig(
                    comparator=models.MultiVectorComparator.MAX_SIM
                ),
            ),
        },
        # m: links per scene. ef_construct: how many neighbours to consider when making them.
        hnsw_config=models.HnswConfigDiff(m=16, ef_construct=100),
        # Qdrant skips the index for small collections. We want it, to see how it behaves.
        optimizers_config=models.OptimizersConfigDiff(
            indexing_threshold=1000, default_segment_number=1
        ),
    )
    # An index on a fact makes filtering by it fast.
    client.create_payload_index(COLLECTION, "language", models.PayloadSchemaType.KEYWORD)
    client.create_payload_index(COLLECTION, "book_id", models.PayloadSchemaType.INTEGER)
    cards: dict[int, list] = {}
    for i, vector in zip(card_ids.tolist(), shorten(card_vectors, DIMENSIONS).tolist()):
        cards.setdefault(i, []).append(vector)
    texts = shorten(vectors, DIMENSIONS).tolist()
    client.upload_points(
        COLLECTION,
        (
            models.PointStruct(
                id=i,
                # A scene with an empty card can still be found by its text.
                vector={"text": text} | ({"card": cards[i]} if i in cards else {}),
                payload=facts[i],
            )
            for i, text in zip(ids.tolist(), texts)
        ),
        batch_size=128,
        wait=True,
    )


def wait_for_index(client: QdrantClient, seconds: int = 120) -> models.CollectionInfo:
    """The index is built in the background after the upload."""
    for _ in range(seconds * 2):
        info = client.get_collection(COLLECTION)
        if info.status == models.CollectionStatus.GREEN and info.indexed_vectors_count:
            return info
        time.sleep(0.5)
    raise TimeoutError("Qdrant did not finish the index")


def nearest(
    client: QdrantClient,
    vector: np.ndarray,
    limit: int = 30,
    cards: bool = True,
    exact: bool = True,
    ef: int = 256,
    without: tuple[int, ...] = (),
) -> list[models.ScoredPoint]:
    """The scenes closest to a story, by text and by card together. `cards=False`: text only.
    `without`: the numbers of books to leave out.

    `exact` compares the story with every scene. With 23,516 scenes that takes about 10 ms, and
    the HNSW index missed some right scenes. With far more scenes, turn it off and measure again;
    a higher `ef` finds more and takes longer.
    """
    query = vector.tolist()
    how = models.SearchParams(exact=exact, hnsw_ef=ef)
    left_out = models.FieldCondition(key="book_id", match=models.MatchAny(any=list(without)))
    rule = models.Filter(must_not=[left_out]) if without else None
    if not cards:
        return client.query_points(
            COLLECTION, query=query, using="text", limit=limit, search_params=how, query_filter=rule
        ).points
    points = client.query_points(
        COLLECTION,
        prefetch=[
            models.Prefetch(query=query, using="text", limit=DEPTH, params=how, filter=rule),
            models.Prefetch(query=[query], using="card", limit=DEPTH, params=how, filter=rule),
        ],
        query=models.RrfQuery(rrf=models.Rrf(k=RRF_K)),
        limit=limit + 10,
    ).points
    # Places 3 and 7 give the same score as 7 and 3, and Qdrant returns equal scores in any order.
    # The same story should always get the same scenes.
    return sorted(points, key=lambda p: (-p.score, p.id))[:limit]


def main() -> None:
    started = time.time()
    build(qdrant(), *load_vectors(), *load_card_vectors(), load_facts())
    info = wait_for_index(qdrant())
    print(f"{COLLECTION}: {info.points_count:,} scenes, {info.indexed_vectors_count:,} in the index")
    print(f"{time.time() - started:.1f} seconds")


if __name__ == "__main__":
    main()
