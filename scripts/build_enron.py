"""Build Likelihood-rat's built-in Enron corpus from the CMU release (enron_mail_20150507.tar.gz).

Usage:
    python3 scripts/build_enron.py corpus-raw/enron_mail_20150507.tar.gz public/corpus/enron.json

Procedure (documented in docs/corpus.md; every step is recorded in the output's `meta`):
 1. Read only sent-mail folders (sent, _sent_mail, sent_items) so that authorship is known.
 2. Keep an email only if its From address is the mailbox owner's main address
    (the most frequent From address in that mailbox's sent folders); this drops
    mail sent on the owner's behalf from other accounts.
 3. Keep only the author's own text: cut at the first quoted, forwarded or
    appended block (Original Message, Forwarded by, From:/To: blocks, '>' quotes,
    separator lines, 'wrote:' lines) and at a '--' signature delimiter.
 4. Drop emails with fewer than MIN_EMAIL_WORDS words and exact duplicates (per author).
 5. Mask email addresses, URLs and telephone numbers.
 6. Sort each author's emails by date, join them, and cut the stream into
    consecutive documents of exactly DOC_WORDS whitespace-delimited words.
 7. Keep authors with at least MIN_DOCS documents (each with a display name from the
   X-From header of their own emails); if an author has more than
    MAX_DOCS, keep MAX_DOCS documents evenly spaced across time.
The train/calibration/test split is NOT made here: the app makes it by author,
from a recorded random seed, so that users can see and change it.
"""
import email
import email.utils
import hashlib
import json
import re
import sys
import tarfile
from collections import Counter, defaultdict

SENT = {"sent", "_sent_mail", "sent_items"}
DOC_WORDS = 500
MIN_DOCS = 4
MAX_DOCS = 20
MIN_EMAIL_WORDS = 5

CUT = re.compile(
    r"^\s*(-{2,}\s*Original Message|-{2,}\s*Forwarded by|-{5,}|_{5,}|\*{5,}|={5,}|"
    r"From:\s|To:\s|Sent:\s|cc:\s|Subject:\s|>|.*\bwrote:\s*$|"
    r".*\bon \d{2}/\d{2}/\d{2,4} \d{1,2}:\d{2}|--\s*$)",
    re.I,
)
EMAIL_RE = re.compile(r"\b[\w.+-]+@[\w-]+(\.[\w-]+)+\b")
URL_RE = re.compile(r"\b(?:https?://|www\.)\S+", re.I)
PHONE_RE = re.compile(r"(?<!\w)(?:\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?!\w)|(?<!\w)x\d{4,5}\b")


def body_text(msg) -> str:
    if msg.is_multipart():
        raw = b"\n".join((p.get_payload(decode=True) or b"") for p in msg.walk() if p.get_content_type() == "text/plain")
    else:
        raw = msg.get_payload(decode=True) or b""
    return raw.decode("latin-1", "replace").replace("\r\n", "\n")


def own_text(body: str) -> str:
    out = []
    for line in body.split("\n"):
        if CUT.match(line):
            break
        out.append(line.rstrip())
    text = "\n".join(out).strip()
    return re.sub(r"\n{3,}", "\n\n", text)


def mask(text: str) -> str:
    text = EMAIL_RE.sub("[EMAIL]", text)
    text = URL_RE.sub("[URL]", text)
    return PHONE_RE.sub("[PHONE]", text)


def display_name(x_from: str) -> str | None:
    """'Ward, Kim S. </O=ENRON/...>' or 'Kim S Ward' -> 'Kim Ward'; 'Baughman Jr., Don' -> 'Don Baughman Jr.'; None for bare addresses."""
    x = re.sub(r"<[^>]*>|\([^)]*\)", "", x_from).replace('"', "").strip()
    if not x or "@" in x:
        return None
    if "," in x:
        last, first = x.split(",", 1)
        x = f"{first.strip()} {last.strip()}"
    words = [w for w in x.split() if not re.fullmatch(r"[A-Za-z]\.?", w)]  # drop middle initials only
    if len(words) < 2:
        return None
    name = " ".join(words)  # keeps "St. Clair", "Jr.", "III"
    return name.title() if name.isupper() or name.islower() else name


