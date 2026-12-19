import numpy as np

from twice_told import embed
from twice_told.download import in_order


def test_only_new_texts_are_embedded_and_every_vector_stays_with_its_text(tmp_path, monkeypatch):
    monkeypatch.setattr(embed, "VECTORS", tmp_path)
    path, asked = tmp_path / "v.npz", []

    def fake(texts, kind):
        asked.extend(texts)
        return np.array([[len(t), 0.0] for t in texts], dtype=np.float32)

    embed.embed_saved([1, 2], ["aaa", "b"], path, fake)
    # A new book comes in between, and a text appears twice.
    embed.embed_saved([1, 2, 3, 4], ["aaa", "cc", "b", "aaa"], path, fake)
    saved = np.load(path)
    assert saved["ids"].tolist() == [1, 2, 3, 4]
    assert saved["vectors"][:, 0].tolist() == [3, 2, 1, 3]
    assert sorted(asked) == ["aaa", "b", "cc"]


def test_books_of_a_later_batch_come_last():
    assert in_order([{"id": 5}, {"id": 1, "batch": 2}, {"id": 3}]) == [3, 5, 1]
