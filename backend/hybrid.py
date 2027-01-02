"""Lokale Volltextsuche über dieselben Abschnitts-IDs wie die Vektorsuche."""
from __future__ import annotations

import re
import sqlite3
from dataclasses import dataclass, replace

from langchain_chroma import Chroma
from langchain_core.documents import Document


_STOP_WORDS = frozenset("""
    aber als am an auf aus bei bis das dem den der des die ein eine einem einer einen eines es
    für hat haben ich im in ist kann laut mir mit nach oder sind und viel viele vom von vor war was
    welche welchem welchen welcher welches wer wie wo wurde wurden zu zum zur
""".split())
_TERM = re.compile(r"[^\W_]+(?:[-./][^\W_]+|,\d+)*")
_DIGITS = re.compile(r"\d")
_LEXICAL_WEIGHT = 0.55
_PAGE_REFERENCE = re.compile(
    r"\b(?:(?:seite|page)\s*(?P<number>\d{1,5})|(?P<back>rückseite|rueckseite|back\s*side|the back)"
    r"|(?P<front>vorderseite|front side)|(?P<next>nächste[nr]? seite|next page)"
    r"|(?P<previous>vorherige[nr]? seite|previous page))\b", re.I,
)


def requested_page(question: str, current: int) -> int | None:
    match = _PAGE_REFERENCE.search(question)
    if not match:
        return None
    if match.group("number"):
        return int(match.group("number"))
    return {"front": 1, "back": 2, "next": current + 1, "previous": current - 1}[match.lastgroup]


_CLARIFICATION = re.compile(
    r"^(?:nein|korrektur|falsch|ich mein(?:e|te)|ich wollte|genauer|konkret|nicht|"
    r"no|actually|correction|i meant|i mean|to clarify|more precisely)\b", re.I,
)
_FOLLOW_UP = re.compile(
    r"^(?:and|what about|how about|when|why|how much|how many|please clarify|"
    r"und|auch|außerdem|ausserdem|dann|wieviel|wann|warum|weshalb|wie (?:viel|hoch|lange|teuer)"
    r"|was (?:kostet|kosten|kostete|kosteten))\b"
    r"|\b(?:it|that|those|them|its|their|this|there|davon|dafür|damit|dazu|darin|darauf|darüber|dort|hierzu|diese[rsnm]?|deren|dessen|"
    r"er|ihn|ihm|sie|ihnen|das alles|insgesamt|zusammen|(?:hat|war|kostet|steht|ist) (?:das|es))\b"
    r"|\b(?:mehr details|weitere details|mehr informationen|more details|weitere angaben)\b"
    r"|\bdas\s*[?.!]*$"
    r"|\b(?:der|die|den|dem|des|das) (?:rechnung|vertrag|dokument|bescheid|artikel|preis|"
    r"rechnungsnummer|rechnungsbetrag|gesamtbetrag|lieferdatum|zahlungsziel)\b",
    re.I,
)
_NEW_TOPIC = re.compile(
    r"\b(?:new topic|different question|change of subject|anderes thema|neues thema|themenwechsel|andere frage|stattdessen|im vergleich|"
    r"(?:andere|weitere|alle)[nrsm]? (?:datei|rechnung|dokument|vertrag|verträge|bescheid)\w*)\b", re.I,
)
_REFERENCE_WORDS = frozenset("""
    alles auch dann dazu dafür davon das dort insgesamt zusammen gekostet kostet kosten
    bezahlt zahlen betrag rechnungsbetrag gesamtbetrag preis summe hoch teuer wann nochmal
    diese dieser dieses diesen diesem darin dessen deren rechnung dokument datei
    mehr weitere details informationen angaben more
    nein korrektur falsch ich meinte meine nicht sondern genauer konkret bitte
    no actually correction meant mean clarify and what about how when why that this their
""".split())


