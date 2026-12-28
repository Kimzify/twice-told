"""Everything we ask Gemini goes through here: the connection, the retries, and the answers we keep.

There are two ways to ask for JSON. `ask_now` is for a person who waits. `ask_flex` costs half the price
and can take 15 minutes, for the work on the library. `ask_all` asks many questions side by side and
watches the costs.
"""

import hashlib
import json
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from functools import cache
from pathlib import Path
from threading import Lock

from twice_told.prices import FLEX

RETRY_WAITS = (5, 20, 60)  # seconds
# Half-price requests can take 15 minutes, and are turned away when Google is busy.
FLEX_TIMEOUT = 900
FLEX_HEADERS = {
    "X-Vertex-AI-LLM-Request-Type": "shared",
    "X-Vertex-AI-LLM-Shared-Request-Type": "flex",
}
FLEX_WAITS = (10, 30, 120, 300, 600)

CLIENT_LOCK = Lock()


def gemini():
    # Without the lock, threads starting together each make a client, and the spare
    # ones close the connection that the others are using.
    with CLIENT_LOCK:
        return make_client()


@cache
def make_client():
    from google import genai

    # Reads GEMINI_API_KEY, or the GOOGLE_CLOUD_* settings to pay through Google Cloud.
    return genai.Client()


class Blocked(Exception):
    """The filter of the model's maker refused to read the text or to answer."""


def blocked(e: BaseException) -> bool:
    """True if the filter of the model's maker refuses to read the text."""
    # `ask_now` uses `interactions`, which reports it as an error 400.
    codes = ("'code': 'safety'", "'code': 'prohibited_content'")
    return isinstance(e, Blocked) or (
        getattr(e, "status_code", None) == 400 and any(code in str(e) for code in codes)
    )


def ask_now(
    text: str, model: str, prompt: str, schema: dict, thinking: str = "low", timeout: int = 120
) -> tuple[dict, dict]:
    """Ask for the full price. Gives the answer, and its tokens."""
    reply = gemini().interactions.create(
        model=model,
        system_instruction=prompt,
        input=text,
        response_format={"type": "text", "mime_type": "application/json", "schema": schema},
        generation_config={"thinking_level": thinking},
        store=False,
        timeout=timeout,
    )
    if reply.status != "completed" or not reply.output_text:
        raise ValueError(f"{model} gave no answer (status: {reply.status})")
    usage = reply.usage
    return json.loads(reply.output_text), {
        "tokens_in": usage.total_input_tokens or 0,
        # Thinking is billed as output.
        "tokens_out": (usage.total_output_tokens or 0) + (usage.total_thought_tokens or 0),
    }


def ask_flex(text: str, model: str, prompt: str, schema: dict) -> tuple[dict, dict]:
    """Ask for half the price, and wait longer. Gives the answer, and its tokens and price level.

    This uses `generate_content`, because `interactions` ignored Flex on Google Cloud and took the
    full price (tried on 22 December 2026).
    """
    from google.genai import types

    reply = gemini().models.generate_content(
        model=model,
        contents=text,
        config=types.GenerateContentConfig(
            system_instruction=prompt,
            response_mime_type="application/json",
            response_json_schema=schema,
            thinking_config=types.ThinkingConfig(thinking_level="low"),
            http_options=types.HttpOptions(headers=FLEX_HEADERS, timeout=FLEX_TIMEOUT * 1000),
        ),
    )
    refused = reply.prompt_feedback and reply.prompt_feedback.block_reason
    finish = reply.candidates[0].finish_reason if reply.candidates else None
    if refused or finish in ("SAFETY", "PROHIBITED_CONTENT"):
        raise Blocked(f"{model} refused the text ({refused or finish})")
    if finish != "STOP" or not reply.text:
        raise ValueError(f"{model} gave no answer (finish: {finish})")
    usage = reply.usage_metadata
    return json.loads(reply.text), {
        "tokens_in": usage.prompt_token_count or 0,
        # Thinking is billed as output.
        "tokens_out": (usage.candidates_token_count or 0) + (usage.thoughts_token_count or 0),
        # What Google really used, which decides the price.
        "tier": FLEX if usage.traffic_type == "ON_DEMAND_FLEX" else "standard",
    }


def with_retries[T](ask: Callable[[], T], waits: tuple[int, ...] | None = None) -> T:
    """Try again after a busy server or a wrong answer, but not after a refusal."""
    for wait in (*(RETRY_WAITS if waits is None else waits), None):
        try:
            return ask()
        except Exception as e:
            # `interactions` calls it status_code, and `generate_content` calls it code.
            status = getattr(e, "status_code", None) or getattr(e, "code", None)
            refused = isinstance(e, Blocked) or (
                isinstance(status, int) and status < 500 and status not in (408, 429)
            )
            if refused or wait is None:
                raise
            time.sleep(wait)


def ask_all[K, T](
    questions: dict[K, Callable[[], T]],
    *,
    cost: Callable[[T], float],
    if_blocked: Callable[[K], T],
    at_once: int,
    max_dollars: float,
    max_failures: int,
    report: tuple[int, str],
) -> tuple[dict[K, T], dict[K, str], float]:
    """Ask many half-price questions side by side. Gives the answers, the failures and the dollars.

    Stops when the new answers cost more than `max_dollars`, or when too many questions fail.
    `report` is how often to print where we are, and what we are counting, such as (100, "chapters").
    """
    answers: dict[K, T] = {}
    failures: dict[K, str] = {}
    spent = 0.0
    every, what = report
    with ThreadPoolExecutor(at_once) as pool:
        jobs = {pool.submit(with_retries, ask, FLEX_WAITS): key for key, ask in questions.items()}
        for job in as_completed(jobs):
            key, e = jobs[job], job.exception()
            if e and blocked(e):
                answers[key] = if_blocked(key)
            elif e:
                failures[key] = f"{type(e).__name__}: {str(e)[:200]}"
            else:
                answers[key] = job.result()
                spent += cost(answers[key])
                if len(answers) % every == 0:
                    print(f"{len(answers)}/{len(questions)} {what}, ${spent:.2f} new", flush=True)
            if spent > max_dollars or len(failures) >= max_failures:
                pool.shutdown(wait=False, cancel_futures=True)
                break  # cancelled jobs never complete, so waiting for them would hang
    return answers, failures, spent


def short_code(text: str) -> str:
    """The same text always has the same code. Saved answers and vectors are named after it."""
    return hashlib.sha256(text.encode()).hexdigest()[:20]


def answer_file(folder: Path, model: str, prompt: str, schema: dict, text: str) -> Path:
    """Where the answer to exactly this question is kept, so we never pay twice."""
    return folder / model / f"{short_code(json.dumps([model, prompt, schema, text]))}.json"


def read_answer(file: Path) -> dict:
    return json.loads(file.read_text(encoding="utf-8"))


def keep_answer(file: Path, answer: dict) -> None:
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps(answer, ensure_ascii=False), encoding="utf-8")
