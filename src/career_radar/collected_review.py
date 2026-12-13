"""Offline review suggestions for collected descriptions, never human gold labels.

This module does not publish data or change the public extractor. Suggestions
retain exact offsets and must not be used to claim validated precision.
"""
from __future__ import annotations

import re

from career_radar.normalise import Skill

_SECTIONS = (
    ("preferred", r"nice[- ]to[- ]haves?|bonus (?:skills(?: & attributes)?|points(?: for)?)|preferred (?:qualifications|skills|experience)|what (?:will|would) (?:help you stand out|make you a great fit)|special sauce"),
    ("required", r"minimum requirements|required (?:qualifications(?:, knowledge, and job-related skills)?|skills(?: and experience)?|experience)|required(?=\s*:)|what you(?:’|')ll need(?: to thrive)?(?:\s*\(requirements\))?|what skills (?:might i|do i) need|what you can bring|what you(?:’|')ll bring|must[- ]haves?"),
    ("duties", r"(?:key |job duties and )?responsibilities|what you(?:’|')ll do|what (?:will i be doing|you will be doing)|a day in the life|what to expect|what you(?:’|')ll work on"),
    ("stack", r"our tech stack|our technology stack"),
    ("general", r"about mongodb|about us|who we are|about the company|what we offer|perks & benefits|benefits offered|equal opportunity employer|equal opportunities|pay transparency notice|candidate privacy|applicant privacy|privacy & arbitration|data privacy & arbitration|unleash your potential|the okta experience|automated employment decision tools"),
)
_SECTION_PATTERN = re.compile(
    "|".join(f"(?P<s{i}>\\b(?:{pattern})\\b)" for i, (_, pattern) in enumerate(_SECTIONS)), re.I
)
_ROLE_CUE = re.compile(r"\b(?:experience|expertise|proficiency|proficient|knowledge|ability|skilled|skills|you(?:’|')ll|you will|you have|you bring|you should|hands[- ]on|responsible for|design|develop|build|maintain|implement)\b", re.I)
_POLICY = re.compile(r"(?:candidate|applicant|recruit(?:ing|ment)|hiring)\s+(?:data\s+)?privacy|automated employment decision tools|candidate.*personal (?:data|information)|we use artificial intelligence.*hiring|review gong.s privacy|(?:you.ve applied|your application|by submitting|your rights|our candidate).{0,180}privacy (?:notice|policy)", re.I)


def _section(text: str, position: int) -> tuple[str, str]:
    previous = None
    for match in _SECTION_PATTERN.finditer(text, 0, position):
        previous = match
    if previous is None:
        return "unspecified", ""
    index = int(previous.lastgroup[1:])
    return _SECTIONS[index][0], previous.group()


def _context(text: str, start: int, end: int) -> tuple[int, int]:
    # Keep offsets in the original document; punctuation inside e.g./URLs can
    # shorten a snippet but never changes the source itself.
    period = text.rfind(". ", 0, start)
    left = max(period + 2 if period >= 0 else 0, text.rfind("\n", 0, start) + 1)
    right = text.find(". ", end)
    if right == -1:
        right = len(text)
    else:
        right += 1
    return max(left, start - 220), min(right, end + 260)


def review_occurrence(text: str, skill_id: str, start: int, end: int) -> dict:
    if not 0 <= start < end <= len(text):
        raise ValueError("Invalid source offsets")
    phrase = text[start:end]
    left, right = _context(text, start, end)
    context = text[left:right]
    section, heading = _section(text, start)
    result = dict(start=start, end=end, source_phrase=phrase, context_start=left,
                  context_end=right, source_context=context, section=section,
                  section_heading=heading, suggested_classification="uncertain",
                  suggested_decision="needs_review", reason="No clear role requirement designation.",
                  review_method="automated contextual triage; not human validation")

    def decide(kind, decision, reason):
        return {**result, "suggested_classification": kind,
                "suggested_decision": decision, "reason": reason}

    if _POLICY.search(context):
        return decide("company_or_hiring_notice", "exclude_suggestion", "Phrase occurs in a candidate/hiring notice, not role evidence.")
    # Broad aliases identify a topic, not necessarily the named skill/tool.
    if skill_id == "airflow" and phrase.casefold() == "orchestration":
        return decide("unsupported_tool_alias", "exclude_suggestion", "Generic orchestration does not establish Apache Airflow.")
    if skill_id == "customer_analytics" and phrase.casefold() in {"customer experience", "cx"}:
        return decide("unsupported_domain_alias", "exclude_suggestion", "Customer experience alone does not establish customer analytics.")
    if skill_id == "financial_analysis" and phrase.casefold() == "finance":
        return decide("ambiguous_domain_mention", "needs_review", "A department/domain name does not by itself establish financial analysis.")
    if skill_id == "mobile" and phrase.casefold() in {"kotlin", "swift"} and not re.search(r"\b(?:android|ios|mobile)\b", context, re.I):
        return decide("ambiguous_language_alias", "needs_review", "Programming language alone does not establish mobile development.")
    if skill_id == "communication" and re.search(r"inter[- ]process|tablet communication|service.to.service communication|kernel by compute|memory or communication", context, re.I):
        return decide("technical_communication_ambiguity", "needs_review", "Technical communication can refer to systems rather than an interpersonal skill.")
    # Keep optionality conservative: contradictory or negated cues are flagged.
    if re.search(r"not\s+(?:strictly\s+)?(?:required|essential|mandatory)|no\s+(?:prior\s+)?experience.*(?:required|necessary)|do(?:es)? not require", context, re.I):
        return decide("negated_or_conditional", "needs_review", "Negative/conditional wording needs scope review.")
    optional = bool(re.search(r"\bpreferred\b|\bdesirable\b|nice[- ]to[- ]have|a plus|advantage|bonus", context, re.I))
    mandatory = bool(re.search(r"\brequired\b|\bessential\b|\bmandatory\b|\bmust have\b", context, re.I))
    if optional and mandatory:
        return decide("mixed_requirement_language", "needs_review", "Required and optional cues occur together; their scope needs checking.")
    if section == "general":
        return decide("company_or_hiring_notice", "needs_review", "Latest recognised section is general company/hiring text; inspect source before excluding.")
    if optional:
        return decide("preferred", "role_evidence_suggestion", "Optional wording occurs in the source context; check which skill it qualifies.")
    if mandatory:
        return decide("required", "role_evidence_suggestion", "Explicit requirement cue occurs in source context; check its scope.")
    if section in {"required", "preferred"}:
        return decide(section, "role_evidence_suggestion", "Recognised qualification heading; inspect the exact passage and section boundary.")
    if section == "stack":
        return decide("technology_stack", "role_evidence_suggestion", "Listed stack is role context, not automatically a mandatory candidate skill.")
    if section == "duties" or _ROLE_CUE.search(context):
        return decide("role_context", "role_evidence_suggestion", "Role duties/experience wording; mandatory status is not inferred.")
    return result


def skill_occurrences(text: str, skill: Skill) -> list[dict]:
    pattern = r"(?<!\w)(?:" + "|".join(re.escape(a) for a in sorted(set(skill.aliases), key=len, reverse=True)) + r")(?!\w)"
    return [review_occurrence(text, skill.skill_id, m.start(), m.end())
            for m in re.finditer(pattern, text, re.I)]