@dataclass(frozen=True)
class FollowUp:
    previous_question: str
    pages: tuple[tuple[str, int], ...]
    previous_answer: str = ""
    uncited_turns: tuple[tuple[str, str], ...] = ()
    related: tuple[str, ...] = ()

    @property
    def scope(self):
        return {key for key, _ in self.pages}.union(self.related)

    def query(self, question: str) -> str:
        return "\n".join(filter(None, (self.previous_question, self.previous_answer, question)))


def is_follow_up(question: str) -> bool:
    text = question.strip()
    if not text or _NEW_TOPIC.search(text):
        return False
    if _CLARIFICATION.search(text) or _PAGE_REFERENCE.search(text) or _FOLLOW_UP.search(text):
        return True
    # Kurze Nachfragen wie „Gültig bis?“ oder „Buchungscode?“ haben oft kein Pronomen.
    return len(text.split()) <= 2 and not any(_identifier(t) for t in _terms(text))


def corrects_identifier(question: str) -> bool:
    return bool(_CLARIFICATION.search(question.strip()) and any(_identifier(t) for t in _terms(question)))


def _normalize(text: str) -> str:
    # 12.083,20 und 12083,20 sollen denselben Betrag finden.
    return re.sub(r"(?<=\d)\.(?=\d{3}(?:\D|$))", "", text.casefold())


def _terms(text: str) -> list[str]:
    return list(dict.fromkeys(t for t in _TERM.findall(_normalize(text)) if t not in _STOP_WORDS))[:64]


def _identifier(term: str) -> bool:
    return bool(_DIGITS.search(term) and (not term.isdecimal() or len(term) >= 5))


class KeywordIndex:
    """Einmal je Chroma-Index aufgebaut, unter dem RAG-Lock auch threadübergreifend nutzbar."""

    def __init__(self, store: Chroma):
        self.db = sqlite3.connect(":memory:", check_same_thread=False)
        self.db.execute("CREATE VIRTUAL TABLE chunks USING fts5(chunk_id UNINDEXED, doc_id UNINDEXED, body)")
        self.names: dict[str, set[str]] = {}
        offset = 0
        with self.db:
            while True:
                batch = store.get(include=["documents", "metadatas"], limit=1000, offset=offset)
                if not batch["ids"]:
                    break
                rows = []
                for key, meta, text in zip(batch["ids"], batch["metadatas"], batch["documents"], strict=True):
                    doc_id = meta["docId"]
                    if doc_id not in self.names:
                        self.names[doc_id] = set(_terms(meta["name"].replace(".", " ").replace("-", " ")))
                    rows.append((key, doc_id, _normalize(text)))
                self.db.executemany("INSERT INTO chunks VALUES (?, ?, ?)", rows)
                offset += len(batch["ids"])
                if len(batch["ids"]) < 1000:
                    break

    def close(self):
        self.db.close()

    def resolve(self, question: str, history: FollowUp) -> FollowUp | None:
        # Auch eine Antwort ohne Quellenmarker kann bereits zu einem neuen Thema gehören.
        context = replace(history, uncited_turns=())
        for intermediate, answer in history.uncited_turns:
            if self._changes_topic(intermediate, context):
                context = FollowUp(intermediate, (), answer)
            else:
                context = replace(context, previous_question=f"{context.previous_question}\n{intermediate}", previous_answer=answer)
        if not self._changes_topic(question, context):
            return context
        # Eine neue Kennung ersetzt das Ziel, nicht das zuletzt erfragte Merkmal.
        # Alte Nummern und die Antwort dazu dürfen die neue Suche nicht dominieren.
        if corrects_identifier(question):
            intent = _TERM.sub(lambda m: "" if _DIGITS.search(m.group()) else m.group(),
                               context.previous_question.splitlines()[-1])
            return FollowUp(intent.strip(), ())
        return None

    def _changes_topic(self, question: str, previous: FollowUp) -> bool:
        """Neue Namen, Kennungen oder Dokumenttitel haben Vorrang vor einem einleitenden „und“."""
        prior = previous.scope
        new = set(_terms(_PAGE_REFERENCE.sub(" ", question))) - _REFERENCE_WORDS
        new -= set(_terms(previous.previous_question))
        if not new:
            return False
        by_name = {key for key, terms in self.names.items() if new.intersection(terms)}
        if by_name and not prior.intersection(by_name):
            return True
        for term in new:
            if prior and self._rank([term], 1, prior):
                continue
            if _identifier(term) or (prior and self._rank([term], 1)):
                return True
        return False

    def search(self, question: str, limit: int, scope: set[str] | None = None) -> dict[str, float]:
        # FTS5 zerlegt Bindestriche. Als Phrase bleibt MM-2017-001 eine zusammenhängende Suche.
        terms = _terms(question)
        if not terms:
            return {}
        # Bei Kennungen und Beträgen darf ein häufiges Begleitwort wie „Euro“ nicht gewinnen.
        # Ohne exakten Treffer bleiben die anderen Suchbegriffe und die Vektorsuche verfügbar.
        identifiers = [t for t in terms if _identifier(t)]
        if identifiers and identifiers != terms:
            matches = self._rank(identifiers, limit, scope)
            if matches:
                return matches
        return self._rank(terms, limit, scope)

    def _rank(self, terms: list[str], limit: int, scope: set[str] | None = None) -> dict[str, float]:
        query = " OR ".join(f'"{term}"' for term in terms)
        ids = tuple(scope or ())
        restriction = f" AND doc_id IN ({','.join('?' for _ in ids)})" if ids else ""
        rows = self.db.execute(
            f"SELECT chunk_id, -rank FROM chunks WHERE chunks MATCH ?{restriction} ORDER BY rank LIMIT ?",
            (query, *ids, limit),
        ).fetchall()
        # FTS5 liefert negative BM25-Werte. Für die Fusion zählt die Stärke relativ zum besten Treffer.
        return {key: score / rows[0][1] for key, score in rows}


