import json
import os
from datetime import datetime

import pytest

from twice_told.costs import dollars_of


def test_answers_cost_the_price_of_the_day_they_were_made(tmp_path):
    files = []
    for day in (datetime(2026, 12, 31), datetime(2027, 1, 1)):
        file = tmp_path / f"{day:%Y}.json"
        file.write_text(json.dumps({"tokens_in": 1_000_000, "tokens_out": 1_000_000}))
        os.utime(file, (day.timestamp(), day.timestamp()))
        files.append(file)
    assert dollars_of(files[:1], "gemini-3.8-flash") == pytest.approx(4.50)
    assert dollars_of(files[1:], "gemini-3.8-flash") == pytest.approx(9.00)
    assert dollars_of(files[1:], "gemini-3.5-flash-lite") == pytest.approx(2.80)
