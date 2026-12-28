import pytest

from twice_told import shops
from twice_told.download import load_books
from twice_told.search import HIDDEN

SHOWN = {b["id"]: b["title"] for b in load_books() if b["id"] not in HIDDEN}


def test_every_book_has_a_line_in_the_list():
    assert {i: row["title"] for i, row in shops.EDITIONS.items()} == SHOWN


@pytest.mark.parametrize("isbn", [row["isbn"] for row in shops.EDITIONS.values() if "isbn" in row])
def test_the_last_digit_of_an_isbn_finds_typing_mistakes(isbn):
    assert len(isbn) == 13 and isbn.startswith("978")
    assert sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(isbn)) % 10 == 0


def test_no_edition_is_used_for_two_books():
    numbers = [row["isbn"] for row in shops.EDITIONS.values() if "isbn" in row]
    assert len(numbers) == len(set(numbers))


@pytest.mark.parametrize("long, short", [("9780140449136", "0140449132"), ("9780804429573", "080442957X"), ("9780743273565", "0743273567")])
def test_amazon_gets_the_short_number(long, short):
    assert shops.isbn10(long) == short


def test_a_chosen_edition():
    found = shops.links(2554, "Crime and Punishment", "Fyodor Dostoyevsky")
    assert found["free"] == "https://www.gutenberg.org/ebooks/2554"
    assert [s["url"] for s in found["shops"]] == [
        "https://bookshop.org/book/9780486415871",
        "https://uk.bookshop.org/search?keywords=Crime+and+Punishment+Fyodor+Dostoyevsky",
        "https://www.amazon.com/dp/0486415872",
    ]
    assert found["translated"]


def test_only_translated_books_get_the_warning():
    assert not shops.links(1342, "Pride and Prejudice", "Jane Austen")["translated"]


def test_a_book_without_an_edition_gets_a_search():
    assert shops.links(13415, "The Lady with the Dog", "Anton Chekhov")["translated"]
    found = shops.links(0, "Tom & Jerry", "Somebody")  # not in the list: a new book, for example
    assert [s["url"] for s in found["shops"]] == [
        "https://bookshop.org/search?keywords=Tom+%26+Jerry+Somebody",
        "https://uk.bookshop.org/search?keywords=Tom+%26+Jerry+Somebody",
        "https://www.amazon.com/s?k=Tom+%26+Jerry+Somebody",
    ]