def search(store: Chroma, keywords: KeywordIndex, question: str, top_k: int,
           follow_up: FollowUp | None = None) -> list[tuple[Document, float]]:
    """Beide Suchwege auf denselben Dokumenten ausführen, erst nach der Fusion auf Top-K kürzen."""
    limit = top_k * 4
    scope = follow_up.scope if follow_up else set()
    query = follow_up.query(question) if follow_up else question
    where = {"docId": {"$in": sorted(scope)}} if scope else None
    vectors = store.similarity_search_with_score(query, k=limit, filter=where)
    # Innerhalb einer bekannten Datei nach dem neuen Detail suchen, auch auf anderen Seiten.
    # Frühere Modellantworten helfen der Vektorsuche, sind aber keine verlässlichen Kennungen.
    lexical_query = question
    if follow_up and not scope and not any(_identifier(t) for t in _terms(question)):
        lexical_query = f"{question}\n{follow_up.previous_question}"
    lexical = keywords.search(lexical_query, limit, scope)
    documents = {doc.id: doc for doc, _ in vectors}
    semantic = {doc.id: 1 / (1 + max(0.0, distance)) for doc, distance in vectors}

    # Ein seltener exakter Treffer kann auch außerhalb der Vektortreffer liegen.
    scores = semantic
    if lexical:
        scores = {
            key: (1 - _LEXICAL_WEIGHT) * semantic.get(key, 0.0) + _LEXICAL_WEIGHT * lexical.get(key, 0.0)
            for key in semantic.keys() | lexical.keys()
        }
    best = sorted(scores, key=lambda key: (-scores[key], key))[:top_k]
    missing = [key for key in best if key not in documents]
    if missing:
        documents.update((doc.id, doc) for doc in store.get_by_ids(missing))
    return [(documents[key], round(scores[key], 4)) for key in best if key in documents]
