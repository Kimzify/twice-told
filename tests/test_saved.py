from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from unittest.mock import MagicMock

import pytest

from twice_told import care, saved

ROW = {"id": "a" * 32, "story": "s", "shown": [{"id": 1}], "read": [], "failed": ""}


@pytest.fixture
def file(monkeypatch, tmp_path):
    monkeypatch.setattr(saved, "FILE", tmp_path / "data" / "searches.db")
    return saved.File()


def test_save_note_and_delete(file):
    file.add(ROW)
    file.note(ROW["id"], "marks", 0, "right")
    file.note(ROW["id"], "marks", 0, None)
    file.note(ROW["id"], "votes", None, "up")
    row = file.get(ROW["id"])
    assert (row["marks"], row["votes"]) == ({"scene1": None}, {"none": "up"})
    file.delete(ROW["id"])
    assert file.all() == [] and file.get(ROW["id"]) is None


def test_stories_are_deleted_after_the_promised_time(file, monkeypatch):
    file.add(ROW)
    later = saved.now() + timedelta(days=saved.KEEP_DAYS + 1)
    monkeypatch.setattr(saved, "now", lambda: later)
    assert file.all() == []
    file.add(ROW | {"id": "b" * 32})
    assert file.get(ROW["id"]) is None


def test_the_limit_holds_when_many_come_at_once_and_starts_again_the_next_day(file, monkeypatch):
    with ThreadPoolExecutor(8) as pool:
        assert sum(pool.map(lambda _: file.take(5), range(20))) == 5
    tomorrow = saved.now() + timedelta(days=1)
    monkeypatch.setattr(saved, "now", lambda: tomorrow)
    assert file.take(5)
    assert not file.take(0)


def test_firestore_counts_and_hides_its_own_date(monkeypatch):
    firestore = pytest.importorskip("google.cloud.firestore")
    monkeypatch.setattr(firestore, "transactional", lambda f: f)
    client = MagicMock()
    doc = client.collection.return_value.document.return_value
    cloud = saved.Firestore(client)

    doc.get.return_value.to_dict.return_value = None  # the first search of the day
    assert cloud.take(2)
    client.transaction.return_value.set.assert_called_with(doc, {"used": 1})
    doc.get.return_value.to_dict.return_value = {"used": 2}
    assert not cloud.take(2)

    cloud.add(ROW)
    written = doc.set.call_args[0][0]
    assert written["expires"] - saved.now() > timedelta(days=saved.KEEP_DAYS - 1)
    doc.get.return_value.to_dict.return_value = written
    assert "expires" not in cloud.get(ROW["id"])
    cloud.note(ROW["id"], "votes", 0, "up")
    assert doc.update.call_args[0][0] == {"votes.scene1": "up"}


def test_a_broken_help_check_stops_nothing_and_prints_no_story(monkeypatch, capsys):
    def broken(story):
        raise ValueError(story)

    monkeypatch.setattr(care, "ask_gemini", broken)
    assert care.needs_help("my secret") is False
    assert "secret" not in capsys.readouterr().out