def main(src: str, dst: str) -> None:
    raw = defaultdict(list)  # user -> [(timestamp, from, text)]
    names = defaultdict(Counter)  # user -> {(from address, X-From display name): count}
    with tarfile.open(src, "r:gz") as tf:
        for m in tf:
            if not m.isfile():
                continue
            parts = m.name.split("/")
            if len(parts) < 4 or parts[0] != "maildir" or parts[2].lower() not in SENT:
                continue
            msg = email.message_from_bytes(tf.extractfile(m).read())
            try:
                ts = email.utils.parsedate_to_datetime(msg.get("Date")).timestamp()
            except Exception:
                ts = 0.0
            frm = (msg.get("From") or "").strip().lower()
            raw[parts[1]].append((ts, frm, own_text(body_text(msg))))
            names[parts[1]][(frm, display_name(msg.get("X-From") or ""))] += 1

    authors, stats = [], Counter()
    for user in sorted(raw):
        owner = Counter(f for _, f, _ in raw[user]).most_common(1)[0][0]
        seen, emails = set(), []
        for ts, frm, text in sorted(raw[user]):
            stats["emails_read"] += 1
            if frm != owner:
                stats["dropped_not_owner"] += 1
                continue
            norm = " ".join(text.split()).lower()
            if len(norm.split()) < MIN_EMAIL_WORDS:
                stats["dropped_short"] += 1
                continue
            h = hashlib.md5(norm.encode()).hexdigest()
            if h in seen:
                stats["dropped_duplicate"] += 1
                continue
            seen.add(h)
            emails.append(mask(text))
        stats["emails_kept"] += len(emails)
        # Tokens keep their trailing whitespace so line breaks survive; documents are cut at exact word counts.
        tokens = [t for e in emails for t in re.findall(r"\S+\s*", e + "\n\n")]
        docs = ["".join(tokens[i:i + DOC_WORDS]).strip() for i in range(0, len(tokens) - DOC_WORDS + 1, DOC_WORDS)]
        if len(docs) < MIN_DOCS:
            stats["authors_too_little_text"] += 1
            continue
        if len(docs) > MAX_DOCS:
            step = len(docs) / MAX_DOCS
            docs = [docs[int(i * step)] for i in range(MAX_DOCS)]
        # Display name: the most common X-From name on the owner's own emails (the id is the CMU mailbox name).
        own = Counter({n: k for (f, n), k in names[user].items() if f == owner and n})
        authors.append({"id": user, "name": own.most_common(1)[0][0] if own else user, "emails": len(emails), "docs": docs})

    meta = {
        "id": "enron",
        "name": "Enron sent email",
        "source": "CMU Enron Email Dataset, release of 7 May 2015 (https://www.cs.cmu.edu/~enron/)",
        "citation": "klimt2004",
        "register": "Corporate email, American English, c. 1999–2002",
        "procedure": {
            "folders": sorted(SENT), "owner_only": True, "quoted_text": "removed (cut at first quoted/forwarded block)",
            "min_email_words": MIN_EMAIL_WORDS, "deduplicated": True, "masked": ["[EMAIL]", "[URL]", "[PHONE]"],
            "doc_words": DOC_WORDS, "min_docs": MIN_DOCS, "max_docs": MAX_DOCS, "max_docs_selection": "evenly spaced in time",
        },
        "counts": {**stats, "authors": len(authors), "documents": sum(len(a["docs"]) for a in authors)},
        "builder": "scripts/build_enron.py",
    }
    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"meta": meta, "authors": authors}, f, ensure_ascii=False, separators=(",", ":"))
    print(json.dumps(meta["counts"], indent=1))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
