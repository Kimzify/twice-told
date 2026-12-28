import sqlite3

from twice_told import library, make_eval


def test_a_book_with_few_long_scenes_gives_what_it_has(monkeypatch, tmp_path):
    monkeypatch.setattr(library, "DB_PATH", tmp_path / "books.db")
    with sqlite3.connect(library.DB_PATH) as db:
        db.execute("CREATE TABLE books (id, title)")
        db.execute("CREATE TABLE passages (id, book_id, chapter, position, words, text)")
        db.executemany("INSERT INTO books VALUES (?, ?)", [(1, "Emma"), (2, "Walden")])
        books = [1] * 6 + [2] * 2
        db.executemany("INSERT INTO passages VALUES (?, ?, 1, 1, 300, 'x')", enumerate(books))
    asked = [book for _, book, *_ in make_eval.pick_candidates()]
    assert sorted(asked) == [1, 1, 1, 1, 2, 2]
    assert set(asked[:2]) == {1, 2}  # every book comes before a book comes again
