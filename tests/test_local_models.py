import numpy as np

from twice_told import local_models


class FakeModel:
    """Turns a text into [its length, 1], so every row can be recognised."""

    def __init__(self):
        self.calls = 0

    def encode(self, texts, **_):
        self.calls += 1
        return np.array([[len(t), 1] for t in texts], dtype=np.float32)


def test_scenes_keep_their_order_and_are_not_embedded_twice(tmp_path, monkeypatch):
    monkeypatch.setattr(local_models, "VECTORS", tmp_path)
    monkeypatch.setattr(local_models, "PART", 2)
    texts = ["ccc", "a", "eeeee", "bb", "dddd"]
    model = FakeModel()
    vectors = local_models.embed_scenes(model, "BAAI/bge-m3", texts)
    assert (vectors[:, 0] / vectors[:, 1]).round().tolist() == [3, 1, 5, 2, 4]
    assert model.calls == 3
    local_models.embed_scenes(model, "BAAI/bge-m3", texts)
    assert model.calls == 3
