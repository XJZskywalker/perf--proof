#!/usr/bin/env python3
"""report_lint — checks a delivery report for claims that cannot be checked.

Usage:
    python scripts/report_lint.py report.md
    python scripts/report_lint.py report.md --list-rules
    python scripts/report_lint.py report.md --style      # adds taste checks, never blocks

Exit code is non-zero only on errors. Warnings and style findings print.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

SECTIONS = {
    "结论": ["结论", "conclusion", "summary"],
    "证据": ["证据", "evidence"],
    "修了什么": ["修了什么", "fixed", "changes"],
    "没做到什么": ["没做到什么", "not done", "known issues", "limitations"],
    "怎么复现": ["怎么复现", "reproduce", "rerun", "how to rerun"],
    "下一步": ["下一步", "next steps", "next"],
}

# A quality standing where a behaviour belongs.
HYPE = [
    "显著", "大幅", "明显提升", "极大", "质的飞跃", "丝滑", "飞快", "快得多",
    "流畅", "大幅提升", "性能极佳", "完美解决",
    "blazing", "significantly", "substantially", "much faster", "lightning",
    "rocket", "seamless", "highly optimized",
]

# Hedged completion — a claim the author did not verify.
HEDGED = ["应该可以", "应该是", "理论上", "大概", "可能已经", "基本上没问题",
          "should work", "probably works", "presumably", "theoretically"]

MULTIPLE = re.compile(r"(\d+(?:\.\d+)?)\s*[×x]\b")
CONTEXT_HINTS = ["口径", "上下文", "context", "denominator", "次调用", "calls", "rounds", "轮", "req/s"]

EMPTY_KNOWN = re.compile(r"^\s*(-+|无|none|n/a|nothing)\s*$", re.IGNORECASE)

STYLE_BAD = [("emoji", re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]"), "emoji in prose"),
             ("exclamation", re.compile(r"[!！]"), "exclamation mark")]


def rules_list() -> int:
    print("report_lint — checks\n")
    print("error (exit non-zero)")
    print("  missing-section   one of the six required sections is absent")
    print("  hype              adjective standing in for a number")
    print("  hedged-claim      'should work' style claim in 结论")
    print("  multiple-no-context  a multiple with no denominator on the row or table")
    print("  no-evidence-table 证据 section contains no table")
    print("  empty-known-issues 没做到什么 is empty or a dash")
    print("\nwarn (always on)")
    print("  long-sentence     sentence over 40 CJK chars / 25 words")
    print("  todo              unresolved TODO")
    print("\nstyle (only with --style, never blocks)")
    for name, _, desc in STYLE_BAD:
        print(f"  {name:<17} {desc}")
    return 0


def split_sections(text: str) -> dict[str, list[str]]:
    """Map canonical section name -> body lines."""
    out: dict[str, list[str]] = {}
    current = None
    for line in text.splitlines():
        m = re.match(r"^#{1,4}\s*(.+?)\s*$", line)
        if m:
            title = m.group(1).strip().lower()
            current = None
            for canon, aliases in SECTIONS.items():
                if any(a.lower() in title for a in aliases):
                    current = canon
                    out.setdefault(current, [])
                    break
            continue
        if current:
            out[current].append(line)
    return out


def is_table_row(line: str) -> bool:
    return line.strip().startswith("|") and line.count("|") >= 2


def has_table(lines: list[str]) -> bool:
    return any(is_table_row(l) for l in lines)


def table_data_rows(lines: list[str]) -> int:
    """Count table body rows, ignoring header and separator."""
    rows = [l for l in lines if is_table_row(l)]
    body = [l for l in rows if not re.match(r"^\s*\|[\s:|-]+\|\s*$", l)]
    return max(0, len(body) - 1)  # minus header


def lint(path: Path, style: bool) -> int:
    text = path.read_text(encoding="utf-8", errors="replace")
    lines = text.splitlines()
    sections = split_sections(text)

    errors: list[tuple[int, str, str]] = []
    warnings: list[tuple[int, str, str]] = []

    # 1. required sections
    for canon in SECTIONS:
        if canon not in sections:
            errors.append((0, "missing-section", f"缺少「{canon}」小节"))

    # 2. hype words
    for i, line in enumerate(lines, 1):
        low = line.lower()
        for w in HYPE:
            if w in low:
                errors.append((i, "hype", f"「{w}」是形容词，换成数字"))
                break

    # 3. hedged completion in 结论
    for i, line in enumerate(sections.get("结论", []), 1):
        for w in HEDGED:
            if w in line.lower():
                errors.append((i, "hedged-claim", f"「{w}」不是结论，是没验证"))

    # 4. multiples need a denominator
    for i, line in enumerate(lines, 1):
        m = MULTIPLE.search(line)
        if not m:
            continue
        has_hint = any(h in line.lower() for h in CONTEXT_HINTS)
        if not has_hint and is_table_row(line):
            header = ""
            for j in range(i - 1, -1, -1):
                if is_table_row(lines[j]):
                    header = lines[j].lower()
                else:
                    break
            has_hint = any(h in header for h in CONTEXT_HINTS)
        if not has_hint:
            errors.append((i, "multiple-no-context", f"{m.group(0)} 没有口径，无法复核"))

    # 5. evidence section needs a table
    ev = sections.get("证据", [])
    if ev and not has_table(ev):
        errors.append((0, "no-evidence-table", "「证据」小节没有表格，只有叙述"))

    # 6. known issues must say something — a table with data rows counts
    body = sections.get("没做到什么", [])
    if "没做到什么" in sections:
        filled_rows = table_data_rows(body)
        plain = [l for l in body if l.strip() and not is_table_row(l)]
        has_prose = bool(plain) and not all(EMPTY_KNOWN.match(l) for l in plain)
        if filled_rows == 0 and not has_prose:
            errors.append((0, "empty-known-issues", "「没做到什么」为空；已知问题必须写出来"))

    # warnings
    for i, line in enumerate(lines, 1):
        if "TODO" in line:
            warnings.append((i, "todo", "未解决的 TODO"))
        plain = re.sub(r"`[^`]*`", "", line)
        cjk = len(re.findall(r"[\u4e00-\u9fff]", plain))
        if cjk > 40 and not is_table_row(line):
            warnings.append((i, "long-sentence", f"中文 {cjk} 字，超过 40"))

    style_hits: list[tuple[int, str, str]] = []
    if style:
        for i, line in enumerate(lines, 1):
            for name, pattern, desc in STYLE_BAD:
                if pattern.search(line):
                    style_hits.append((i, name, desc))

    score = max(0, 100 - 8 * len(errors) - 2 * len(warnings))
    name = path.name
    print(f"{name}: {score}/100 — {len(errors)} error, {len(warnings)} warning\n")
    for i, rule, msg in errors:
        print(f"  error   {name}:{i}  {rule:<20} {msg}")
    for i, rule, msg in warnings:
        print(f"  warn    {name}:{i}  {rule:<20} {msg}")
    for i, rule, msg in style_hits:
        print(f"  style   {name}:{i}  {rule:<20} {msg}")
    if not errors and not warnings:
        print("  clean")
    return 1 if errors else 0


def main(argv: list[str]) -> int:
    args = [a for a in argv[1:] if not a.startswith("--")]
    flags = {a for a in argv[1:] if a.startswith("--")}
    if "--list-rules" in flags:
        return rules_list()
    if not args:
        print(__doc__)
        return 2
    path = Path(args[0])
    if not path.exists():
        print(f"not found: {path}", file=sys.stderr)
        return 2
    return lint(path, style="--style" in flags)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
