"""Detect English, Urdu script, or Roman Urdu (Urdu written in Latin letters)."""

from __future__ import annotations

import re

ROMAN_URDU_WORDS = set(
    """hai hain ho raha rahi rahe hy he hay nahi nai nahin kya kia kyun kyon kaise kese kaisay kesay karna karen karein kar
    kro karo mein main mai mujhe muje hum ap aap apna apni ki ka ke ko se sy par pe bhi bohat bahut bht boht zyada ziada
    kam garam garm thanda awaaz awaz aawaz aa arha arhi rhi rha chal chalti chalta band khula masla masala theek thik
    kharab kharaab tha thi lag lagta lagti jata jati wala wali abhi phir dobara kuch koi agar lekin aur ya bata batao
    batain chahiye chahye saaf pani paani leak tez dheema halki machine ka""".split()
)
ARABIC = re.compile(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]")
DEVANAGARI = re.compile(r"[ऀ-ॿ]")


def detect_language(text: str) -> str:
    """Return 'ur' (Urdu script), 'roman_ur' or 'en'."""
    letters = [c for c in text if c.isalpha()]
    if not letters:
        return "en"
    if sum(1 for c in letters if ARABIC.match(c) or DEVANAGARI.match(c)) / len(letters) > 0.3:
        return "ur"
    words = re.findall(r"[a-z]+", text.lower())
    hits = sum(1 for w in words if w in ROMAN_URDU_WORDS and w not in {"main", "machine", "band", "leak", "par", "pe"})
    return "roman_ur" if hits >= 2 or (words and hits / len(words) >= 0.3) else "en"


LANGUAGE_NAMES = {
    "en": "English",
    "ur": "Urdu in Urdu (Nastaliq/Arabic) script",
    "roman_ur": "Roman Urdu (Urdu written in English letters, the way people text on WhatsApp)",
}
