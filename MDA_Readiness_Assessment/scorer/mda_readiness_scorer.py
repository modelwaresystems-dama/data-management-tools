#!/usr/bin/env python3
"""
MDA Dataset & Metadata Readiness Scorer
=======================================
Ingests completed MDA response workbooks (.xlsx) from a Responses folder and
scores the content against the readiness requirements D1-D13, M1-M10, C1-C5.

Two layouts are recognised:
  * "mda_pack"  - the MDA Metadata Pack template (02 Dataset Metadata sheet(s)
                  with Code / Your response / Provided? columns, 03 Schema,
                  05 Classification, 06 Evidence Index, 00 Transmittal).
  * "data_pack" - the 15-requirement Initial Data Pack layout (a Dataset
                  Register sheet with "[Req N]" column headers, Field
                  Catalogue, Supporting Docs Tracker, Classification Scheme,
                  Synthetic Samples). Its columns are mapped onto D/M/C codes.

Each requirement is scored Met (2) / Partial (1) / Not met (0) / N/A by
checking the response for the elements its acceptance criterion asks for.
This is an automated FIRST PASS: an assessor confirms every result.

Determination (presence-based, same precedence as the assessor console):
  Not ready        - an applicable blocking requirement is Not met
  Ready with gaps  - a blocking requirement is Partial, or any mandatory
                     requirement is Partial / Not met
  Ready            - everything applicable is Met
Blocking set: D4, D5, D7, D12, M2, M4 always; C1 when personal, sensitive or
health data; C2 when personal, critical or health data; C3 when exchanged
over public networks.

Usage:
  python mda_readiness_scorer.py "<Responses folder>" [--out "<folder>"]
                                 [--include-examples] [--force]
Outputs (default <Responses>/Scored/):
  <workbook>__SCORED.xlsx, <workbook>__SCORED.json, Scoring_Register.xlsx

Modelware Systems. Requirements model per the MDA Readiness Assessment
methodology; definitions source: DM Artefact Metamodel (5W1H), Modelware Systems.
"""

__version__ = "1.7.3"
__updated__ = "2026-12-31"

import argparse
import datetime as dt
import json
import os
import io
import re
import sys
import math
from collections import Counter

try:
    import openpyxl
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
except ImportError:  # pragma: no cover
    sys.exit("openpyxl is required: pip install openpyxl")

SAST = dt.timezone(dt.timedelta(hours=2), "SAST")

# --------------------------------------------------------------------------
# Requirement model
# --------------------------------------------------------------------------
# Each element: (key, label, regex or callable, required?, ask-if-missing)
I = re.I

def rx(p):
    return re.compile(p, I)

EMAIL = r"[\w.+-]+@[\w-]+\.[\w.]+"
PHONE = r"\+?\d[\d \-]{7,}\d"
YEAR = r"\b(19|20)\d\d\b"
DATE = r"\b(19|20)\d\d-\d\d(-\d\d)?\b|\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(19|20)\d\d\b"
FREQ = r"daily|nightly|weekly|fortnight|monthly|quarterly|annual|yearly|real[- ]?time|event[- ]?driven|continuous|hourly|on (each|every)|per (employer )?(cycle|transaction)|batch"
VOLUME = r"\d[\d,.]*\s*(k|m|bn|million|thousand|rows?|records?|entries|gb|mb|tb|kb)\b|~\s*\d|approx\w*\.?\s*\d|estimate\w*[^.]{0,40}\d"

REQS = [
    # code, name, part, obligation, blocking, blockingIf, elements
    ("D1", "Dataset identity", "A", "Mandatory", False, [], [
        ("name", "official name", r"\w", True, "Give the dataset's official name."),
        ("desc", "plain description", lambda t, x: len(t.split()) >= 8 or bool(x.get("description")), True,
         "Add a short plain-language description of the dataset."),
        ("id", "identifier", lambda t, x: bool(x.get("identifier")) or bool(re.search(r"\bID\b|identifier|\b[A-Z]{2,}-[A-Z0-9]+(-[A-Z0-9]+)*\b", t)), False,
         "Give the dataset an identifier (for example MDA-DATASET-001)."),
    ]),
    ("D2", "Purpose and mandate use", "A", "Mandatory", False, [], [
        ("purpose", "purpose stated", r"\b(purpose|for |used (to|for)|register|monitor|administer|support|enable|determine|maintain|calculate|identify|track|manage|assess|record|reconcile|process)", True,
         "State what the dataset is for."),
        ("process", "process / service / users", r"process|service|users?|consumers?|department|division|ministry|unit|team|reporting|forecast|administration|onboarding|payroll|servicing|enquir|collection|remittance", True,
         "Name the business process or service it supports and its main users."),
    ]),
    ("D3", "Nomination rationale", "A", "Mandatory", False, [], [
        ("priority", "priority / importance", r"high|medium|low|priority|core|critical|key|important", True,
         "State how important the dataset is to the mandate (priority)."),
        ("why", "why it was chosen", r"representative|mandate|because|underpin|example|divers|core to|chosen|selected|covers|central", True,
         "Explain why this dataset was nominated and what makes it a good example."),
    ]),
    ("D4", "Ownership and contacts", "A", "Mandatory", True, [], [
        ("owner", "data owner", r"owner|director|head of|department|commissioner|manager|division", True,
         "Name the Data Owner (role and person)."),
        ("custodian", "steward / custodian / technical contact", r"steward|custodian|ict|dba|technical|support|it (department|unit)|administrator", True,
         "Name the steward/custodian and a technical contact."),
        ("contact", "reachable contact (email or phone)", rx(EMAIL + "|" + PHONE), True,
         "Give reachable contact details (email or phone) for the owner and steward."),
    ]),
    ("D5", "Source and authoritativeness", "A", "Mandatory", True, [], [
        ("system", "source system", r"system|database|\bdb\b|application|portal|sql|erp|\bnav\b|platform|register|online|server", True,
         "Name the source system the data comes from."),
        ("authority", "authority status", r"authoritative|system of record|master|original|copy|derived|replica|golden|primary record", True,
         "State whether this is the authoritative record or a copy/derived version."),
    ]),
    ("D6", "Subject/entity coverage", "A", "Mandatory", False, [], [
        ("subjects", "subjects / entities", lambda t, x: len(t.split()) >= 3, True,
         "List the main subjects, people or events the data records."),
        ("keys", "identifying fields", r"\bkey\b|identifier|\bid\b|number|\bno_?\b|code|tpin|nrc|reference", True,
         "Name the fields that identify each subject (business keys)."),
    ]),
    ("D7", "Structure and schema", "A", "Mandatory", True, [], [
        ("fields", "field list", lambda t, x: x.get("fields", 0) >= 3 or bool(re.search(r"\b\d+ fields\b", t, I)), True,
         "Supply a field list (data dictionary) for the dataset."),
        ("meaning", "field meanings", lambda t, x: x.get("fields_meaning", 0) >= 3 or bool(re.search(r"meaning|definition|description", t, I)), True,
         "Give the business meaning of each field."),
        ("types", "datatypes", lambda t, x: x.get("fields_type", 0) >= 3 or bool(re.search(r"datatype|data type|\btypes?\b", t, I)), True,
         "Give the datatype of each field."),
        ("keys", "key indicators", lambda t, x: x.get("fields_key", 0) >= 1 or bool(re.search(r"\bkeys?\b|\bpk\b|primary", t, I)), True,
         "Mark which fields are keys (PK/FK/business key)."),
    ]),
    ("D8", "Representation and volume", "A", "Mandatory", False, [], [
        ("format", "file / storage format", r"csv|xml|json|sql|table|relational|parquet|excel|xlsx|pdf|structured|database|postgres|text file", True,
         "State the format the data is held or supplied in."),
        ("volume", "approximate size", rx(VOLUME), True,
         "Give the approximate number of records and size."),
    ]),
    ("D9", "Coverage and history", "A", "Mandatory (N/A allowed)", False, [], [
        ("period", "time period covered", rx(YEAR), True,
         "State the time period covered and how far back it goes."),
        ("scope", "scope / exclusions", r"national|exclud|grain|covers|all |region|province|district|from|since|range|nationwide|institution", False,
         "State the coverage (areas/organisations) and anything left out."),
    ]),
    ("D10", "Origination", "A", "Mandatory", False, [], [
        ("activity", "originating activity", r"captur|collect|submi|registration|application|survey|derived|entered|form|upload|scann|generated|received", True,
         "Describe how the data is collected or produced."),
        ("upstream", "upstream input", r"portal|form|system|from|api|employer|member|source|applicant|feed|integration|document", True,
         "Name the main upstream input or source."),
    ]),
    ("D11", "Refresh and timeliness", "A", "Mandatory", False, [], [
        ("freq", "update frequency", rx(FREQ), True,
         "State how often the data is updated."),
        ("currency", "last-updated / currency date", r"last (update|refresh|load)|as at|as of|" + DATE, True,
         "Give the date of the last update."),
        ("delay", "known delays", r"delay|lag|latency|within|\bdays?\b|\bhours?\b|same day|immediate", False,
         "State any delay between an event and it appearing in the data."),
    ]),
    ("D12", "Representative sample", "A", "Mandatory", True, [], [
        ("sample", "extract or substitute", r"sample|extract|synthetic|masked|redacted|substitute", True,
         "Provide a representative extract, or a masked/synthetic substitute."),
        ("count", "record count", lambda t, x: x.get("sample_rows", 0) > 0 or bool(re.search(r"\d[\d,]*[- ]?(row|record)", t, I)), True,
         "State the record count of the sample."),
        ("masking", "masking / de-identification", r"mask|hash|synthetic|redact|de-?identif|pseudonym|fictitious|removed|anonymi", True,
         "State how the sample is masked or de-identified (or that it is raw and approved)."),
        ("approval", "owner approval", r"approv|signed off|authori[sz]ed by|sign-off", True,
         "Confirm the Data Owner approved the sample, with date."),
        ("period", "sample period", rx(YEAR), False,
         "State the period the sample covers."),
    ]),
    ("D13", "Sharing and dependency context", "A", "Mandatory (N/A allowed)", False, [], [
        ("direction", "who it is exchanged with", r"receiv|from|send|export|\bto\b|inbound|outbound|import|exchange|share", True,
         "Name who you receive the data from and who you send it to."),
        ("method", "exchange method", r"\bapi\b|sftp|file|portal|vpn|integration|interface|email|batch|router|exchange|gateway", True,
         "State the exchange method (file, API, portal) for each flow."),
        ("agreement", "agreement", r"mou|agreement|\bdsa\b|\bsla\b|contract", False,
         "Name the agreement covering each exchange."),
    ]),
    ("M1", "Business metadata", "B", "Mandatory", False, [], [
        ("desc", "plain description", lambda t, x: len(t.split()) >= 10 and not re.fullmatch(r"\s*see [dm]\d+\.?\s*", t, I), True,
         "Write a plain-language description a non-technical colleague would understand."),
        ("context", "business context", r"purpose|used|for |register|service|process|consumer|users?|support|administ|maintain|identify", True,
         "Add the business context (what it is for, who uses it)."),
    ]),
    ("M2", "Technical metadata", "B", "Mandatory", True, [], [
        ("schema", "schema / field types", lambda t, x: x.get("fields_type", 0) >= 3 or bool(re.search(r"schema|dictionary|field|column|table", t, I)), True,
         "Supply the schema with field types."),
        ("keys", "keys", lambda t, x: x.get("fields_key", 0) >= 1 or bool(re.search(r"\bkeys?\b|\bpk\b|identifier|primary", t, I)), True,
         "Identify the keys."),
        ("format", "format / encoding", r"csv|utf|format|sql|encoding|json|xml|relational|structured|postgres", False,
         "State the format and encoding."),
        ("aligned", "schema matches sample", lambda t, x: x.get("sample_rows", 0) > 0 or bool(re.search(r"align|sample|consistent|matches", t, I)), True,
         "Show that the schema matches the sample extract."),
    ]),
    ("M3", "Operational metadata", "B", "Mandatory", False, [], [
        ("source", "source", r"source|system|database|\bdb\b|sql|portal|nav\b|online", True,
         "Name the operational source."),
        ("schedule", "update schedule", rx(FREQ), True,
         "State the update schedule."),
        ("size", "size", rx(VOLUME), True,
         "Give the current size (records)."),
        ("last", "last update", r"last|as at|as of|" + DATE, False,
         "Give the last-update date."),
        ("version", "version / status", r"version|\bv\d|status|live|production", False,
         "Give the version or operational status."),
    ]),
    ("M4", "Governance / stewardship", "B", "Mandatory", True, [], [
        ("owner", "accountable owner", r"owner|director|head of|department|manager|commissioner|division", True,
         "Name the accountable owner."),
        ("steward", "steward / custodian", r"steward|custodian|ict|dba|support|administrator", True,
         "Name the steward or custodian."),
        ("route", "issue contact route", rx(EMAIL + "|" + PHONE + r"|issues? (to|contact)|helpdesk|service desk"), True,
         "Give a contact route for raising data issues (email/phone)."),
    ]),
    ("M5", "Data sensitivity classification", "B", "Mandatory", False, [], [
        ("label", "classification label", r"public|internal|confidential|restricted|secret|unclassified|sensitive|highly protected", True,
         "Give the classification label held as metadata."),
        ("level", "Government level 1-4", r"level\s*[1-4]|\b[1-4]\s*\((public|internal|confidential|secret)|four-level", True,
         "Map the label to the Government four-level scale (Level 1-4)."),
        ("flags", "overlay flags (personal / sensitive / health / critical)", lambda t, x: x.get("flags_set", False) or bool(re.search(r"personal|pii|sensitive|health|biometric|critical", t, I)), True,
         "Set the overlay flags: personal, sensitive, health, critical, public-network."),
        ("restrict", "access / handling restrictions", r"access|role|restrict|need[- ]to[- ]know|encrypt|mask|least privilege|handling", True,
         "State the access and handling restrictions."),
    ]),
    ("M6", "Data-quality metadata", "B", "Mandatory", False, [], [
        ("issues", "known issues (or none known)", r"issue|missing|duplicat|error|defect|gap|inconsisten|typo|reconcil|cleans|no (material|known) issues|unavailable", True,
         "List known data-quality issues, or state none are known."),
        ("rules", "existing checks / rules", r"check|rule|validat|control|detection|threshold|mandatory|format|reconcil|totals", True,
         "List the existing quality checks or rules."),
        ("report", "quality report", r"report|dashboard|scorecard|dq-\d", False,
         "Attach any quality report."),
    ]),
    ("M7", "Lifecycle / retention", "B", "Mandatory", False, [], [
        ("rule", "retention rule or 'not determined'", r"\d+\s*(years?|months?)|permanent|indefinite|retain|retention|disposal|not determined", True,
         "State the retention or disposal rule, or 'not determined'."),
        ("ref", "schedule / basis reference", r"schedule|policy|\bact\b|rs-\d|records|regulation|s\.\s?\d+", False,
         "Reference the retention schedule or legal basis."),
        ("review", "next review date", r"review|" + DATE, False,
         "Give the next review date."),
    ]),
    ("M8", "Reference / master / identifier", "B", "Mandatory (N/A allowed)", False, [], [
        ("codes", "code lists / identifier schemes", r"code|list|identifier|scheme|format|iso|reference|number", True,
         "List the code lists and identifier schemes used."),
        ("source", "owner / source / version", r"\bv\d|version|owner|source|issued|standard|from|\d{3,}|9{3,}|format", True,
         "State where each code list comes from and its version or format."),
    ]),
    ("M9", "Interoperability / exchange", "B", "Mandatory (N/A allowed)", False, [], [
        ("iface", "interface", r"interface|\bapi\b|sftp|portal|integration|exchange|gateway|router|vpn|file", True,
         "Name each interface or exchange."),
        ("party", "counterparty", r"with|to |from|ministry|agency|bank|provider|employer|zamstats|pmec|\b[A-Z]{3,}\b", True,
         "Name the other party for each exchange."),
        ("fmt", "format", r"csv|xml|json|api|file|payload|sql|iso", True,
         "State the exchange format."),
        ("freq", "frequency", rx(FREQ), False,
         "State how often each exchange runs."),
        ("std", "mapping / standard", r"mapping|standard|iso|schema|specification", False,
         "State the mapping or standard used."),
    ]),
    ("M10", "Provenance / lineage", "B", "Mandatory (source level)", False, [], [
        ("origin", "origin", r"origin|source|captur|from|submi|registration|portal|system", True,
         "State where the data originates."),
        ("steps", "main steps to current form", r"→|->|then|validat|process|integrat|feed|load|transform|steps|lineage|routed|posted|via|into", True,
         "Describe the main steps from source to the current dataset (a simple lineage)."),
    ]),
    ("C1", "Privacy and DPC readiness", "C", "Mandatory (N/A allowed)", False, ["personal", "sensitive", "health"], [
        ("reg", "DPC registration", r"registration|registered|dpc", False, "Confirm Data Protection Commissioner registration."),
        ("rop", "record of processing", r"record of processing|ropa|processing record", False, "Provide the record of processing."),
        ("dpia", "DPIA", r"dpia|impact assessment|data protection assessment", False, "Provide a DPIA."),
        ("dpo", "named DPO", r"\bdpo\b|data protection officer", False, "Name the Data Protection Officer."),
        ("breach", "breach process", r"breach|incident", False, "Describe the 24-hour breach-notification process."),
    ]),
    ("C2", "Hosting / data residency", "C", "Mandatory (N/A allowed)", False, ["personal", "critical", "health"], [
        ("where", "hosting location", r"hosted|data cent(re|er)|on-?prem|cloud|server|premises", True,
         "State where the data and backups are hosted."),
        ("zm", "in-country confirmation", r"zambia|lusaka|in-country|in country|local", True,
         "Confirm the data and backups are held in Zambia."),
    ]),
    ("C3", "Machine-readable + metadata", "C", "Mandatory (N/A allowed)", False, ["publicNetwork"], [
        ("mr", "machine-readable format", r"csv|xml|json|\bapi\b|machine|payload", True,
         "Confirm the exchanged data is machine-readable (format)."),
        ("meta", "metadata travels with it", r"metadata|dictionary|schema|specification", True,
         "Confirm metadata (dictionary/schema) travels with the data."),
    ]),
    ("C4", "Data-sharing basis", "C", "Mandatory (N/A allowed)", False, [], [
        ("agree", "agreement per flow", r"mou|\bdsa\b|\bsla\b|agreement|contract", True,
         "Provide the agreement (DSA/MoU/SLA) for each sharing flow."),
        ("basis", "lawful basis / officer", r"lawful|basis|act|section|s\.\s?\d+|officer|coordinat", False,
         "State the lawful basis and the coordinating officer."),
    ]),
    ("C5", "Statutory registers maintained", "C", "Mandatory (N/A allowed)", False, [], [
        ("reg", "register named", r"register", True, "List the registers kept under written law."),
        ("cite", "section citation", r"\bs\.\s?\d+|section\s+\d+|\bact\b", True, "Cite the section of the Act that requires each register."),
    ]),
]
REQ_INDEX = {r[0]: r for r in REQS}
ALWAYS_BLOCKING = {"D4", "D5", "D7", "D12", "M2", "M4"}

PLACEHOLDER = re.compile(
    r"^\s*(\(?not (provided|given|known|supplied)\)?|tbc|tbd|n/?a|none|nil|unknown|not sure\.?|unsure\.?|"
    r"see [dm]\d+\.?|to follow\.?|sample to follow\.?|-+|\?+|pending\.?|not yet available\.?)\s*\.?\s*$", I)
HEDGE = re.compile(r"\bTBC\b|to be confirmed|not sure|unsure|not known|to follow|pending|not yet (supplied|available|documented)|unclear", I)


def norm(v):
    if v is None:
        return ""
    if isinstance(v, (dt.datetime, dt.date)):
        return v.strftime("%Y-%m-%d")
    s = str(v).strip()
    return re.sub(r"\s+", " ", s)


# --------------------------------------------------------------------------
# Scoring one requirement
# --------------------------------------------------------------------------
def score_requirement(code, text, status="", extra=None):
    extra = extra or {}
    _, name, part, oblig, _, _, elements = REQ_INDEX[code]
    text = norm(text)
    st = status.lower()
    res = {"code": code, "name": name, "part": part, "obligation": oblig, "provided": status,
           "response": text, "found": [], "missing": [], "asks": [], "notes": []}

    na_allowed = "n/a" in oblig.lower()
    if st.startswith("not applicable"):
        reason = re.sub(r"^\(?not applicable\)?[:,.\s-]*", "", text, flags=I)
        if na_allowed and len(reason.split()) >= 4 and not PLACEHOLDER.match(reason):
            res.update(result="N/A", score=None)
            res["notes"].append("Not applicable, with a reason.")
            return res
        res["notes"].append("Marked Not applicable without a usable reason." if na_allowed
                            else "Not applicable is not allowed for this requirement.")
        res["asks"].append("Answer the requirement, or give the reason it does not apply.")
        res.update(result="Not met", score=0)
        res["missing"] = [e[1] for e in elements if e[3]]
        return res

    blank = (not text) or bool(PLACEHOLDER.match(text))
    hedged = bool(HEDGE.search(text))
    for key, label, test, required, ask in elements:
        ok = False
        if not blank:
            if callable(test):
                ok = bool(test(text, extra))
            else:
                pat = test if hasattr(test, "search") else re.compile(test, I)
                ok = bool(pat.search(text))
        elif callable(test) and extra:
            ok = bool(test("", extra))
        if ok:
            res["found"].append(label)
        elif required:
            res["missing"].append(label)
            res["asks"].append(ask)
        else:
            res["missing"].append(label + " (optional)")

    req_total = sum(1 for e in elements if e[3])
    req_found = sum(1 for e in elements if e[3] and e[1] in res["found"])

    if code == "C1":  # checklist-style: count DPA duties evidenced
        n = len(res["found"])
        result = "Met" if n >= 3 else ("Partial" if n >= 1 else "Not met")
        if n < 5:
            res["asks"] = [e[4] for e in elements if e[1] not in res["found"]]
        res["notes"].append("Derived DPA checklist; the official DPC checklist is still pending.")
    elif blank and req_found == 0:
        result = "Not met"
    elif req_found == req_total:
        result = "Met"
    elif req_found == 0:
        result = "Not met" if len(text.split()) < 6 else "Partial"
    else:
        result = "Partial"

    if st.startswith("not yet available"):
        result = "Not met"
        res["notes"].append("MDA marked this Not yet available.")
        if not res["asks"]:
            res["asks"] = [e[4] for e in elements if e[3]]
    if hedged and result == "Met":
        result = "Partial"
        res["notes"].append("Answer contains TBC / unconfirmed wording.")
    if code == "M7" and re.search(r"not determined", text, I):
        res["notes"].append("Recorded as 'not determined', which the criterion accepts; flag for follow-up.")
    if st.startswith("provided (restricted)"):
        res["notes"].append("Evidence exists but is restricted.")

    res["result"] = result
    res["score"] = {"Met": 2, "Partial": 1, "Not met": 0}[result]
    if result == "Met":
        res["asks"] = []
    elif not res["asks"]:
        res["asks"] = ["Confirm the items still marked TBC or unconfirmed in this answer."]
    return res


# --------------------------------------------------------------------------
# Dataset-level roll-up
# --------------------------------------------------------------------------
NEG = re.compile(r"\b(no|not|unsure|unknown|none|without|n/a)\b", I)


def detect_flags(texts):
    # read flags clause by clause and skip negated clauses ("unsure whether this holds personal data")
    clauses = []
    for x in texts:
        clauses += [c for c in re.split(r"[;.|\n]", x or "") if c.strip() and not NEG.search(c)]
    t = " ".join(clauses)
    return {
        "personal": bool(re.search(r"personal|\bpii\b|\bnrc\b|date of birth|names?\b|address|phone|identity", t, I)),
        "sensitive": bool(re.search(r"sensitive personal|biometric|ethnic|religio|politic|trade[- ]union|genetic", t, I)),
        "health": bool(re.search(r"health|medical|invalidity|disab", t, I)),
        "critical": bool(re.search(r"critical information|critical infrastructure", t, I)),
        "publicNetwork": bool(re.search(r"public network|internet|online portal|\.org\.zm|\.gov\.zm|web portal", t, I)),
    }


def rollup(ds):
    flags = ds["flags"]
    reqs = ds["requirements"]
    blocking = []
    for r in reqs:
        spec = REQ_INDEX[r["code"]]
        b = r["code"] in ALWAYS_BLOCKING or any(flags.get(f) for f in spec[5])
        r["blocking"] = b
        if b:
            blocking.append(r)
        if b and r["result"] == "N/A" and spec[5]:
            r["notes"].append("Claimed N/A, but the dataset's flags make this requirement apply.")
            r["result"], r["score"] = "Not met", 0
    applicable = [r for r in reqs if r["result"] != "N/A"]
    pts = sum(r["score"] for r in applicable)
    mx = 2 * len(applicable)
    blk_fail = [r["code"] for r in blocking if r["result"] == "Not met"]
    blk_part = [r["code"] for r in blocking if r["result"] == "Partial"]
    gaps = [r["code"] for r in applicable if r["result"] != "Met"]
    if blk_fail:
        det = "Not ready"
    elif blk_part or gaps:
        det = "Ready with gaps"
    else:
        det = "Ready"
    parts = {}
    for p in "ABC":
        pr = [r for r in applicable if r["part"] == p]
        parts[p] = round(100 * sum(r["score"] for r in pr) / (2 * len(pr)), 1) if pr else None
    ds["summary"] = {
        "determination": det,
        "score_pct": round(100 * pts / mx, 1) if mx else None,
        "part_pct": parts,
        "met": sum(1 for r in reqs if r["result"] == "Met"),
        "partial": sum(1 for r in reqs if r["result"] == "Partial"),
        "not_met": sum(1 for r in reqs if r["result"] == "Not met"),
        "na": sum(1 for r in reqs if r["result"] == "N/A"),
        "blocking_not_met": blk_fail,
        "blocking_partial": blk_part,
        "flags_on": [k for k, v in flags.items() if v],
    }
    reasons = []
    if blk_fail:
        reasons.append("Blocking evidence missing: " + ", ".join(
            f"{c} {REQ_INDEX[c][1]}" for c in blk_fail) + ".")
    if blk_part:
        reasons.append("Blocking evidence incomplete: " + ", ".join(
            f"{c} {REQ_INDEX[c][1]}" for c in blk_part) + ".")
    other = [c for c in gaps if c not in blk_fail + blk_part]
    if other:
        reasons.append("Other gaps: " + ", ".join(other) + ".")
    ds["summary"]["reasons"] = " ".join(reasons) or "All applicable requirements met."
    return ds


# --------------------------------------------------------------------------
# Reader 1: MDA Metadata Pack template layout
# --------------------------------------------------------------------------
def cells(ws):
    return [[c for c in row] for row in ws.iter_rows(values_only=True)]


# Responses from the worked TPIN example (template "Example" sheets and the completed example pack).
# An MDA answer that copies one of these, or names the example's TPIN/TaxOnline facts, is not evidence (v1.5.3).
EXAMPLE_RESPONSES = {
"D1": [
"Taxpayer Register (TPIN). Alias: Taxpayer Master. ID: ZRA-TPIN-001.",
"Vehicle Registry extract."
],
"D2": [
"Registers all taxpayers for assessment & collection (VAT, PAYE, CIT). Consumers: ZRA Domestic Taxes; MoFNP revenue forecasting.",
"Vehicle data."
],
"D3": [
"High priority; core to the revenue mandate; representative large administrative transactional dataset.",
"It was quick to export."
],
"D4": [
"Data Owner: Director Domestic Taxes. Business Data Steward: J. Mwale (j.mwale@zra.org.zm). Technical contact: DBA team.",
"Only \"IT department\", no named person or contact."
],
"D5": [
"Authoritative system of record, TaxOnline (ZRA). Not a copy or derived product.",
"A copy from the reporting system; not sure if authoritative."
],
"D6": [
"Subjects: taxpayers (natural persons & legal entities). Events: registration, returns, assessments. Business key: TPIN.",
"Vehicles and owners."
],
"D7": [
"See 03 Schema & Dictionary, 8 fields with meaning, datatype and keys.",
"(not provided)"
],
"D8": [
"CSV, UTF-8, ~4.2M rows, ~1.1 GB, partitioned by tax year.",
"CSV."
],
"D9": [
"Covers 2015-2025, national; grain: individual taxpayer; excludes pre-2015 archived records.",
"Recent data."
],
"D10": [
"Captured at e-registration / e-filing; upstream input: taxpayer self-service portal.",
"From the system."
],
"D11": [
"Updated nightly; last refresh 2026-10-24; published monthly.",
"Updated sometimes."
],
"D12": [
"Obfuscated 1,000-row extract of 2025 production records, stratified by taxpayer type and town, with defective records kept. TPIN and NRC replaced by keyed deterministic tokens (HMAC, key held by ZRA ICT Security, not submitted); names by consistent lookup substitution. No cleansing, deduplication or imputation before extraction. Source-versus-submission profile report PROFILE-01 and obfuscation manifest MASK-01 attached. Release approved by Data Owner 2026-10-20; README included.",
"Sample to follow."
],
"D13": [
"Receives NRC data from Dept of National Registration; exports monthly aggregates to ZamStats via SFTP (MOU in place)."
],
"M1": [
"Plain description present (see D1/D2), non-circular, with purpose, subjects and consumers.",
"See D2."
],
"M2": [
"Schema in 03 tab aligns materially with the sample extract.",
"(not provided)"
],
"M3": [
"Source TaxOnline; nightly refresh; last 2026-10-24; ~4.2M rows; version 2025.3.",
"Not sure of the refresh."
],
"M4": [
"Owner / steward / custodian / approver named (see D4); issues to dataquality@zra.org.zm.",
"IT department; no issue contact."
],
"M5": [
"Confidentiality Level 3 (Confidential) on the Government four-level scale; label held as metadata. Personal = Yes; sensitive = No; health = No; critical = No; public network = No. Statutory-confidentiality basis: ZRA Act s.21 (tax secrecy). See 05 Classification.",
"No classification level assigned; no label held as metadata; flags not assessed."
],
"M6": [
"Known issue: ~2% missing addresses pre-2018. Validity check on TPIN format. DQ report Q3-2026 attached.",
"No known issues."
],
"M7": [
"Retention per ZRA records schedule RS-07 (10 years); next review 2027-01.",
"Not determined."
],
"M8": [
"Code lists: Tax Type, Taxpayer Category (ZRA ref v3). Identifier scheme: TPIN."
],
"M9": [
"Exchange with ZamStats: monthly CSV, agreed field mapping, SFTP."
],
"M10": [
"Origin e-registration → validation → register; high-level lineage diagram attached.",
"Not sure."
],
"C1": [
"Personal data (NRC, name, address). DPA registration under way; record of processing held; DPO designated; 24h breach process in place. Derived DPC checklist evidenced in CLASS-01.",
"Not assessed; unsure whether this holds personal data."
],
"C2": [
"Hosted in ZRA's data centre in Lusaka; backups held in-country. Meets in-country storage for personal data (DPA s.70).",
"Hosting location not known."
],
"C3": [
"Shared as CSV and XML with an accompanying data dictionary; machine-readable with metadata.",
"(not provided)"
],
"C4": [
"ZamStats: MoU and DSA, monthly aggregate CSV. Dept of National Registration: inbound NRC under a data-sharing agreement.",
"(not provided)"
],
"C5": [
"Taxpayer register maintained under the ZRA Act and Income Tax Act; not open to public inspection.",
"(not provided)"
]
}
EXAMPLE_TOKENS = re.compile(r"\bTPIN\b|TaxOnline|\btax year\b|\btaxpayer", I)


def example_copy(code, response, institution=""):
    """Returns ('token', phrase) when the answer names facts that belong to the worked TPIN example,
    ('copy', ratio) when it repeats an example answer almost word for word, else None."""
    import difflib
    t = norm(response)
    if not t or re.search(r"ZRA|Zambia Revenue|Example", institution or "", I):
        return None
    m = EXAMPLE_TOKENS.search(t)
    if m:
        return ("token", m.group(0))
    best = max((difflib.SequenceMatcher(None, t.lower(), e.lower()).ratio() for e in EXAMPLE_RESPONSES.get(code, [])), default=0)
    return ("copy", round(best, 2)) if best >= 0.9 and len(t.split()) >= 6 else None


def read_mda_pack(wb, include_examples=False):
    mda = {"layout": "mda_pack", "mda_level": {}, "datasets": []}
    # 00 Transmittal
    for ws in wb.worksheets:
        if ws.title.lower().startswith("00"):
            for row in cells(ws):
                if row and row[0]:
                    mda["mda_level"][norm(row[0])] = norm(row[1] if len(row) > 1 else "")
    mda["mda_name"] = next((v for k, v in mda["mda_level"].items() if k.lower().startswith("mda")), "")
    if not mda["mda_name"]:  # v1.7.0: 00 Transmittal left blank: use the MDA cell at the top of 02
        for ws in wb.worksheets:
            if ws.title.lower().startswith("02"):
                for row in cells(ws)[:6]:
                    if row and norm(row[0]).lower() == "mda" and len(row) > 1 and norm(row[1]):
                        mda["mda_name"] = norm(row[1]); break
            if mda["mda_name"]:
                break

    # shared sheets (one per pack in the template)
    schema = {"fields": 0, "fields_meaning": 0, "fields_type": 0, "fields_key": 0}
    schema_names = []
    example_fields = []  # v1.7.0: worked-example fields left in the 03 sheet
    template_left = []   # v1.7.0: template example content left in other sheets
    folder_code = (str(getattr(wb, "_mda_folder", "")) or "").upper()
    if folder_code == "ZRA" or re.search(r"\bZRA\b|Zambia Revenue|Example", mda.get("mda_name", "") or ""):
        folder_code = "ZRA"  # the worked example's own institution: its content is not a leftover
    for ws in wb.worksheets:
        txt = " ".join(norm(c) for row in cells(ws) for c in row if c is not None)
        for prefix, marker, msg in TEMPLATE_EXAMPLE_MARKERS:
            if ws.title.lower().startswith(prefix) and marker.lower() in txt.lower() and folder_code != "ZRA":
                template_left.append(msg)
    d12_evidence = []  # (ref, file name) rows of 06 Evidence Index linked to D12
    for ws in wb.worksheets:
        if ws.title.lower().startswith("06"):
            for row in cells(ws):
                if row and len(row) > 5 and re.search(r"\bD12\b", norm(row[5])):
                    d12_evidence.append((norm(row[0]), norm(row[1])))
    flags_y = {}
    class_text = []
    for ws in wb.worksheets:
        t = ws.title.lower()
        if t.startswith("03"):
            for row in cells(ws)[3:]:
                if row and norm(row[0]):
                    n0 = norm(row[0])
                    # v1.7.0: skip repeated section titles, header rows and one-cell captions (e.g. "USER TABLE")
                    if (re.match(r"^\d\d\s*,", n0) or n0.lower() in ("field name", "field", "field name / column")
                            or sum(1 for c in row if norm(c)) < 2):
                        continue
                    if n0 in TEMPLATE_EXAMPLE_FIELDS and folder_code != "ZRA":
                        example_fields.append(n0)
                        continue
                    schema["fields"] += 1
                    schema_names.append(n0)
                    schema["fields_meaning"] += bool(norm(row[1]) if len(row) > 1 else "")
                    schema["fields_type"] += bool(norm(row[2]) if len(row) > 2 else "")
                    k = norm(row[5]).lower() if len(row) > 5 else ""
                    schema["fields_key"] += k in ("pk", "fk", "bk") or "key" in k
        if t.startswith("05"):
            for row in cells(ws):
                if row and row[0]:
                    k, v = norm(row[0]), norm(row[1] if len(row) > 1 else "")
                    class_text.append(f"{k}: {v}")
                    if "confidentiality level" in k.lower() and re.fullmatch(r"[1-4](\.0)?", v):
                        class_text.append(f"Government Level {v[0]}")
                    kl = k.lower()
                    for flag, pat in [("personal", "personal data"), ("sensitive", "sensitive"), ("health", "health"),
                                      ("critical", "critical"), ("publicNetwork", "public network")]:
                        if pat in kl and v:
                            flags_y[flag] = v.strip().lower().startswith("y")

    for ws in wb.worksheets:
        t = ws.title
        tl = t.lower()
        is_example = tl.startswith("example")
        if not (tl.startswith("02") or "dataset metadata" in tl or (include_examples and is_example)):
            continue
        if is_example and not include_examples:
            continue
        rows = cells(ws)
        ds = {"sheet": t, "title": "", "identifier": "", "rows": {}, "structured": {}}
        for row in rows:
            if not row:
                continue
            a = norm(row[0])
            if a == "Dataset title":
                ds["title"] = norm(row[1]); ds["identifier"] = norm(row[3]) if len(row) > 3 else ""
            elif a == "MDA":
                ds["mda"] = norm(row[1])
            elif re.fullmatch(r"[DMC]\d{1,2}", a) and a in REQ_INDEX:
                ds["rows"][a] = {"response": norm(row[5]) if len(row) > 5 else "",
                                 "provided": norm(row[6]) if len(row) > 6 else "",
                                 "evidence": norm(row[7]) if len(row) > 7 else ""}
            elif a and len(row) > 1 and a not in ("Field", "Code") and not a.startswith("PART"):
                ds["structured"][a] = norm(row[1])
        if not any(v["response"] or v["provided"] for v in ds["rows"].values()):
            continue  # blank template copy
        sc = ds["structured"]
        own_keys = ["Data owner name", "Data owner contact", "Steward name", "Steward contact",
                    "Custodian name", "Custodian contact", "Technical contact name", "Technical contact email",
                    "Approver name", "Approver contact", "Issue contact name", "Issue contact contact"]
        own = "; ".join(f"{k}: {sc[k]}" for k in own_keys if sc.get(k))
        src = "; ".join(f"{k}: {sc[k]}" for k in ["Authoritative status", "System of record", "Source system", "System owner"] if sc.get(k))
        smp = "; ".join(f"{k}: {sc[k]}" for k in sc if k.lower().startswith("sample") and sc.get(k))
        rc = re.search(r"\d+", sc.get("Sample record count", "") or "")
        uses_example_schema = True  # the template holds one 03 sheet per pack
        extra = dict(schema) if uses_example_schema else {}
        extra["sample_rows"] = int(rc.group()) if rc else 0
        extra["identifier"] = ds["identifier"] and not PLACEHOLDER.match(ds["identifier"]) and "not given" not in ds["identifier"].lower()
        extra["flags_set"] = bool(flags_y)
        # schema sheet only counts when D7 / M2 point at it or cite evidence
        d7 = ds["rows"].get("D7", {})
        if not re.search(r"03|schema|dictionary", d7.get("response", "") + d7.get("evidence", ""), I):
            for k in ("fields", "fields_meaning", "fields_type", "fields_key"):
                extra[k] = 0
        reqs = []
        for code, *_ in REQS:
            r = ds["rows"].get(code, {"response": "", "provided": ""})
            text = r["response"]
            if code in ("D4", "M4") and own:
                text = f"{text} | {own}"
            if code == "D5" and src:
                text = f"{text} | {src}"
            if code == "D12" and smp:
                text = f"{text} | {smp}"
            if code == "M5" and class_text:
                text = f"{text} | " + "; ".join(class_text)
            sr = score_requirement(code, text, r["provided"], extra)
            if code == "D12" and norm(text).strip(" |"):
                apply_sample_gate(sr, assess_sample(None, None, None, text=text))
            cp = example_copy(code, r["response"], mda.get("mda_name", ""))
            if cp and cp[0] == "token" and sr["result"] != "N/A":
                sr.update(result="Not met", score=0)
                sr.setdefault("notes", []).append(f"The answer names '{cp[1]}', which belongs to the worked TPIN example, not to this dataset. Replace it with this dataset's own facts.")
            elif cp and sr["result"] == "Met" and code not in ("D7", "M1", "M2", "M10"):  # pointer answers are checked against the sheets/attachments
                sr.update(result="Partial", score=1)
                sr.setdefault("notes", []).append(f"The answer repeats the worked example almost word for word ({int(cp[1] * 100)}% match). Confirm it describes this dataset.")
            # v1.7.2: an answer that still carries placeholders ("TO CONFIRM", "TBC") is not complete
            ph = re.findall(r"\bTO CONFIRM\b|\bTBC\b|\bto be confirmed\b|\bto be completed\b|complete before submission", r["response"] or "", re.I)
            if ph and sr["result"] == "Met":
                sr.update(result="Partial", score=1)
            if ph and sr["result"] != "N/A":
                sr.setdefault("notes", []).append(f"The answer still says '{ph[0]}' ({len(ph)} place{'s' if len(ph) > 1 else ''}). Replace each placeholder with the confirmed fact.")
            sr["response"] = r["response"]
            sr["evidence"] = r.get("evidence", "")
            reqs.append(sr)
        all_text = [r["response"] for r in ds["rows"].values() if not r["provided"].lower().startswith("not")]
        all_text += [c.split(":", 1)[1] for c in class_text if ":" in c]
        flags = detect_flags(all_text)
        flags.update(flags_y)
        mda["datasets"].append(rollup({
            "title": ds["title"] or t, "identifier": ds["identifier"], "source_sheet": t,
            "flags": flags, "requirements": reqs,
            "catalog": {k: sc.get(k, "") for k in ("Business domain", "Subject area", "Access route / distribution")},
            "_schema_names": list(schema_names),
            "_template_left": list(dict.fromkeys(template_left + ([
                "The 03 Schema & Dictionary sheet still holds the worked example's fields ("
                + ", ".join(dict.fromkeys(example_fields)) + "). Remove them so the dictionary describes only this dataset."]
                if len(set(example_fields)) >= 3 else []))),
            "_d12_evidence": list(d12_evidence),
        }))
    mda["mda_checks"] = mda_level_checks_pack(mda["mda_level"])
    return mda


TODO_VAL = re.compile(r"\bto be (completed|confirmed|provided|nominated|supplied)\b|\bcomplete before submission\b|\bnot identified\b|^\s*unsigned\b", I)


def mda_level_checks_pack(t):
    def has(prefix):
        v = next((v for k, v in t.items() if k.lower().startswith(prefix)), "")
        # A placeholder such as "To be completed by ..." or "TBC" is not an answer (v1.4.1)
        return "" if (PLACEHOLDER.match(str(v)) or TODO_VAL.search(str(v))) else v
    checks = [
        ("Institution named", bool(has("mda"))),
        ("Nominated representative named", bool(has("nominated representative"))),
        ("Authorised contact with email/phone", bool(re.search(EMAIL + "|" + PHONE, has("authorised contact")))),
        ("Submission date", bool(has("submission date"))),
        ("Restrictions summary", bool(has("restrictions"))),
        ("Completeness declaration signed", bool(has("signature")) and bool(has("date signed"))),
    ]
    return [{"check": c, "ok": ok} for c, ok in checks]


# --------------------------------------------------------------------------
# Sample intake gate: Option B minimum acceptance standard (Howard, 2026-12-08)
# --------------------------------------------------------------------------
# A sample is accepted for DQ assessment and classification only when every
# applicable mandatory check passes (non-compensable, no averaging). Preferred:
# obfuscated real data, or synthetic data generated from and validated against
# the real source profile. Invented synthetic data supports structural review
# only. Defects in the data itself are findings, not intake failures.
SAMPLE_MIN_ROWS = 20
PLACEHOLDER_VAL = re.compile(r"\b(sample|example|demo|test|dummy|fictitious|fake|lorem|placeholder|xxx+|abc)\b", I)
REDACT_VAL = re.compile(r"^\s*(\[?redacted\]?|\[?masked\]?|\[?removed\]?|\[?hidden\]?|\*{2,}|x{3,}|#{2,}|-{3,})\s*$", I)
NRC_VAL = re.compile(r"\b\d{6}/\d{2}/\d\b")
PHONE_VAL = re.compile(r"^\s*(\+?260|0)[ -]?[79]\d([ -]?\d){7}\s*$")
EMAIL_VAL = re.compile(r"^\s*" + EMAIL + r"\s*$")
PROV_FROM_REAL = re.compile(r"synthetic[^.|;]{0,80}\b(generated|derived|based|calibrated|modell?ed|built|trained|fitted)\b[^.|;]{0,30}"
                            r"\b(from|on|against)\b[^.|;]{0,40}\b(real|production|live|actual|source|existing)\b", I)
PROV_INVENTED = re.compile(r"synthetic|fictitious|dummy|illustrative|made[- ]up|invented|hand[- ]built|fake", I)
PROV_OBFUSC = re.compile(r"mask|pseudonym|tokeni[sz]|de-?identif|anonymi[sz]|obfuscat|redact|hash|scrambl|format[- ]preserving|substitut", I)
PROV_REAL = re.compile(r"\b(real|production|live|actual)\b[^.|;]{0,30}\b(extract|records?|data)\b|\bextract of\b", I)
SECURE_MODE = re.compile(r"on[- ]site|enclave|secure (assessment|environment|room|facility)|remote (execution|profiling)|"
                         r"profiling (code|script)|aggregate (outputs?|profiles?) only|cannot (leave|be transferred)", I)
METHOD_TXT = re.compile(r"tokeni[sz]|pseudonym|format[- ]preserving|deterministic|keyed|hmac|substitut|lookup|date (shift|displacement)", I)
KEYED_TXT = re.compile(r"\bkey(ed)?\b|salt|hmac|secret", I)
PROFILE_TXT = re.compile(r"profile (comparison|report|match|preserv)|source[- ]?(vs\.?|versus|to)[- ]?(submission|sample)|"
                         r"validated against (the )?(real|source|production)|profile[- ]preserv|fidelity (test|report)|"
                         r"(source|real) (data )?profile", I)
REMEDIATED_TXT = re.compile(r"\b(cleans(ed|ing)|de-?dup\w*|imput\w*|standardi[sz]ed|corrected|outliers? (removed|capped|excluded)|"
                            r"invalid (values|records) (removed|fixed|excluded)|nulls? (replaced|filled))\b", I)
NO_REMEDIATION_TXT = re.compile(r"\bno (cleansing|cleaning|deduplication|imputation|correction)\b|not (been )?(cleansed|cleaned|corrected|deduplicated)|as[- ]is", I)
RELEASE_TXT = re.compile(r"approv|authori[sz]|release|signed off|sign-off", I)
GATE_NAMES = {
    "G02": "scope", "G03": "structure", "G05": "representative", "G06": "reference data", "G07": "no pre-assessment remediation",
    "G08": "privacy and release authority", "G09": "obfuscation reproducible", "G10": "profile preservation"}

ACCEPT, ESCALATE, STRUCTURAL, RETURN = ("Accept for DQ assessment", "Escalate to secure mode",
                                        "Structural only", "Return for remediation")


PROV_NOT_FROM_REAL = re.compile(r"\bnot\b[^.|;]{0,40}\b(extracted|derived|generated|based|taken|drawn)\b[^.|;]{0,40}"
                                r"\b(from|on)\b[^.|;]{0,40}\b(real|production|live|actual|source|existing)\b|\bno (real|production|live) (data|records)", I)
RESERVED_EMAIL = re.compile(r"@([\w-]+\.)*(example\.(org|com|net)|example|invalid|test|localhost)\s*$", I)
ID_HEADER = re.compile(r"^(?!.*date)(?:.*(\bid\b|_id\b|id$|\bno\b|no_|no\.|num|number|code$|_cd$|\bref|tpin|nrc|napsa|nhima|phone|mobile|account|a/c|key|serial|reg_?no|regno))", I)


def sample_provenance(text):
    """Classify where the sample came from, from the submission's own words."""
    t = text or ""
    if PROV_NOT_FROM_REAL.search(t) and PROV_INVENTED.search(t):
        return "Invented synthetic data"
    if PROV_FROM_REAL.search(t):
        return "Synthetic from real data"
    if PROV_INVENTED.search(t):
        return "Invented synthetic data"
    if PROV_OBFUSC.search(t):
        return "Obfuscated real data"
    if PROV_REAL.search(t):
        return "Real data, not stated as masked"
    return "Not stated"


def assess_sample(header, data, sens_fields=None, text="", code_lists=None):
    """Option B intake gate for one dataset's sample. header/data may be None when the
    sample is a separate file (MDA Metadata Pack layout): then only the declared checks run."""
    sens_fields = sens_fields or []
    text = text or ""
    prov = sample_provenance(text)
    synthetic = prov in ("Invented synthetic data", "Synthetic from real data")
    invented = prov == "Invented synthetic data"
    has_rows = header is not None
    hdr = [h for h in (header or []) if h]
    ncol = len(hdr)
    rows = [r[:ncol] for r in (data or [])]
    checks = []

    def add(gate, name, ok, detail, mandatory=True, na=False):
        checks.append({"gate": gate, "check": name, "ok": bool(ok), "na": na, "mandatory": mandatory, "detail": detail})

    # G05 provenance and representativeness
    add("G05", "Sample provenance is stated", prov != "Not stated",
        f"Declared as: {prov}." if prov != "Not stated" else
        "The submission does not say whether the sample is obfuscated real data, synthetic data from real data, or invented.")
    add("G05", "Sample is drawn from real data (obfuscated, or synthetic generated from it)", not invented,
        "Invented synthetic data: acceptable for structural review only. It carries no real distribution, nulls or defects, "
        "so it cannot support classification or meaningful DQ assessment." if invented else
        f"{prov}.")
    if has_rows:
        add("G05", "Enough rows to show real value patterns", len(rows) >= SAMPLE_MIN_ROWS,
            f"{len(rows)} row(s); at least {SAMPLE_MIN_ROWS} needed to see formats, nulls and value spread.")
        text_cells = [c for r in rows for c in r if c and not re.fullmatch(r"[\d\s.,:/+-]+", c)]
        ph = [c for c in text_cells if PLACEHOLDER_VAL.search(c)]
        share = (len(ph) / len(text_cells)) if text_cells else 0
        add("G05", "Values are not placeholders", share < 0.2,
            f"{len(ph)} of {len(text_cells)} text values are placeholders (e.g. {', '.join(sorted(set(ph))[:3]) or 'none'}).")
        seq_cols = []
        for j, h in enumerate(hdr):
            if not ID_HEADER.search(h):
                continue  # survey codes such as 9999 (missing) are not identifiers
            nums = []
            for r in rows:
                v = re.sub(r"\D", "", r[j]) if j < len(r) else ""
                if v and len(v) >= 4:
                    nums.append(int(v))
            if 3 <= len(nums) < 1000 and (all(b - a == 1 for a, b in zip(nums, nums[1:])) or
                                   any(re.fullmatch(r"(\d)\1{3,}\d*", str(n)) for n in nums)):
                seq_cols.append(h)
        add("G05", "Identifiers are not invented sequences", not seq_cols,
            ("Sequential or repeated-digit identifiers in: " + ", ".join(seq_cols)) if seq_cols else "No invented sequences found.")
        # G09/G10 constant substitution destroys uniqueness, format and duplicate behaviour
        red_cols = []
        for j, h in enumerate(hdr):
            vals = [r[j] for r in rows if j < len(r) and r[j]]
            if vals and sum(1 for v in vals if REDACT_VAL.match(v)) >= 0.8 * len(vals):
                red_cols.append(h)
        add("G09", "No field is replaced by one constant (REDACTED, stars)", not red_cols,
            ("Constant replacement in: " + ", ".join(red_cols) + ". Use a consistent, format-preserving token instead, "
             "or formally exclude the field from scope.") if red_cols else "No constant replacement found.")
        const_cols = [h for j, h in enumerate(hdr)
                      if len(rows) >= 3 and h not in red_cols and len({r[j] for r in rows if j < len(r) and r[j]}) == 1]
        add("G10", "Columns show value variety", len(const_cols) <= max(1, ncol // 4),
            (f"{len(const_cols)} of {ncol} columns hold a single value: " + ", ".join(const_cols[:6])) if const_cols else "Every column varies.",
            mandatory=False)
        coded = [h for j, h in enumerate(hdr)
                 if rows and all(re.fullmatch(r"\d{1,2}", r[j]) for r in rows if j < len(r) and r[j])
                 and re.search(r"gender|status|type|sex|marital|scanned|paid|approval|ministry|code", h, I)
                 and h not in (code_lists or ())]  # table pack: columns whose code list is a reference table in the pack
        add("G06", "Coded columns come with their code lists", not coded,
            ("Bare codes with no code list in the pack: " + ", ".join(coded)) if coded else "No bare codes.")
        if sens_fields:
            hl = " ".join(hdr).lower()
            covered = [f for f, phys in sens_fields
                       if any(tok and tok.lower() in hl for tok in re.split(r"[/;()]| or ", phys or "") if len(tok.strip()) > 2)]
            add("G03", "Sensitive fields in scope are not deleted from the sample", len(covered) >= len(sens_fields) / 2,
                f"{len(covered)} of {len(sens_fields)} sensitive catalogue fields appear as sample columns. Field deletion "
                "fails the gate while the field stays in scope; tokenise it instead.")
        clear = sorted({k for r in rows for c in r if c for k, p in (("email", EMAIL_VAL), ("phone", PHONE_VAL), ("NRC", NRC_VAL)) if p.search(c) and not (k == "email" and RESERVED_EMAIL.search(c))})
        if synthetic:
            add("G08", "No clear direct identifiers without release authority", True, "Not applicable: synthetic values.", na=True)
        else:
            add("G08", "No clear direct identifiers without release authority", not clear or bool(RELEASE_TXT.search(text)),
                ("Clear " + ", ".join(clear) + " values in the sample" + (" with release approval stated; confirm the release covers them."
                 if RELEASE_TXT.search(text) else " and no release authority stated.")) if clear else "No clear emails, phone numbers or NRCs found.")
            masked_claim = re.search(r"\bmask|\bhash|\bremov|\bredact|\bobfusc|\btoken", text, I)
            if clear and masked_claim:  # v1.5.3: the declaration must match the data
                add("G08", "Declared masking matches the sample", False,
                    f"The submission says the sample is protected ('{masked_claim.group(0)}...'), but clear "
                    + ", ".join(clear) + " values are in the file. Withdraw it and supply the masked extract.")
    else:
        add("G05", "Sample rows checked", True, "Sample is a separate file; row-level checks run when it is received.", mandatory=False, na=True)
        add("G08", "Release authority for the sample is stated", bool(RELEASE_TXT.search(text)),
            "Release approval stated." if RELEASE_TXT.search(text) else "No Data Owner release approval stated for the sample.")
    # G07 no remediation before assessment
    rem = REMEDIATED_TXT.search(text) if not NO_REMEDIATION_TXT.search(text) else None
    add("G07", "No cleansing before submission", not rem,
        f"The submission says the data was changed before assessment ('{rem.group(0)}'). Defects must be left in: they are the findings."
        if rem else "No cleansing, deduplication or imputation stated. Confirm with the transformation manifest.")
    # G09 obfuscation method and G10 profile preservation, for anything derived from real data
    if prov == "Obfuscated real data":
        method = METHOD_TXT.search(text)
        hashed = re.search(r"hash", text, I)
        unkeyed = hashed and not KEYED_TXT.search(text)
        add("G09", "Obfuscation method is documented and keyed", bool(method or hashed) and not unkeyed,
            "Unkeyed hashing: identifiers such as TPIN, NRC or member numbers are a small, guessable domain and can be recovered "
            "by dictionary attack. Use keyed deterministic tokenisation (key held by the MDA, not submitted)." if unkeyed else
            ("Method stated: " + (method or hashed).group(0) + ".") if (method or hashed) else
            "Masking is claimed but the method is not stated (deterministic keyed tokens, one-to-one category substitution, "
            "format-preserving substitution, entity-consistent date shift).")
    else:
        add("G09", "Obfuscation method is documented and keyed", True, "Not applicable: " + prov.lower() + ".", na=True)
    if prov in ("Obfuscated real data", "Synthetic from real data"):
        add("G10", "Profile preservation is demonstrated", bool(PROFILE_TXT.search(text)),
            "A source-versus-submission profile comparison is referenced." if PROFILE_TXT.search(text) else
            "No source-versus-submission profile report. Nulls, distinct counts, duplicates, formats, distributions and "
            "DQ-rule results must be shown to match the real data within agreed tolerances; an assertion is not enough.")
    else:
        add("G10", "Profile preservation is demonstrated", True, "Not applicable: " + prov.lower() + ".", na=True)

    fails = [c for c in checks if c["mandatory"] and not c["ok"]]
    advisory = [c for c in checks if not c["mandatory"] and not c["ok"]]
    if invented:
        verdict = STRUCTURAL
    elif fails and SECURE_MODE.search(text):
        verdict = ESCALATE
    elif fails:
        verdict = RETURN
    else:
        verdict = ACCEPT
    fail_txt = "; ".join(f"{c['gate']} {c['check']}" for c in fails)
    summary = verdict + ": " + (fail_txt + " failed." if fails else "every mandatory intake check passed.")
    if advisory:
        summary += " Advisory: " + "; ".join(c["check"] for c in advisory) + "."
    if invented:
        summary += " Invented synthetic values support structural review only, not classification or DQ assessment."
    return {"rows": len(rows) if has_rows else None, "columns": ncol if has_rows else None, "synthetic": synthetic,
            "provenance": prov, "standard": "Option B minimum acceptance standard", "checks": checks,
            "verdict": verdict, "summary": summary,
            "failed_gates": sorted({c["gate"] for c in fails})}


SAMPLE_ASK = ("Option B intake standard: provide (a) an obfuscated extract of real records (at least 100 rows, covering the "
              "periods, categories, valid and defective records in scope), with deterministic keyed tokens for identifiers, "
              "one-to-one substitution for categories, the obfuscation manifest and a source-versus-submission profile report; "
              "or (b) synthetic data generated from and validated against the real source profile, with that profile comparison; "
              "or (c) if no extract can leave the MDA, a secure assessment (on site, enclave, or approved profiling code returning "
              "aggregate profiles). Include code lists, Data Owner release approval, and confirm no cleansing was done before "
              "submission. Invented synthetic data is accepted for structural review only.")

GATE_ASKS = {
    "G03": "Put back the in-scope fields removed from the sample, tokenised rather than deleted.",
    "G06": "Supply the code lists for the coded columns.",
    "G07": "Resubmit the data as held: no cleansing, deduplication, imputation or outlier removal before assessment.",
    "G08": "Supply the Data Owner's release approval for the sample, or protect the clear direct identifiers.",
    "G09": "Document the obfuscation method (keyed deterministic tokens; key kept by the MDA) and replace constant REDACTED values with consistent tokens.",
    "G10": "Supply a source-versus-submission profile report (nulls, distinct and duplicate counts, formats, distributions, DQ-rule results).",
}


def apply_sample_gate(sr, sc):
    """Fold the intake gate into the D12 requirement result."""
    sr["sample_check"] = sc
    v = sc["verdict"]
    if v == ACCEPT:
        return
    asks = [SAMPLE_ASK] + [GATE_ASKS[g] for g in sc["failed_gates"] if g in GATE_ASKS]
    if v == ESCALATE:
        if sr["result"] == "Met":
            sr["result"], sr["score"] = "Partial", 1
        sr["notes"].append("Sample to be assessed in secure mode; the same gate applies there: " + sc["summary"])
    else:
        sr["result"], sr["score"] = "Not met", 0
        sr["notes"].append(("Sample is structural only: " if v == STRUCTURAL else "Sample returned for remediation: ") + sc["summary"])
    sr["asks"] = list(dict.fromkeys(sr.get("asks", []) + asks)) if v == ESCALATE else asks


# --------------------------------------------------------------------------
# Reader 2: 15-requirement Initial Data Pack layout (Dataset Register)
# --------------------------------------------------------------------------
# Column [Req N] -> D/M/C codes it evidences
REQ15_MAP = {
    "D1": [1], "D2": [2], "D3": ["priority"], "D4": [3], "D5": [4], "D6": [5], "D7": [6],
    "D8": [6, 7], "D9": [7], "D10": [8], "D11": [9], "D12": [15], "D13": [14],
    "M1": [1, 2], "M2": [6], "M3": [4, 7, 9], "M4": [3], "M5": [10], "M6": [12], "M7": [11],
    "M8": [13], "M9": [14], "M10": [4, 8, 14],
    "C1": [10, "docs:privacy|data protection"], "C2": ["docs:cloud|hosting|hosted"],
    "C3": [6, 14], "C4": [14, "docs:agreement|data-sharing|mou"], "C5": ["docs:register"],
}


def read_data_pack(wb):
    mda = {"layout": "data_pack", "mda_level": {}, "datasets": []}
    names = {ws.title.lower(): ws for ws in wb.worksheets}
    cover = next((ws for t, ws in names.items() if t.startswith("cover") or "transmittal" in t), None)
    cover_text = []
    if cover:
        for row in cells(cover):
            vals = [norm(c) for c in row if norm(c)]
            if vals:
                cover_text.append(" | ".join(vals))
        mda["mda_level"]["cover"] = cover_text
    m = re.search(r"^(.*?)\s*-\s*External submission", " ".join(cover_text), I)
    mda["mda_name"] = ""
    for line in cover_text:
        mm = re.match(r"(.+?\(\w+\))\s*-\s*", line)
        if mm:
            mda["mda_name"] = mm.group(1)
            break

    reg = next(ws for t, ws in names.items() if "register" in t and "dataset" in t)
    rows = cells(reg)
    hdr = [norm(h) for h in rows[0]]
    col_req = {}
    for i, h in enumerate(hdr):
        mm = re.search(r"\[Req\s*(\d+)\]", h, I)
        if mm:
            col_req.setdefault(int(mm.group(1)), []).append(i)
    pri_col = next((i for i, h in enumerate(hdr) if h.lower().startswith("priority")), None)
    ref_col = 0

    # Field catalogue
    fc = next((ws for t, ws in names.items() if "field" in t and "catalog" in t), None)
    fields = {}
    if fc:
        frows = cells(fc)
        fh = [norm(h).lower() for h in frows[0]]
        def ci(word):
            return next((i for i, h in enumerate(fh) if word in h), None)
        c_ref, c_fld, c_type, c_sens, c_phys = ci("dataset ref"), ci("field"), ci("type"), ci("sensitivity"), ci("physical")
        for row in frows[1:]:
            ref = norm(row[c_ref]) if c_ref is not None else ""
            if not ref:
                continue
            f = fields.setdefault(ref, {"fields": 0, "fields_meaning": 0, "fields_type": 0, "fields_key": 0,
                                        "physical": 0, "sens": []})
            f["fields"] += 1
            f["fields_meaning"] += bool(norm(row[c_fld]))
            typ = norm(row[c_type]) if c_type is not None else ""
            f["fields_type"] += bool(typ)
            f["fields_key"] += typ.lower() == "identifier"
            phys = norm(row[c_phys]) if c_phys is not None else ""
            f["physical"] += bool(phys) and not phys.startswith("-")
            if c_sens is not None and norm(row[c_sens]):
                f["sens"].append(norm(row[c_sens]))
                if re.search(r"pii|personal|sensitive|restricted|confidential|financial|biometric|health", norm(row[c_sens]), I):
                    f.setdefault("sens_fields", []).append((norm(row[c_fld]), phys))

    # Supporting docs tracker
    docs = []
    dt_ws = next((ws for t, ws in names.items() if "doc" in t and ("tracker" in t or "support" in t)), None)
    if dt_ws:
        for row in cells(dt_ws)[1:]:
            vals = [norm(c) for c in row]
            if any(vals):
                docs.append(vals)

    # Classification scheme
    cls_ws = next((ws for t, ws in names.items() if "classification" in t), None)
    scheme_labels = []
    if cls_ws:
        for row in cells(cls_ws)[1:]:
            if row and norm(row[0]) and len(norm(row[0]).split()) <= 3:
                scheme_labels.append(norm(row[0]))

    # Synthetic samples: count rows per dataset ref
    samples = {}
    ss = next((ws for t, ws in names.items() if "sample" in t), None)
    if ss:
        cur = None
        hdr_seen = False
        for row in cells(ss):
            a = norm(row[0]) if row else ""
            mm = re.match(r"([A-Z]+-D\d+)\b", a)
            if mm:
                cur, hdr_seen = mm.group(1), False
                samples.setdefault(cur, {"rows": 0, "title": a, "header": [], "data": []})
                continue
            if cur and a:
                vals = [norm(c) for c in row]
                if not hdr_seen:
                    hdr_seen = True
                    samples[cur]["header"] = vals
                else:
                    samples[cur]["rows"] += 1
                    samples[cur]["data"].append(vals)
            elif not a:
                pass
    
    for row in rows[1:]:
        ref = norm(row[ref_col])
        if not ref or not any(norm(c) for c in row[1:]):
            continue
        get = lambda n: " ".join(norm(row[i]) for i in col_req.get(n, []) if norm(row[i]))
        labelled = lambda n: " | ".join(f"{hdr[i].split('[')[0].strip()}: {norm(row[i])}"
                                         for i in col_req.get(n, []) if norm(row[i]))
        f = fields.get(ref, {"fields": 0, "fields_meaning": 0, "fields_type": 0, "fields_key": 0, "physical": 0, "sens": []})
        smp = samples.get(ref, {"rows": 0})
        sample_check = None
        if smp.get("rows"):
            prov_text = " | ".join([get(15)] + [c for c in cover_text if re.search(r"sample|extract|synthetic|mask", c, I)])
            sample_check = assess_sample(smp["header"], smp["data"], f.get("sens_fields"), text=prov_text)
        extra = {k: f[k] for k in ("fields", "fields_meaning", "fields_type", "fields_key")}
        # a field catalogue with indicative fields and no datatype detail is partial evidence; keep counts honest
        extra["sample_rows"] = smp["rows"]
        extra["identifier"] = bool(ref)
        extra["description"] = bool(get(1))
        extra["flags_set"] = bool(f["sens"])

        reqs = []
        for code, *_ in REQS:
            src = REQ15_MAP[code]
            texts, provided = [], ""
            for s in src:
                if isinstance(s, int):
                    v = labelled(s)
                    if v:
                        texts.append(v)
                elif s == "priority" and pri_col is not None:
                    v = norm(row[pri_col])
                    if v:
                        texts.append(f"Priority: {v}")
                elif isinstance(s, str) and s.startswith("docs:"):
                    pat = re.compile(s[5:], I)
                    for d in docs:
                        if pat.search(" ".join(d[:2])):
                            texts.append(f"Supporting doc '{d[1]}': {d[3] or 'no status'}" + (f" ({d[6]})" if len(d) > 6 and d[6] else ""))
            text = " | ".join(texts)
            if code == "D7" or code == "M2":
                text += (f" | Field Catalogue: {f['fields']} indicative fields, {f['physical']} with physical names, "
                         f"{f['fields_type']} with an indicative type")
            if code == "D12" and smp["rows"]:
                text += f" | Synthetic Samples sheet: {smp['rows']} synthetic rows (fictitious values)"
            if code == "M5" and f["sens"]:
                text += " | Field sensitivity flags: " + ", ".join(sorted(set(f["sens"])))
            if code == "M5" and scheme_labels:
                text += " | MDA scheme: " + ", ".join(scheme_labels)
            if code == "C2":
                text += ""
            sr = score_requirement(code, text, "", extra)
            # layout-specific adjustments the generic text rules cannot see
            if code == "D7" and sr["result"] == "Met":
                if f["fields_type"] and f["physical"] < f["fields"] * 0.8 or re.search(r"TBC|partial", get(6), I):
                    sr["result"], sr["score"] = "Partial", 1
                    sr["notes"].append("Field Catalogue is indicative: datatypes are generic and the full data dictionary is TBC or partial.")
                    sr["asks"].append("Supply the extracted data dictionary (physical field name, meaning, datatype/length, key) for this dataset.")
            if code == "M2" and sr["result"] == "Met" and re.search(r"TBC|partial|not yet", get(6), I):
                sr["result"], sr["score"] = "Partial", 1
                sr["notes"].append("Schema only partly extracted; full technical metadata TBC.")
                sr["asks"].append("Supply the full technical schema (types, lengths, keys, encoding).")
            if code == "D12" and not smp["rows"]:
                sr["result"], sr["score"] = "Not met", 0
                sr["notes"].append("Sample plan only: no sample rows for this dataset in the Synthetic Samples sheet.")
                sr["asks"] = ["Supply the masked or synthetic sample for this dataset, with record count, masking method and Data Owner approval."]
            if code == "D3" and sr["result"] == "Partial":
                sr["notes"].append("This layout carries a priority only; no nomination rationale column.")
            if code == "D12" and sample_check:
                apply_sample_gate(sr, sample_check)
            if code == "C1" and sr["result"] == "Not met" and re.search(r"(privacy|data protection)[^|]*': (Available|Partial)", text, I):
                sr["result"], sr["score"] = "Partial", 1
                sr["notes"].append("Privacy / data-protection documents are listed as available or partial, but the DPA duties are not itemised.")
            if code == "M5" and sr["result"] != "Met" and scheme_labels:
                sr["notes"].append("Provisional mapping of the MDA's own labels to the Government scale, for the assessor to confirm: "
                                   "Public = Level 1, Internal = Level 2, Confidential = Level 3, Restricted = Level 4."
                                   " If the label is an existing Government marking, its level is still to be confirmed.")
            if code in ("C1", "C2", "C4", "C5"):
                sr["notes"].append("The 15-requirement request did not ask for this directly; scored from the Supporting Docs Tracker.")
            sr["source_columns"] = ", ".join(f"Req {s}" if isinstance(s, int) else s for s in src)
            reqs.append(sr)

        all_text = [norm(c) for c in row] + f["sens"]
        flags = detect_flags(all_text)
        mda["datasets"].append(rollup({
            "title": norm(row[1]), "identifier": ref, "source_sheet": reg.title,
            "flags": flags, "requirements": reqs,
            "priority": norm(row[pri_col]) if pri_col is not None else "",
            "field_catalogue": {k: f[k] for k in ("fields", "physical", "fields_type")},
            "sample_rows": smp["rows"],
            "sample_check": sample_check,
            "_profile": profile_rows(smp["header"], smp["data"]) if smp.get("rows") else None,
        }))

    ct = " ".join(cover_text)
    mda["mda_checks"] = [{"check": c, "ok": ok} for c, ok in [
        ("Institution named", bool(mda["mda_name"])),
        ("Submission version and date", bool(re.search(r"version\s*\d", ct, I) and re.search(YEAR, ct))),
        ("Nominated representative named", bool(re.search(r"nominated representative|submitted by|prepared by|contact person|focal point", ct, I))),
        ("Authorised contact with email/phone", bool(re.search(EMAIL + "|" + PHONE, ct))),
        ("Restrictions / assumptions stated", bool(re.search(r"assumption|restriction|limitation", ct, I))),
        ("Completeness declaration signed", bool(re.search(r"signature|signed|declar", ct, I))),
    ]]
    mda["supporting_docs"] = [{"group": d[0], "item": d[1], "availability": d[3] if len(d) > 3 else "",
                               "notes": d[6] if len(d) > 6 else ""} for d in docs]
    mda["classification_scheme"] = scheme_labels
    return mda


# --------------------------------------------------------------------------
# Workbook detection
# --------------------------------------------------------------------------
# --------------------------------------------------------------------------
# Reader 3: free-form dataset register (an MDA's own layout, e.g. CIDRZ)
# --------------------------------------------------------------------------
# Columns are recognised by their header words, in this order (first match wins).
REG_COLS = [
    ("id", r"dataset id|dataset ref|^id$|^ref|identifier"),
    ("title", r"^dataset$|dataset name|dataset title|^title$|^name$"),
    ("sample", r"sample|extract"),
    ("categories", r"personal data|data categor"),
    ("classification", r"classif|sensitiv"),
    ("retention", r"retention"),
    ("sharing", r"shar|recipient|exchange"),
    ("frequency", r"frequen|update|refresh"),
    ("volume", r"volume|record count|row count|size"),
    ("fields", r"field|column"),
    ("tables", r"table|entit"),
    ("source", r"source|system of record"),
    ("owner", r"owner|steward|responsible|custodian|contact"),
    ("process", r"process"),
    ("purpose", r"purpose|description"),
    ("priority", r"priority|rationale|nominat"),
    ("quality", r"quality"),
    ("lineage", r"lineage"),
    ("legal", r"legal|law|mandate|act\b"),
    ("hosting", r"host|cloud|residen"),
]
REG_MAP = {
    "D1": ["id", "title", "purpose"], "D2": ["purpose", "process"], "D3": ["priority"], "D4": ["owner"],
    "D5": ["source"], "D6": ["tables", "categories", "purpose"], "D7": ["fields", "tables"], "D8": ["volume"],
    "D9": ["volume"], "D10": ["process", "source"], "D11": ["frequency"], "D12": ["sample"], "D13": ["sharing"],
    "M1": ["title", "purpose"], "M2": ["fields", "tables"], "M3": ["frequency", "volume"], "M4": ["owner"],
    "M5": ["classification"], "M6": ["quality"], "M7": [], "M8": [], "M9": ["sharing"], "M10": ["source", "lineage"],
    "C1": ["categories"], "C2": ["hosting"], "C3": ["sharing"], "C4": ["sharing"], "C5": ["legal", "retention"],
}


def find_header(rows, min_cells=3):
    """Index of the first row that looks like a table header (followed by a data row)."""
    widths = [sum(1 for c in r if norm(c)) for r in rows[:40]]
    target = max(min_cells, int(0.5 * max(widths or [0])))
    for i, w in enumerate(widths):
        if w >= target and i + 1 < len(rows) and sum(1 for c in rows[i + 1] if norm(c)) >= 2:
            return i
    return None


def sheet_text(ws, limit=200):
    out = []
    for row in ws.iter_rows(values_only=True, max_row=limit):
        v = [norm(c) for c in row if norm(c)]
        if v:
            out.append(" | ".join(v))
    return out


def read_register_pack(wb):
    mda = {"layout": "register", "mda_level": {}, "datasets": []}
    names = {ws.title.lower(): ws for ws in wb.worksheets}
    reg = next(ws for t, ws in names.items() if "register" in t)
    rows = cells(reg)
    h = find_header(rows)
    hdr = [norm(x) for x in rows[h]]
    col = {}
    for i, x in enumerate(hdr):
        for key, pat in REG_COLS:
            if x and re.search(pat, x, I):
                col.setdefault(key, []).append(i)
                break
    readme = next((ws for t, ws in names.items() if "read" in t or "cover" in t or "transmittal" in t), None)
    cover = sheet_text(readme) if readme else []
    mda["mda_level"]["cover"] = cover
    mda["mda_name"] = re.split(r"\s+[–—-]\s+|:", cover[0])[0].strip() if cover else ""
    # dictionary
    fields = {}
    dic = next((ws for t, ws in names.items() if "dictionary" in t or "catalog" in t), None)
    if dic:
        drows = cells(dic)
        dh = find_header(drows)
        if dh is not None:
            dhdr = [norm(x).lower() for x in drows[dh]]
            ci = lambda p: next((i for i, x in enumerate(dhdr) if re.search(p, x)), None)
            c_ref, c_fld, c_desc, c_type, c_sens = ci(r"dataset"), ci(r"^field|column|name"), ci(r"descr|meaning|definition"), ci(r"type"), ci(r"personal|sensitiv|classif")
            for r in drows[dh + 1:]:
                ref = norm(r[c_ref]) if c_ref is not None and c_ref < len(r) else "*"
                fld = norm(r[c_fld]) if c_fld is not None and c_fld < len(r) else ""
                if not fld:
                    continue
                f = fields.setdefault(ref, {"fields": 0, "fields_meaning": 0, "fields_type": 0, "fields_key": 0, "physical": 0, "sens": [], "sens_fields": []})
                desc = norm(r[c_desc]) if c_desc is not None and c_desc < len(r) else ""
                f["fields"] += 1; f["physical"] += 1
                f["fields_meaning"] += 1 if desc else 0
                f["fields_type"] += 1 if c_type is not None and c_type < len(r) and norm(r[c_type]) else 0
                f["fields_key"] += 1 if re.search(r"primary key|\bkey\b|identifier", desc, I) else 0
                sv = norm(r[c_sens]) if c_sens is not None and c_sens < len(r) else ""
                if sv and not re.match(r"none|n/?a|public", sv, I):
                    f["sens"].append(sv); f["sens_fields"].append((fld, fld))
    # supporting text: masking log, evidence index, clearance
    extra_text = {}
    for t, ws in names.items():
        if re.search(r"mask|anonymi|de-?ident", t): extra_text["masking"] = " ".join(sheet_text(ws))
        if "evidence" in t: extra_text["evidence"] = " ".join(sheet_text(ws))
        if "clearance" in t or "approval" in t or "sign" in t: extra_text["clearance"] = " ".join(sheet_text(ws))
    # samples: one sheet per dataset
    samples = {}
    for t, ws in names.items():
        if "sample" in t or "extract" in t:
            srows = cells(ws); sh = find_header(srows)
            mm = re.search(r"([A-Z]{1,6}-?\d+)", ws.title)
            if sh is None or not mm:
                continue
            title = " ".join(" ".join(norm(c) for c in r if norm(c)) for r in srows[:sh])
            data = [[norm(c) for c in r] for r in srows[sh + 1:] if any(norm(c) for c in r)]
            samples[mm.group(1)] = {"header": [norm(c) for c in srows[sh]], "data": data, "rows": len(data), "title": title}
    for r in rows[h + 1:]:
        get = lambda k: " ".join(norm(r[i]) for i in col.get(k, []) if i < len(r) and norm(r[i]) and not str(r[i]).startswith("="))
        lab = lambda k: " | ".join(f"{hdr[i]}: {norm(r[i])}" for i in col.get(k, []) if i < len(r) and norm(r[i]) and not str(r[i]).startswith("="))
        ref = get("id")
        if not ref or not any(norm(c) for c in r[1:]):
            continue
        f = fields.get(ref) or fields.get("*") or {"fields": 0, "fields_meaning": 0, "fields_type": 0, "fields_key": 0, "physical": 0, "sens": [], "sens_fields": []}
        smp = samples.get(ref, {"rows": 0})
        sample_check = None
        if smp.get("rows"):
            prov = " | ".join(x for x in [get("sample"), smp.get("title", ""), extra_text.get("masking", "")] if x)
            sample_check = assess_sample(smp["header"], smp["data"], f.get("sens_fields"), text=prov)
        extra = {k: f[k] for k in ("fields", "fields_meaning", "fields_type", "fields_key")}
        extra.update({"sample_rows": smp["rows"], "identifier": True, "description": bool(get("purpose")), "flags_set": bool(f["sens"])})
        reqs = []
        for code, *_ in REQS:
            text = " | ".join(lab(k) for k in REG_MAP[code] if lab(k))
            if code in ("D7", "M2") and f["fields"]:
                text += (f" | Data dictionary: {f['fields']} fields, {f['fields_meaning']} described, "
                         f"{f['fields_type']} with a type, {f['fields_key']} keys")
            if code in ("D4", "M4") and extra_text.get("clearance"):
                text += " | Clearance: " + extra_text["clearance"][:600]
            if code == "D12" and smp["rows"]:
                text += f" | Sample sheet: {smp['rows']} rows. " + extra_text.get("masking", "")[:600]
            if code == "C1" and extra_text.get("clearance") and re.search(r"data protection", extra_text["clearance"], I):
                text += " | Clearance: DPO review against the Data Protection Act listed"
            sr = score_requirement(code, text, "", extra)
            if code == "D12" and not smp["rows"]:
                sr["result"], sr["score"] = "Not met", 0
                sr["notes"].append("No sample rows found for this dataset.")
            if code == "D12" and sample_check:
                apply_sample_gate(sr, sample_check)
            if not REG_MAP[code] and code not in ("D7", "M2"):
                sr["notes"].append("This MDA's own register has no column for this requirement.")
            sr["source_columns"] = ", ".join(hdr[i] for k in REG_MAP[code] for i in col.get(k, []))
            reqs.append(sr)
        flags = detect_flags([norm(c) for c in r] + f["sens"])
        mda["datasets"].append(rollup({
            "title": get("title"), "identifier": ref, "source_sheet": reg.title, "flags": flags, "requirements": reqs,
            "priority": get("priority"), "sample_rows": smp["rows"], "sample_check": sample_check,
            "field_catalogue": {k: f[k] for k in ("fields", "physical", "fields_type")},
            "_profile": profile_rows(smp["header"], smp["data"]) if smp.get("rows") else None,
        }))
    return mda


# --------------------------------------------------------------------------
# Reader 4: a data file with no metadata pack (sample / extract only)
# --------------------------------------------------------------------------
SAMPLE_ROW_CAP = 50000


def _sample_only_dataset(title, ident, header, data, total_rows, prov_text, embedded=None, source=""):
    sc = assess_sample(header, data, None, text=prov_text)
    sc["rows"] = total_rows
    extra = {"fields": 0, "fields_meaning": 0, "fields_type": 0, "fields_key": 0, "sample_rows": total_rows,
             "identifier": False, "description": False, "flags_set": False}
    emb = ""
    if embedded:
        extra.update({"fields": embedded["vars"], "fields_meaning": embedded["labelled"], "fields_type": embedded["vars"]})
        emb = ((f"Dictionary sheet(s) {embedded['where']}: about {embedded['vars']} field rows") if embedded.get("where") else
               (f"Embedded dictionary in the data file: {embedded['vars']} variables, {embedded['labelled']} with labels, "
                f"{embedded['value_labels']} with value labels (code lists)"))
    reqs = []
    for code, *_ in REQS:
        text = ""
        if code == "D1":
            text = title
        if code in ("D7", "M2") and emb:
            text = emb
        if code == "M8" and embedded and embedded["value_labels"]:
            text = emb + ". Code lists are embedded as value labels."
        if code == "D12":
            text = f"Data file supplied: {total_rows} rows. " + prov_text
        sr = score_requirement(code, text, "", extra)
        if code == "D12":
            apply_sample_gate(sr, sc)
        if code not in ("D1", "D7", "M2", "M8", "D12"):
            sr["notes"].append("No metadata pack received: only the data file.")
            sr["asks"] = sr["asks"] or ["Complete the MDA Metadata Pack (02 Dataset Metadata) for this dataset."]
        sr["source_columns"] = source
        reqs.append(sr)
    ds = rollup({"title": title, "identifier": ident, "source_sheet": source, "flags": detect_flags([title]),
                 "requirements": reqs, "priority": "", "sample_rows": total_rows, "sample_check": sc})
    ds["_rows"] = (header, data, total_rows, prov_text)  # used to link a pack's D12 to this file; dropped before saving
    return ds


FOLDER_NOTES = {"text": ""}


def read_sample_workbook(wb, path):
    mda = {"layout": "sample_only", "mda_level": {}, "datasets": [], "mda_name": ""}
    stem = os.path.splitext(os.path.basename(path))[0]
    sheets = list(wb.worksheets)
    notes, doc_sheets, dict_rows = [], [], 0
    for ws in sheets:  # field-notes / dictionary sheets are documentation, not datasets
        head = " ".join(sheet_text(ws, 6)).lower()
        if re.search(r"field notes|scope and field|codebook", head) or \
                re.search(r"notes|dictionary|readme|read me|^variables$|codebook|labels", ws.title.lower()):
            doc_sheets.append(ws.title)
            txt = sheet_text(ws, 5000)
            notes.append(" ".join(txt[:60]))
            dict_rows += max(0, len(txt) - 1)
    for ws in sheets:
        it = ws.iter_rows(values_only=True)
        top = []
        for row in it:
            top.append(row)
            if len(top) >= 40:
                break
        h = find_header(top)
        if h is None and top and max(sum(1 for c in r if norm(c)) for r in top) == 2:
            h = find_header(top, min_cells=2)  # narrow two-column extract (e.g. code + name)
        head = " ".join(" ".join(norm(c) for c in r if norm(c)) for r in top[:6]).lower()
        if h is None or ws.title in doc_sheets:
            continue
        header = [norm(c) for c in top[h]]
        data, total = [], 0
        prof = ColumnProfiler(header)
        for r in top[h + 1:]:
            if any(norm(c) for c in r):
                total += 1; data.append([norm(c) for c in r]); prof.add_row(r)
        for r in it:
            if any(c is not None and str(c).strip() for c in r):
                total += 1
                prof.add_row(r)
                if len(data) < SAMPLE_ROW_CAP:
                    data.append([norm(c) for c in r])
        if not total:
            continue
        title_rows = " ".join(" ".join(norm(c) for c in r if norm(c)) for r in top[:h])
        prov = " | ".join(x for x in [stem, ws.title, title_rows] + notes + [FOLDER_NOTES["text"]] if x)
        emb = {"vars": dict_rows, "labelled": dict_rows, "value_labels": 0, "where": ", ".join(doc_sheets)} if dict_rows else None
        mda["datasets"].append(_sample_only_dataset(f"{stem} / {ws.title}" if len(sheets) - len(doc_sheets) > 1 else stem, ws.title,
                                                    header, data, total, prov, embedded=emb, source=ws.title))
        mda["datasets"][-1]["_profile"] = prof.finish()
    if not mda["datasets"]:
        raise ValueError("No data table found in the workbook.")
    return mda


def read_stat_file(path):
    """SPSS .sav or Stata .dta: data plus its embedded variable and value labels."""
    stem = os.path.splitext(os.path.basename(path))[0]
    try:
        import pyreadstat
    except ImportError:
        pyreadstat = None
    if path.lower().endswith(".sav"):
        if not pyreadstat:
            raise ValueError("Reading SPSS .sav files needs the pyreadstat package.")
        _, m0 = pyreadstat.read_sav(path, metadataonly=True)
        cap = max(200, min(SAMPLE_ROW_CAP, 2_000_000 // max(1, m0.number_columns)))
        df, meta = pyreadstat.read_sav(path, row_limit=cap)
        meta.number_rows = m0.number_rows
    else:
        if pyreadstat:
            _, m0 = pyreadstat.read_dta(path, metadataonly=True)
            cap = max(200, min(SAMPLE_ROW_CAP, 2_000_000 // max(1, m0.number_columns)))
            df, meta = pyreadstat.read_dta(path, row_limit=cap)
            meta.number_rows = m0.number_rows
        else:
            import pandas as pd
            with pd.io.stata.StataReader(path) as rd:
                df = rd.read(convert_categoricals=False)
                meta = type("M", (), {"number_rows": len(df), "column_labels": list(rd.variable_labels().values()),
                                      "variable_value_labels": rd.value_labels(), "file_label": rd.data_label})
    header = [str(c) for c in df.columns]
    data = [["" if (v is None or (isinstance(v, float) and v != v)) else str(v) for v in row]
            for row in df.itertuples(index=False, name=None)]
    emb = {"vars": len(header), "labelled": sum(1 for x in (meta.column_labels or []) if x),
           "value_labels": len(meta.variable_value_labels or {})}
    expected = min(meta.number_rows or 0, locals().get("cap", SAMPLE_ROW_CAP))
    if expected and len(data) < expected:
        raise ValueError(f"File is incomplete: the header declares {meta.number_rows} rows but only {len(data)} could be read "
                         "(the copy looks cut short; ask for it again).")
    prov = " | ".join(x for x in [stem, getattr(meta, "file_label", "") or "", FOLDER_NOTES["text"]] if x)
    total = meta.number_rows or len(data)
    ds = _sample_only_dataset(stem, stem, header, data, total, prov, embedded=emb, source=os.path.basename(path))
    labels = dict(zip(header, [str(x or "") for x in (meta.column_labels or [])]))
    coded = set((meta.variable_value_labels or {}).keys())
    if pyreadstat and len(data) < total:
        ds["_profile"] = profile_stat_file(path, header, labels, coded, total)
    else:
        pr = ColumnProfiler(header, labels, coded)
        for i, c in enumerate(df.columns):
            pr.add_counts(i, df[c].value_counts(dropna=False))
        pr.rows = len(df)
        ds["_profile"] = pr.finish()
    return {"layout": "sample_only", "mda_level": {}, "mda_name": "", "datasets": [ds]}


def read_csv_file(path):
    """v1.6.0: a delimited text extract (.csv). A bare NULL (SQL export) is read as an empty value."""
    import csv
    stem = os.path.splitext(os.path.basename(path))[0]
    raw = open(path, "rb").read()
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            text = raw.decode(enc); break
        except UnicodeDecodeError:
            continue
    try:
        dialect = csv.Sniffer().sniff(text[:20000], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    rows = csv.reader(io.StringIO(text), dialect)
    header = None
    data, total, nulls = [], 0, 0
    for r in rows:
        if not any(str(c).strip() for c in r):
            continue
        if header is None:
            header = [norm(c) for c in r]
            prof = ColumnProfiler(header)
            continue
        vals = []
        for c in r:
            if str(c).strip().upper() == "NULL":
                vals.append(None); nulls += 1
            else:
                vals.append(c)
        total += 1
        prof.add_row(vals)
        if len(data) < SAMPLE_ROW_CAP:
            data.append([norm(c) for c in vals])
    if header is None or not total:
        raise ValueError("No data rows found in the CSV file.")
    prov = " | ".join([stem, FOLDER_NOTES["text"]])
    ds = _sample_only_dataset(stem, stem, header, data, total, prov, source=os.path.basename(path))
    ds["_profile"] = prof.finish()
    if nulls:
        ds.setdefault("notes", []).append(f"{nulls} cells hold the text NULL and were read as empty values.")
    return {"layout": "sample_only", "mda_level": {}, "mda_name": "", "datasets": [ds]}


DATA_EXT = (".xlsx", ".xlsm", ".sav", ".dta", ".docx", ".csv")


def has_req_columns(wb):
    ws = next((w for w in wb.worksheets if "register" in w.title.lower() and "dataset" in w.title.lower()), None)
    if not ws:
        return False
    for row in ws.iter_rows(values_only=True, max_row=8):
        if any(re.search(r"\[Req\s*\d+\]", str(c or ""), I) for c in row):
            return True
    return False


# --------------------------------------------------------------------------
# Data profile (v1.4.0): per-column statistics for every data file ingested.
# Exact statistics from a value-frequency table per column, so large files
# are profiled in full without holding every row in memory.
# --------------------------------------------------------------------------
NULL_TOKENS = {"null", "n/a", "na", "#n/a", "none", "nil", "-", "--", "?", "nan", "missing", "unknown"}
PERSONAL_HEADER = re.compile(r"(^|[^a-z])(name|names|surname|first.?name|last.?name|e.?mail|phone|mobile|tel|cell|nrc|"
                             r"passport|tpin|address|street|plot|dob|date.?of.?birth|birth.?date|account|a/c|iban|napsa|"
                             r"nhima|ssn|national.?id|soc.?sec\w*|social.?security|csn|birth|birth.?dt)([^a-z]|$)", I)
DATE_VAL = re.compile(r"^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$")
PROFILE_BINS = 10


def _num(v):
    """Float for a numeric cell, None otherwise. Text with a leading zero (codes, phones) stays text."""
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return None if v != v else float(v)
    s = str(v).strip().replace(",", "")
    if not s or (len(s) > 1 and s[0] == "0" and s[1] != "."):
        return None
    try:
        f = float(s)
    except ValueError:
        return None
    return None if f != f or f in (float("inf"), float("-inf")) else f


class ColumnProfiler:
    """Accumulates value frequencies per column; finish() returns the profile."""

    def __init__(self, header, labels=None, coded=None):
        self.header = [str(h or f"Column {i + 1}") for i, h in enumerate(header)]
        self.labels = labels or {}
        self.coded = coded or set()
        self.counts = [Counter() for _ in self.header]
        self.rows = 0

    def add_row(self, row):
        self.rows += 1
        n = len(self.header)
        for i in range(n):
            v = row[i] if i < len(row) else None
            if isinstance(v, (dt.datetime, dt.date)):
                v = v.strftime("%Y-%m-%d")
            elif isinstance(v, str):
                v = v.strip()
            self.counts[i][v] += 1

    def add_counts(self, i, value_counts, rows=None):
        """Merge a ready-made frequency table (pandas value_counts) for column i."""
        c = self.counts[i]
        for v, k in value_counts.items():
            if isinstance(v, float) and v != v:
                v = None
            c[v] += int(k)

    def finish(self):
        n = len(self.header)
        # drop trailing columns that have no header and no values (sheet width padding)
        while n > 1 and self.header[n - 1] == f"Column {n}" and set(self.counts[n - 1]) <= {None, ""}:
            n -= 1
        return {"rows": self.rows, "columns": [self._col(i) for i in range(n)]}

    def _col(self, i):
        name = self.header[i]
        cnt = self.counts[i]
        total = sum(cnt.values()) or self.rows
        nulls = placeholders = 0
        vals = Counter()
        for v, k in cnt.items():
            if v is None or (isinstance(v, float) and v != v) or (isinstance(v, str) and not v):
                nulls += k
            elif isinstance(v, str) and v.lower() in NULL_TOKENS:
                placeholders += k
                vals[v] += k
            else:
                vals[v] += k
        non_null = total - nulls
        nums = Counter()
        num_n = 0
        for v, k in vals.items():
            f = _num(v)
            if f is not None:
                nums[f] += k
                num_n += k
        real = non_null - placeholders
        kind = "empty"
        if non_null:
            if real and num_n >= 0.95 * real:
                kind = "numeric"
            elif real and sum(k for v, k in vals.items() if isinstance(v, str) and DATE_VAL.match(v)) >= 0.95 * real:
                kind = "date"
            else:
                kind = "text"
        distinct = len(vals)
        unique = sum(1 for k in vals.values() if k == 1)
        personal = bool(PERSONAL_HEADER.search(name)) or bool(PERSONAL_HEADER.search(self.labels.get(name, "") or ""))
        p = {"column": name, "label": self.labels.get(name, ""), "type": kind, "rows": total,
             "non_null": non_null, "nulls": nulls, "null_pct": round(100 * nulls / total, 2) if total else None,
             "placeholders": placeholders, "distinct": distinct, "unique": unique,
             "distinct_pct": round(100 * distinct / non_null, 2) if non_null else None, "flags": []}
        if ID_HEADER.search(name):
            p["flags"].append("identifier")
        if name in self.coded:
            p["flags"].append("coded (value labels)")
        if non_null and distinct == non_null and non_null > 1:
            p["flags"].append("all values unique")
        if distinct == 1:
            p["flags"].append("constant")
        if personal:
            p["flags"].append("personal data")
        # mode (all types); personal values are never shown
        if vals and max(vals.values()) == 1 and len(vals) > 1:
            p.update({"mode": "(no mode: every value occurs once)", "mode_count": 1, "mode_pct": round(100 / non_null, 2),
                      "modes_tied": len(vals)})
        elif vals:
            top = max(vals.values())
            modes = sorted((v for v, k in vals.items() if k == top), key=lambda x: str(x))
            mv = modes[0]
            if personal or (isinstance(mv, str) and (NRC_VAL.search(mv) or EMAIL_VAL.match(mv) or PHONE_VAL.match(mv))):
                mv = "(hidden: personal data)"
            elif kind != "numeric" and top < 3:
                mv = "(not shown: occurs fewer than 3 times)"  # rare free text can identify a person
            elif isinstance(mv, float) and mv.is_integer():
                mv = int(mv)
            p.update({"mode": mv if not isinstance(mv, str) else mv[:80], "mode_count": top,
                      "mode_pct": round(100 * top / non_null, 2), "modes_tied": len(modes)})
        if kind == "numeric" and nums:
            p.update(_numeric_stats(nums))
            if personal:
                for k in ("mean", "median", "min", "max", "range", "q1", "q3", "histogram"):
                    p.pop(k, None)
                p["hidden"] = "Values of personal-data columns are not shown."
        elif kind == "date":
            ds = Counter({v: k for v, k in vals.items() if isinstance(v, str) and DATE_VAL.match(v)})
            keys = sorted(ds)
            n = sum(ds.values())
            if personal:
                p["hidden"] = "Values of personal-data columns are not shown."
            else:
                p.update({"min": keys[0], "max": keys[-1], "median": _weighted_at(keys, ds, (n - 1) / 2)})
        elif kind == "text":
            lens = Counter()
            for v, k in vals.items():
                lens[len(str(v))] += k
            ln = sum(lens.values())
            p.update({"len_min": min(lens), "len_max": max(lens),
                      "len_mean": round(sum(l * k for l, k in lens.items()) / ln, 2) if ln else None})
        return p


def _weighted_at(keys, cnt, pos):
    """Value at 0-based position pos of the sorted expanded data (no interpolation)."""
    acc = 0
    for x in keys:
        acc += cnt[x]
        if acc > pos:
            return x
    return keys[-1]


def _quantile(keys, cnt, n, q):
    pos = q * (n - 1)
    lo, hi = int(math.floor(pos)), int(math.ceil(pos))
    a, b = _weighted_at(keys, cnt, lo), _weighted_at(keys, cnt, hi)
    return a + (b - a) * (pos - lo)


def _r(x, d=4):
    if x is None:
        return None
    x = round(x, d)
    return int(x) if float(x).is_integer() and abs(x) < 1e15 else x


def _numeric_stats(nums):
    keys = sorted(nums)
    n = sum(nums.values())
    mean = sum(v * k for v, k in nums.items()) / n
    m2 = sum(k * (v - mean) ** 2 for v, k in nums.items()) / n
    m3 = sum(k * (v - mean) ** 3 for v, k in nums.items()) / n
    m4 = sum(k * (v - mean) ** 4 for v, k in nums.items()) / n
    var_s = m2 * n / (n - 1) if n > 1 else None
    sd = math.sqrt(var_s) if var_s is not None else None
    q1, med, q3 = (_quantile(keys, nums, n, q) for q in (0.25, 0.5, 0.75))
    skew = m3 / m2 ** 1.5 if m2 > 0 else None
    kurt = m4 / m2 ** 2 - 3 if m2 > 0 else None
    lo, hi = keys[0], keys[-1]
    bins = PROFILE_BINS if hi > lo else 1
    width = (hi - lo) / bins if hi > lo else 1
    hist = [0] * bins
    for v, k in nums.items():
        j = min(bins - 1, int((v - lo) / width)) if hi > lo else 0
        hist[j] += k
    iqr = q3 - q1
    outl = sum(k for v, k in nums.items() if v < q1 - 1.5 * iqr or v > q3 + 1.5 * iqr)
    return {"count": n, "mean": _r(mean), "median": _r(med), "min": _r(lo), "max": _r(hi), "range": _r(hi - lo),
            "std": _r(sd), "variance": _r(var_s), "cv_pct": _r(100 * sd / abs(mean), 2) if sd and mean else None,
            "q1": _r(q1), "q3": _r(q3), "iqr": _r(iqr), "skew": _r(skew), "kurtosis": _r(kurt),
            "zeros": int(nums.get(0.0, 0)), "negatives": sum(k for v, k in nums.items() if v < 0), "outliers_iqr": outl,
            "histogram": {"edges": [_r(lo + width * j) for j in range(bins + 1)] if hi > lo else [_r(lo), _r(hi)],
                          "counts": hist}}


def profile_rows(header, rows, labels=None, coded=None):
    pr = ColumnProfiler(header, labels, coded)
    for r in rows:
        pr.add_row(r)
    return pr.finish()


def profile_stat_file(path, header, labels, coded, nrows):
    """Full-file profile of a .sav/.dta, read in chunks so wide survey files stay within memory.
    If the file is cut short, profile every row that can be read and record the shortfall."""
    import pyreadstat
    reader = pyreadstat.read_sav if path.lower().endswith(".sav") else pyreadstat.read_dta
    pr = ColumnProfiler(header, labels, coded)
    chunk = max(500, 3_000_000 // max(1, len(header)))
    off, truncated = 0, False

    def read(o, n):
        try:
            return reader(path, row_offset=o, row_limit=n)[0]
        except Exception:
            return None

    while True:
        lim = min(chunk, nrows - off) if nrows else chunk  # reading past the end fails in pyreadstat
        if lim <= 0:
            break
        df = read(off, lim)
        if df is None:  # damaged or short file: find the last readable row in this chunk
            lo, hi = 0, lim
            while lo < hi:
                mid = (lo + hi + 1) // 2
                if read(off, mid) is not None:
                    lo = mid
                else:
                    hi = mid - 1
            df = read(off, lo) if lo else None
            truncated = True
            if df is None or not len(df):
                break
        for i, c in enumerate(df.columns):
            pr.add_counts(i, df[c].value_counts(dropna=False))
        pr.rows += len(df)
        off += len(df)
        if truncated or len(df) < lim or (nrows and off >= nrows):
            break
    out = pr.finish()
    if truncated or (nrows and pr.rows < nrows):
        out["truncated"] = {"declared_rows": nrows, "readable_rows": pr.rows,
                            "note": f"The file declares {nrows} rows but only {pr.rows} can be read: the copy looks cut short."}
    return out


def profile_summary(prof):
    cols = prof["columns"]
    cells = sum(c["rows"] for c in cols) or 1
    return {"rows": prof["rows"], "columns": len(cols), "truncated": prof.get("truncated"),
            "numeric": sum(1 for c in cols if c["type"] == "numeric"),
            "text": sum(1 for c in cols if c["type"] == "text"),
            "date": sum(1 for c in cols if c["type"] == "date"),
            "empty": sum(1 for c in cols if c["type"] == "empty"),
            "null_cells_pct": round(100 * sum(c["nulls"] for c in cols) / cells, 2),
            "constant_columns": sum(1 for c in cols if "constant" in c["flags"]),
            "all_unique_columns": sum(1 for c in cols if "all values unique" in c["flags"])}


# --------------------------------------------------------------------------
# Reader 5: relational table pack (v1.5.0)
# A workbook of source tables with a Table_Catalog, a Data_Dictionary, Integrity_Checks and one
# META_<table> sheet per table (profile, governance, sensitivity, DQ profile, lineage, column metadata),
# as ZRA returned in Register_Tables.xlsx (2026-12). One dataset per Domain named on the META sheets.
# --------------------------------------------------------------------------
def is_table_pack(wb):
    return sum(1 for ws in wb.worksheets if ws.title.upper().startswith("META_")) >= 2


def _read_meta_sheet(ws):
    kv, lineage, columns, mode, chdr = {}, [], [], "kv", None
    for row in ws.iter_rows(values_only=True):
        v = [norm(c) for c in row]
        if not any(v):
            continue
        v = v[next(i for i, x in enumerate(v) if x):]  # labels may start in column B
        first = v[0]
        if re.match(r"^\d+\.\s", first) and not any(v[1:]):
            mode = "lineage" if re.search(r"lineage", first, I) else ("columns" if re.search(r"column", first, I) else "kv")
            continue
        if mode == "lineage":
            if first.lower() == "direction":
                continue
            lineage.append([x for x in v[:6]])
        elif mode == "columns":
            if first == "#":
                chdr = [x.lower() for x in v]
                continue
            if chdr:
                columns.append({chdr[i]: v[i] for i in range(min(len(chdr), len(v))) if chdr[i]})
        elif len(v) > 1 and first and v[1] and not first.lower().startswith("go to"):
            kv[first] = v[1]
    return {"kv": kv, "lineage": lineage, "columns": columns}


def _sheet_rows(ws, cap=SAMPLE_ROW_CAP):
    rows = [[norm(c) for c in r] for r in ws.iter_rows(values_only=True, max_row=cap + 1)]
    rows = [r for r in rows if any(r)]
    if not rows:
        return [], []
    return rows[0], rows[1:]


def read_table_pack(wb):
    mda = {"layout": "table_pack", "mda_level": {}, "datasets": []}
    names = {ws.title: ws for ws in wb.worksheets}
    metas = {}
    for t, ws in names.items():
        if t.upper().startswith("META_"):
            m = _read_meta_sheet(ws)
            tn = m["kv"].get("Table name") or t[5:]
            m["table"] = tn
            metas[tn] = m
    checks_txt = " ".join(sheet_text(names["Integrity_Checks"], 400)) if "Integrity_Checks" in names else ""
    n_checks = len(re.findall(r"\bPASS\b", checks_txt)) + len(re.findall(r"\bFAIL\b", checks_txt))
    n_pass = len(re.findall(r"\bPASS\b", checks_txt))
    contents = sheet_text(names["Contents"], 60) if "Contents" in names else []
    mda["mda_level"]["cover"] = contents[:3]
    domains = {}
    for tn, m in metas.items():
        domains.setdefault(m["kv"].get("Domain") or "Tables", []).append(m)
    for dom, ms in domains.items():
        # main table = the master table with the most personal columns (the one the sample gate matters most for), then the largest
        npii = lambda m: sum(1 for c in m["columns"] if str(c.get("pii", "")).lower() == "yes")
        ms.sort(key=lambda m: (m["kv"].get("Table type", "") != "Master", -npii(m), -int(re.sub(r"\D", "", m["kv"].get("Rows", "0")) or 0)))
        kvs = lambda k: [m["kv"].get(k, "") for m in ms if m["kv"].get(k)]
        uniq = lambda xs: list(dict.fromkeys(x for x in xs if x))
        tables = [m["table"] for m in ms]
        prefix = sorted({re.split(r"_", t)[0] for t in tables})
        ident = "/".join(p + "_*" for p in prefix)
        cols = [c for m in ms for c in m["columns"]]
        fields = len(cols)
        f_mean = sum(1 for c in cols if c.get("description") not in ("", "—"))
        f_type = sum(1 for c in cols if c.get("sql data type"))
        f_key = sum(1 for c in cols if c.get("key") not in ("", "—", None))
        pii = [(c.get("column", ""), c.get("pii category", "")) for c in cols if str(c.get("pii", "")).lower() == "yes"]
        rows_total = sum(int(re.sub(r"\D", "", m["kv"].get("Rows", "0")) or 0) for m in ms)
        main = ms[0]
        header, data = _sheet_rows(names[main["table"]]) if main["table"] in names else ([], [])
        main_pii = [(c.get("column", ""), c.get("column", "")) for c in main["columns"] if str(c.get("pii", "")).lower() == "yes"]
        coded_ok = {c.get("column", "") for c in main["columns"]
                    if re.search(r"\bFK\b", c.get("key", "") or "") or re.search(r"\d\s*=|,", c.get("allowed values / rule", "") or "")}
        line = lambda m: "; ".join(f"{k}: {m['kv'][k]}" for k in ("Description", "Grain", "Table type") if m["kv"].get(k))
        desc = " | ".join(f"{m['table']}: {line(m)}" for m in ms)
        gov = lambda k: "; ".join(uniq(kvs(k)))
        lin = [f"{m['table']} {r[0]} {r[1]} ({r[4]})" for m in ms for r in m["lineage"] if len(r) > 4]
        upstream = uniq(r[1] for m in ms for r in m["lineage"] if r and r[0].lower().startswith("upstream") and r[1] not in tables)
        downstream = uniq(r[1] for m in ms for r in m["lineage"] if r and "report" in r[0].lower())
        refs = [m["table"] for m in ms if re.search(r"reference", m["kv"].get("Table type", ""), I)]
        allowed = uniq(f"{c.get('column')}: {c.get('allowed values / rule')}" for c in cols
                       if c.get("allowed values / rule") not in ("", "—", None) and re.search(r"=|,|code|list|format|digits", c.get("allowed values / rule", ""), I))[:12]
        t = {
            "D1": f"Dataset: {dom} ({len(tables)} tables: {', '.join(tables)}). Identifier: {ident}. {desc}",
            "D2": f"{desc} | Source system: {gov('Source system')} | Business owner: {gov('Business owner')}",
            "D3": "",
            "D4": f"Business owner: {gov('Business owner')} | Data steward: {gov('Data steward')} | Technical custodian: {gov('Technical custodian')}",
            "D5": f"Source system: {gov('Source system')} | Table type: {gov('Table type')} (master/transaction tables of the source system)",
            "D6": f"{desc} | Keys: " + "; ".join(f"{m['table']} PK {m['kv'].get('Primary key', '')}, natural key {m['kv'].get('Natural / unique key', '')}" for m in ms),
            "D7": f"Per-table column metadata (META_ sheets) and Data_Dictionary: {fields} fields, {f_mean} with a description, {f_type} with a SQL data type, {f_key} keys.",
            "D8": f"Format: SQL Server tables (DB_Schema DDL), supplied as an Excel (xlsx) workbook with one sheet per table. Volume: {rows_total} rows in the supplied extract across {len(tables)} tables; "
                  + "; ".join(f"{m['table']} {m['kv'].get('Rows', '?')} rows x {m['kv'].get('Columns', '?')} columns" for m in ms),
            "D9": "Records created from " + (min(kvs("Earliest record created")) if kvs("Earliest record created") else "?") + " to " + (max(kvs("Latest record created")) if kvs("Latest record created") else "?"),
            "D10": f"Captured in {gov('Source system')}; load method: {gov('Load method')}",
            "D11": f"Refresh: {gov('Refresh frequency')}. Latest record created: " + (max(kvs("Latest record created")) if kvs("Latest record created") else ""),
            "D12": f"Sample extract: the data sheets of the workbook ({rows_total} rows; main table {main['table']} {len(data)} rows). "
                   f"Masking for non-production use: {gov('Masking for non-production use')}. Access: {gov('Access level')}",
            "D13": ("Within the source system: " + "; ".join(lin[:25]) + (". Upstream lookups: " + ", ".join(upstream) if upstream else "")
                    + (". Feeds reports: " + ", ".join(downstream) if downstream else "")) if lin else "",
            "M1": desc,
            "M2": f"Schema (DB_Schema DDL) and column metadata: {fields} fields with SQL data types, keys and descriptions; the data sheets follow the same columns.",
            "M3": f"Source: {gov('Source system')}. Schedule: {gov('Refresh frequency')}. Size: {rows_total} rows in the extract. Last record: "
                  + (max(kvs("Latest record created")) if kvs("Latest record created") else "") + f". Status: {gov('Data quality status')}",
            "M4": f"Business owner: {gov('Business owner')} | Data steward: {gov('Data steward')} | Technical custodian: {gov('Technical custodian')}",
            "M5": f"Classification: {gov('Classification')}. Highest column sensitivity: {gov('Highest column sensitivity')}. Contains personal data (PII): {gov('Contains personal data (PII)')} "
                  f"({len(pii)} PII columns). Access level: {gov('Access level')}. Masking: {gov('Masking for non-production use')}",
            "M6": f"Data quality profile per table: average column completeness, primary key duplicates {gov('Primary key duplicates')}, data quality status {gov('Data quality status')}; "
                  f"Integrity_Checks sheet: {n_pass} of {n_checks} referential integrity and business rule checks pass. No known issues reported beyond these checks.",
            "M7": f"Retention period: {gov('Retention period')}",
            "M8": ("Reference / code lists: " + ", ".join(refs) + (". Upstream lookups: " + ", ".join(upstream) if upstream else "") + ". Allowed values / format rules: " + "; ".join(allowed)) if (refs or allowed or upstream) else "",
            "M9": "",
            "M10": f"Origin: {gov('Source system')} -> load ({gov('Load method')}) -> tables {', '.join(tables)}" + ("; lineage: " + "; ".join(lin[:15]) if lin else ""),
            "C1": f"Contains personal data: {gov('Contains personal data (PII)')}; PII columns: " + ", ".join(sorted({c for c, _ in pii}))[:400],
            "C2": "",
            "C3": "Supplied as Excel (xlsx) tables; the column metadata, data dictionary and DB_Schema travel with the data.",
            "C4": "",
            "C5": "",
        }
        extra = {"fields": fields, "fields_meaning": f_mean, "fields_type": f_type, "fields_key": f_key,
                 "sample_rows": len(data), "identifier": True, "description": True, "flags_set": bool(pii)}
        sample_check = None
        if data:
            # provenance comes only from what the MDA says about the extract; "masking required for non-production use" is a policy, not a statement that this extract is masked
            prov = " | ".join(x for x in [f"Sample extract: {rows_total} rows in the data sheets.", FOLDER_NOTES.get("text", "")] if x)
            sample_check = assess_sample(header, data, main_pii, text=prov, code_lists=coded_ok)
        reqs = []
        for code, *_ in REQS:
            sr = score_requirement(code, t[code], "", extra)
            if code == "D12":
                if sample_check:
                    apply_sample_gate(sr, sample_check)
                else:
                    sr["result"], sr["score"] = "Not met", 0
                    sr["notes"].append("No data rows found for this dataset.")
            if not t[code]:
                sr["notes"].append("This table pack has no item for this requirement.")
            reqs.append(sr)
        flags = detect_flags([t["M5"], t["C1"], gov("Classification")])
        if pii:
            flags["personal"] = True
        profiles = []
        for m in ms:
            if m["table"] in names:
                h2, d2 = (header, data) if m is main else _sheet_rows(names[m["table"]])
                if d2:
                    profiles.append((m["table"], profile_rows(h2, d2)))
        mda["datasets"].append(rollup({
            "title": dom, "identifier": ident, "source_sheet": ", ".join("META_" + x for x in tables), "flags": flags,
            "requirements": reqs, "priority": "", "sample_rows": len(data), "sample_check": sample_check,
            "field_catalogue": {"fields": fields, "physical": fields, "fields_type": f_type}, "main_table": main["table"],
            "tables": [{"table": m["table"], "rows": m["kv"].get("Rows"), "columns": m["kv"].get("Columns"),
                        "type": m["kv"].get("Table type"), "dq_status": m["kv"].get("Data quality status")} for m in ms],
            "_profile": profiles[0][1] if profiles else None,
            "_profiles_extra": profiles[1:],
        }))
    return mda


# --------------------------------------------------------------------------
# Word documents (v1.5.0)
# (a) the institutional Response Templates (sections PF, PLM, PLD, DTM, DTD, CLM, CLH, CLC, CPM, CPD; columns
#     # / Item / Response / Type / Example): read as institution-level evidence and credited to the datasets
#     scored from the same folder, for the requirements the mapped sections speak to;
# (b) an MDA Metadata Pack laid out in Word (rows coded D1-D13, M1-M10, C1-C5): scored like the xlsx pack.
# Read with the standard library only (no python-docx needed on the device).
# --------------------------------------------------------------------------
DOCX_MAP = {
    "PF-2": ["D5", "D10"], "PF-4": ["M5", "C1"], "PF-5": ["C2"], "PF-6": ["C1", "M4"], "PF-7": ["C1", "M4"],
    "PF-8": ["D4", "M4"], "PF-9": ["D4", "M4"],
    "PLM-D1": ["C4", "C5"], "PLM-D2": ["D13", "M9", "C4"], "PLM-D3": ["M7"], "PLM-Q1": ["C4", "M5"], "PLD-D9": ["C4"],
    "DTM-D1": ["M4"], "DTM-D2": ["M1"], "DTM-D3": ["M5"], "DTM-D4": ["C1"], "DTM-Q3": ["D4", "M4"], "DTM-Q4": ["D13"],
    "DTD-D3": ["M6"], "DTD-I1": ["D4", "M4"], "DTD-I2": ["C5", "D5"], "DTD-I3": ["M2"], "DTD-Q2": ["M1", "M2"],
    "DTD-Q3": ["M6"], "DTD-Q4": ["M7"], "DTD-Q5": ["M8", "M9"],
    "CLM-I1": ["D5"], "CLM-I2": ["D13", "M9", "M10"], "CLM-Q6": ["C2"], "CLH-I8": ["C2"], "CLC-P3": ["C2"],
}
_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _docx_blocks(path):
    import zipfile
    import xml.etree.ElementTree as ET
    with zipfile.ZipFile(path) as z:
        root = ET.fromstring(z.read("word/document.xml"))
    body = root.find(_W + "body")
    txt = lambda e: re.sub(r"\s+", " ", "".join(t.text or "" for t in e.iter(_W + "t"))).strip()
    for el in body:
        if el.tag == _W + "p":
            st = el.find(f"{_W}pPr/{_W}pStyle")
            yield ("p", st.get(_W + "val") if st is not None else "", txt(el))
        elif el.tag == _W + "tbl":
            rows = []
            for tr in el.iter(_W + "tr"):
                rows.append(["\n".join(txt(p) for p in tc.iter(_W + "p") if txt(p)) for tc in tr.findall(_W + "tc")])
            yield ("tbl", "", rows)


def read_docx(path):
    blocks = list(_docx_blocks(path))
    tables = [b[2] for b in blocks if b[0] == "tbl"]
    coded = [r for t in tables for r in t if r and re.fullmatch(r"[DMC]\d{1,2}", (r[0] or "").strip())]
    if len(coded) >= 10:
        return "pack", _docx_pack(tables)
    sections, cur, filled, total = {}, None, 0, 0
    for kind, style, val in blocks:
        if kind == "p" and style.lower().startswith("heading"):
            mm = re.search(r"\(([A-Z]{2,4}-[A-Z]?\d+)\)", val)
            cur = (mm.group(1), val) if mm else None
        elif kind == "tbl" and cur and val and len(val[0]) >= 3:
            hdr = [h.strip().lower() for h in val[0]]
            if "response" not in hdr:
                continue
            ri = hdr.index("response")
            ii = hdr.index("item") if "item" in hdr else 1
            for r in val[1:]:
                if len(r) <= ri:
                    continue
                total += 1
                resp = r[ri].strip()
                if resp and not PLACEHOLDER.match(resp):
                    filled += 1
                    sections.setdefault(cur[0], {"title": re.sub(r"\s*\([^)]*\)\s*$", "", cur[1]), "items": []})["items"].append([r[ii].strip(), resp])
    pf1 = {i: v for i, v in (sections.get("PF-1", {}).get("items") or [])}
    return "responses", {"institution": pf1.get("Full legal name", ""), "code": pf1.get("Institution code", ""),
                         "rows": total, "filled": filled, "sections": sections}


def _docx_pack(tables):
    datasets, cur, title = [], None, ""
    for t in tables:
        hdr = [h.lower() for h in (t[0] if t else [])]
        ri = next((i for i, h in enumerate(hdr) if "response" in h), None)
        pi = next((i for i, h in enumerate(hdr) if "provided" in h), None)
        for r in t:
            if r and r[0].strip().lower() in ("dataset title", "dataset name") and len(r) > 1:
                title = r[1].strip()
            c = (r[0] or "").strip() if r else ""
            if not re.fullmatch(r"[DMC]\d{1,2}", c) or c not in REQ_INDEX:
                continue
            if cur is None or c in cur["rows"]:
                cur = {"title": title, "rows": {}}
                datasets.append(cur)
            resp = r[ri] if ri is not None and ri < len(r) else (r[-1] if len(r) > 1 else "")
            stat = r[pi] if pi is not None and pi < len(r) else ""
            cur["rows"][c] = (resp, stat)
    out = {"layout": "mda_pack_docx", "mda_level": {}, "datasets": []}
    for i, ds in enumerate(datasets, 1):
        reqs = [score_requirement(code, ds["rows"].get(code, ("", ""))[0], ds["rows"].get(code, ("", ""))[1],
                                  {"identifier": True}) for code, *_ in REQS]
        flags = detect_flags([v[0] for v in ds["rows"].values()])
        out["datasets"].append(rollup({"title": ds["title"] or f"Dataset {i}", "identifier": f"DOCX-{i}", "source_sheet": "Word",
                                       "flags": flags, "requirements": reqs, "priority": ""}))
    return out


def institution_evidence_text(ev, code):
    parts = []
    for sec, codes in DOCX_MAP.items():
        if code in codes and sec in ev["sections"]:
            s = ev["sections"][sec]
            parts.append(f"[Response Templates {sec} {s['title']}] " + "; ".join(f"{i}: {v}" for i, v in s["items"]))
    return " | ".join(parts)


def apply_institution_evidence(group, ev, src):
    """Credit institution-level answers (Word Response Templates) to every dataset scored from the same folder.
    A requirement is re-scored with the extra evidence and the better result kept; D7, D12 and M2 stay with the dataset's own evidence."""
    used = set()
    for r in group:
        changed = False
        for d in r.get("datasets", []):
            for q in d["requirements"]:
                if q["result"] == "Met" or q["code"] in ("D7", "D12", "M2"):
                    continue
                extra_txt = institution_evidence_text(ev, q["code"])
                if not extra_txt:
                    continue
                nq = score_requirement(q["code"], (q.get("response") or "") + " | " + extra_txt, "", {"identifier": True})
                if (nq["score"] or 0) > (q.get("score") or 0):
                    keep = {k: q[k] for k in ("sample_check", "source_columns") if k in q}
                    nq["notes"] = list(dict.fromkeys([n for n in q.get("notes", []) if "Not yet available" not in n and "has no item" not in n] + nq["notes"]))
                    nq["notes"].append(f"Credited from the institution's Response Templates ({src}): "
                                       + ", ".join(s for s, cs in DOCX_MAP.items() if q["code"] in cs and s in ev["sections"]) + ".")
                    nq.update(keep)
                    q.clear(); q.update(nq)
                    used.add(q["code"]); changed = True
            if changed:
                d.update(rollup(d))
        if r.get("datasets") and ev.get("institution") and (not r.get("mda_name") or r.get("mda_name_source") == "folder"):
            r["mda_name"] = ev["institution"] + (f" ({ev['code']})" if ev.get("code") and ev["code"] not in ev["institution"] else "")
            r["mda_name_source"] = "response templates"
        if r.get("datasets"):
            r["institution_evidence"] = {"file": src, "filled": ev["filled"], "rows": ev["rows"],
                                         "sections": sorted(ev["sections"]), "credited": sorted(used)}
            if changed:
                ds = r["datasets"]
                dets = [x["summary"]["determination"] for x in ds]
                r["overall"].update({"mean_score_pct": round(sum(x["summary"]["score_pct"] for x in ds) / len(ds), 1),
                                     "ready": dets.count("Ready"), "ready_with_gaps": dets.count("Ready with gaps"),
                                     "not_ready": dets.count("Not ready")})
    return sorted(used)


CLASS_FIELDS = ("data description", "data sensitivity", "data ownership", "data lifecycle")


def is_classification_register(wb):
    """An MDA's own data classification inventory: one sheet per department, attribute rows
    (Data Description, Data Sensitivity, Data Ownership, ... Data Lifecycle) and one column per data type."""
    hits = 0
    for ws in wb.worksheets[:20]:
        labels = {norm(c).lower() for r in ws.iter_rows(values_only=True, max_row=40, max_col=6) for c in r if norm(c)}
        if all(f in labels for f in CLASS_FIELDS):
            hits += 1
    return hits >= 1


def read_classification_register(wb):
    """Returns the inventory as evidence (institution level). It is not a dataset submission and is not scored."""
    units = []
    for ws in wb.worksheets:
        rows = [list(r) for r in ws.iter_rows(values_only=True)]
        attr = {}
        for r in rows:
            for j, c in enumerate(r[:6]):
                lab = norm(c)
                if lab.lower().startswith("data ") or lab.lower() in ("potential consequences", "access controls", "access level",
                                                                    "handling & storage", "compliance requirements", "specific requirements",
                                                                    "lifecycle management", "training & awareness", "policies/procedures",
                                                                    "monitoring & auditing", "risk assessment", "known threats/vulnerabilities",
                                                                    "additional comments"):
                    if lab.lower() in ("data/information type", ) or lab.lower().startswith("data classification"):
                        continue
                    vals = [norm(x) for x in r[j + 3:]]  # skip Description and Examples columns
                    attr[lab] = vals
                    break
        if "Data Description" not in attr:
            continue
        n = max(len(v) for v in attr.values())
        items = []
        for k in range(n):
            it = {f: (v[k] if k < len(v) else "") for f, v in attr.items()}
            if it.get("Data Description"):
                items.append(it)
        sens = {}
        for it in items:
            lv = (it.get("Data Sensitivity") or "not stated").strip().title()
            sens[lv] = sens.get(lv, 0) + 1
        units.append({"unit": ws.title.strip(), "data_types": len(items), "sensitivity_counts": sens,
                      "fields_answered": sorted(attr), "items": items})
    return {"layout": "classification_register", "mda_level": {}, "datasets": [], "_classification": units}


def score_workbook(path, include_examples=False):
    if path.lower().endswith((".sav", ".dta")):
        out = read_stat_file(path)
    elif path.lower().endswith(".csv"):
        out = read_csv_file(path)
    elif path.lower().endswith(".docx"):
        kind, out = read_docx(path)
        if kind == "responses":
            out = {"layout": "response_templates", "mda_level": {}, "datasets": [], "mda_name": out["institution"], "_responses": out}
    else:
        big = os.path.getsize(path) > 15 * 1024 * 1024
        wb = openpyxl.load_workbook(path, data_only=True, read_only=big)
        wb._mda_folder = os.path.basename(os.path.dirname(os.path.abspath(path)))
        titles = [ws.title.lower() for ws in wb.worksheets]
        if any(t.startswith("02") or "dataset metadata" in t for t in titles):
            out = read_mda_pack(wb, include_examples)
        elif is_table_pack(wb):
            out = read_table_pack(wb)
        elif is_classification_register(wb):
            out = read_classification_register(wb)
        elif has_req_columns(wb):
            out = read_data_pack(wb)
        elif not big and any("register" in t for t in titles) and any("dictionary" in t or "sample" in t for t in titles):
            out = read_register_pack(wb)
        else:
            out = read_sample_workbook(wb, path)
    now = dt.datetime.now(SAST)
    out.update({
        "file": os.path.basename(path),
        "file_modified": dt.datetime.fromtimestamp(os.path.getmtime(path), SAST).strftime("%Y-%m-%d %H:%M SAST"),
        "scored_at": now.strftime("%Y-%m-%d %H:%M SAST"),
        "scorer_version": __version__,
    })
    ds = out["datasets"]
    if ds:
        dets = [d["summary"]["determination"] for d in ds]
        out["overall"] = {
            "datasets": len(ds),
            "ready": dets.count("Ready"),
            "ready_with_gaps": dets.count("Ready with gaps"),
            "not_ready": dets.count("Not ready"),
            "mean_score_pct": round(sum(d["summary"]["score_pct"] for d in ds) / len(ds), 1),
        }
    else:
        out["overall"] = {"datasets": 0}
    return out


# --------------------------------------------------------------------------
# Output workbook
# --------------------------------------------------------------------------
FILL = {
    "Met": PatternFill("solid", fgColor="C6EFCE"), "Partial": PatternFill("solid", fgColor="FFEB9C"),
    "Not met": PatternFill("solid", fgColor="FFC7CE"), "N/A": PatternFill("solid", fgColor="E7E6E6"),
    "Ready": PatternFill("solid", fgColor="C6EFCE"), "Ready with gaps": PatternFill("solid", fgColor="FFEB9C"),
    "Not ready": PatternFill("solid", fgColor="FFC7CE"),
}
HEAD = PatternFill("solid", fgColor="0B5D8A")
HFONT = Font(bold=True, color="FFFFFF", name="Calibri")
WRAP = Alignment(wrap_text=True, vertical="top")


def _table(ws, header, rows, widths, start=1):
    for j, h in enumerate(header, 1):
        c = ws.cell(row=start, column=j, value=h)
        c.fill, c.font, c.alignment = HEAD, HFONT, WRAP
    for i, r in enumerate(rows, start + 1):
        for j, v in enumerate(r, 1):
            c = ws.cell(row=i, column=j, value=v)
            c.alignment = WRAP
            if isinstance(v, str) and v in FILL:
                c.fill = FILL[v]
    for j, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(j)].width = w
    ws.freeze_panes = ws.cell(row=start + 1, column=1)


def write_report(res, path, profiles=None):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Summary"
    ws["A1"] = "MDA Dataset & Metadata Readiness, automated scoring"
    ws["A1"].font = Font(bold=True, size=14, name="Cambria", color="0B5D8A")
    meta = [
        ("Institution", res.get("mda_name", "")), ("Workbook", res["file"]),
        ("Workbook last modified", res["file_modified"]), ("Layout detected", res["layout"]),
        ("Scored at", res["scored_at"]), ("Scorer version", "v" + res["scorer_version"]),
        ("Datasets scored", res["overall"].get("datasets", 0)),
        ("Ready / With gaps / Not ready", "{} / {} / {}".format(res["overall"].get("ready", 0),
                                                              res["overall"].get("ready_with_gaps", 0),
                                                              res["overall"].get("not_ready", 0))),
        ("Mean readiness score", f"{res['overall'].get('mean_score_pct', '')}%"),
        ("Status", "Automated first pass. An assessor confirms each result before it is reported."),
    ]
    for i, (k, v) in enumerate(meta, 3):
        ws.cell(row=i, column=1, value=k).font = Font(bold=True)
        ws.cell(row=i, column=2, value=v).alignment = WRAP
    r0 = 3 + len(meta) + 1
    rows = []
    for d in res["datasets"]:
        s = d["summary"]
        rows.append([d["identifier"], d["title"], s["determination"], s["score_pct"], s["part_pct"]["A"],
                     s["part_pct"]["B"], s["part_pct"]["C"], s["met"], s["partial"], s["not_met"], s["na"],
                     ", ".join(s["flags_on"]), s["reasons"]])
    _table(ws, ["Ref", "Dataset", "Determination", "Score %", "Part A %", "Part B %", "Part C %", "Met",
                "Partial", "Not met", "N/A", "Flags", "Why"], rows,
           [14, 40, 16, 9, 9, 9, 9, 6, 8, 8, 6, 22, 70], start=r0)
    ws.freeze_panes = None
    r1 = r0 + len(rows) + 2
    ws.cell(row=r1, column=1, value="Institution-level checks").font = Font(bold=True)
    for i, c in enumerate(res.get("mda_checks", []), r1 + 1):
        ws.cell(row=i, column=1, value=c["check"])
        v = "Met" if c["ok"] else "Not met"
        cell = ws.cell(row=i, column=2, value=v)
        cell.fill = FILL[v]

    # Matrix
    wm = wb.create_sheet("Matrix")
    codes = [r[0] for r in REQS]
    mrows = []
    for d in res["datasets"]:
        by = {r["code"]: r for r in d["requirements"]}
        mrows.append([d["identifier"], d["title"], d["summary"]["determination"]] + [by[c]["result"] for c in codes])
    _table(wm, ["Ref", "Dataset", "Determination"] + [c + ("*" if c in ALWAYS_BLOCKING else "") for c in codes],
           mrows, [12, 34, 16] + [8] * len(codes))
    wm.cell(row=len(mrows) + 3, column=1, value="* always blocking. C1-C3 block when the dataset's flags apply (see Detail).")

    # Detail
    wd = wb.create_sheet("Detail")
    drows = []
    for d in res["datasets"]:
        for r in d["requirements"]:
            drows.append([d["identifier"], r["code"], r["name"], r["obligation"], "Yes" if r.get("blocking") else "",
                          r["result"], r.get("provided", ""), r.get("source_columns", r.get("evidence", "")),
                          (r["response"] or "")[:1500], "; ".join(r["found"]), "; ".join(r["missing"]),
                          " ".join(r["notes"])])
    _table(wd, ["Ref", "Code", "Requirement", "Obligation", "Blocking", "Result", "MDA status", "Source / evidence",
                "Response (as submitted)", "Elements found", "Elements missing", "Notes"], drows,
           [12, 6, 24, 16, 8, 10, 14, 16, 70, 34, 34, 40])
    wd.auto_filter.ref = f"A1:L{len(drows) + 1}"

    # Follow-ups
    wf = wb.create_sheet("Follow-ups")
    frows = []
    for d in res["datasets"]:
        for r in d["requirements"]:
            if r["result"] in ("Partial", "Not met") and r["asks"]:
                pri = "1 Blocking" if r.get("blocking") and r["result"] == "Not met" else (
                    "2 Blocking (incomplete)" if r.get("blocking") else "3 Gap")
                frows.append([pri, d["identifier"], d["title"], r["code"], r["name"], r["result"],
                              " ".join(dict.fromkeys(r["asks"]))])
    frows.sort(key=lambda x: (x[0], x[1], [c[0] for c in REQS].index(x[3])))
    _table(wf, ["Priority", "Ref", "Dataset", "Code", "Requirement", "Result", "What to ask the MDA for"], frows,
           [20, 12, 34, 6, 26, 10, 90])
    wf.auto_filter.ref = f"A1:G{len(frows) + 1}"

    srows = []
    for d in res["datasets"]:
        sc = d.get("sample_check")
        if not sc:
            srows.append([d["identifier"], d["title"], "No sample", "", "", "", "No sample rows supplied for this dataset."])
            continue
        for c in sc["checks"]:
            srows.append([d["identifier"], d["title"], sc["verdict"], sc.get("provenance", ""), sc["rows"] if sc["rows"] is not None else "file",
                          c.get("gate", ""), c["check"], "Mandatory" if c.get("mandatory", True) else "Advisory",
                          "N/A" if c.get("na") else ("Pass" if c["ok"] else "Fail"), c["detail"]])
    if srows:
        wsu = wb.create_sheet("Sample intake gate", 4)
        _table(wsu, ["Ref", "Dataset", "Verdict", "Provenance", "Rows", "Gate", "Check", "Class", "Result", "Detail"], srows,
               [12, 30, 24, 26, 6, 6, 44, 10, 7, 80])
        for row in wsu.iter_rows(min_row=2, min_col=3, max_col=3):
            for c in row:
                c.fill = FILL["Met"] if c.value == ACCEPT else (FILL["Partial"] if c.value == ESCALATE else FILL["Not met"])
        for row in wsu.iter_rows(min_row=2, min_col=9, max_col=9):
            for c in row:
                c.fill = FILL["Not met"] if c.value == "Fail" else (FILL["Met"] if c.value == "Pass" else FILL.get("N/A", FILL["Met"]))
    if res.get("supporting_docs"):
        wsd = wb.create_sheet("Supporting docs")
        _table(wsd, ["Group", "Document", "Availability", "Notes"],
               [[x["group"], x["item"], x["availability"], x["notes"]] for x in res["supporting_docs"]],
               [24, 70, 14, 60])

    if profiles:
        PROFILE_COLS = ["Dataset", "Column", "Label", "Type", "Flags", "Rows", "Non-null", "NULLs", "NULL %", "Placeholders",
                        "DISTINCT", "UNIQUE", "Distinct %", "Mode", "Mode count", "Mode %", "Mean", "Median", "Min", "Max",
                        "Std dev", "Variance", "CV %", "Q1", "Q3", "IQR", "Skew", "Kurtosis (excess)", "Outliers (1.5 IQR)",
                        "Zeros", "Negatives", "Histogram (10 bins)", "Text length min/mean/max"]
        keys = ["type", "flags", "rows", "non_null", "nulls", "null_pct", "placeholders", "distinct", "unique", "distinct_pct",
                "mode", "mode_count", "mode_pct", "mean", "median", "min", "max", "std", "variance", "cv_pct", "q1", "q3",
                "iqr", "skew", "kurtosis", "outliers_iqr", "zeros", "negatives"]
        rows = []
        for pf in profiles:
            for c in pf["columns"]:
                h = c.get("histogram")
                rows.append([pf["identifier"], c["column"], c.get("label", "")]
                            + [", ".join(c[k]) if k == "flags" else c.get(k) for k in keys]
                            + [" ".join(str(x) for x in h["counts"]) if h else None,
                               f"{c['len_min']} / {c['len_mean']} / {c['len_max']}" if "len_min" in c else None])
        wpf = wb.create_sheet("Data profile", 1)
        _table(wpf, PROFILE_COLS, rows, [22, 26, 30, 9, 22] + [10] * 26 + [30, 16])
        wpf.freeze_panes = "C2"

    wmth = wb.create_sheet("Method")
    lines = [
        f"Scorer v{__version__} (updated {__updated__}); scored {res['scored_at']}.",
        "Each requirement is checked for the elements its acceptance criterion asks for.",
        "Met = every required element present with no TBC / unconfirmed wording. Partial = some elements present, "
        "or TBC wording. Not met = blank, placeholder, or no required element present. N/A = Not applicable with a reason "
        "(only where the obligation allows N/A).",
        "Score % = points / (2 x applicable requirements); Met 2, Partial 1, Not met 0.",
        "Determination: Not ready if an applicable blocking requirement is Not met; Ready with gaps if a blocking requirement "
        "is Partial or any requirement is short of Met; Ready otherwise.",
        "Blocking: D4, D5, D7, D12, M2, M4 always. C1 when personal/sensitive/health data; C2 when personal/critical/health; "
        "C3 when exchanged over public networks (flags are read from the response).",
        "D12 sample intake gate (Option B minimum acceptance standard): every applicable mandatory check must pass; there is "
        "no averaging and no conditional acceptance. Provenance is read from the submission: obfuscated real data or synthetic "
        "data generated from real data are preferred; invented synthetic data is Structural only (D12 Not met). Checks: G05 "
        f"provenance, at least {SAMPLE_MIN_ROWS} rows, no placeholders, no invented sequences; G09 no constant REDACTED "
        "replacement, keyed documented method (unkeyed hashing fails); G10 source-versus-submission profile report; G06 code "
        "lists; G03 no deletion of in-scope fields; G07 no cleansing before submission; G08 release authority for clear "
        "identifiers. Accept = D12 unchanged; Escalate to secure mode = D12 at most Partial; Structural only or Return for "
        "remediation = D12 Not met. Defects in the data itself are DQ findings, not intake failures.",
        "C1 uses a derived DPA checklist (registration, record of processing, DPIA, DPO, breach process); the official DPC checklist is pending.",
        "Data Pack (15-requirement) layout: columns are mapped to D/M/C codes (see 'Source / evidence' on Detail). "
        "C1, C2, C4, C5 were not asked in that request, so they draw on the Supporting Docs Tracker and usually become follow-ups.",
        "This is an automated first pass. Keyword evidence can over- or under-credit an answer; an assessor confirms each result.",
        "Definitions source: DM Artefact Metamodel (5W1H), Modelware Systems.",
    ]
    wmth.column_dimensions["A"].width = 140
    for i, l in enumerate(lines, 1):
        wmth.cell(row=i, column=1, value=l).alignment = WRAP
    ie = res.get("institution_evidence")
    if ie:
        wie = wb.create_sheet("Institution evidence")
        wie.cell(row=1, column=1, value=f"Credited from the institution's Response Templates ({ie['file']}): {ie['filled']} of {ie['rows']} rows answered; "
                 f"sections {', '.join(ie['sections'])}; requirements credited: {', '.join(ie['credited']) or 'none'}.").alignment = WRAP
        wie.column_dimensions["A"].width = 140
    wb.save(path)


def write_register(results, path):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Register"
    rows = []
    for res in results:
        for d in res["datasets"]:
            s = d["summary"]
            rows.append([res.get("mda_name", ""), res["file"], res["scored_at"], "v" + res["scorer_version"],
                         d["identifier"], d["title"], s["determination"], s["score_pct"],
                         ", ".join(s["blocking_not_met"]), ", ".join(s["blocking_partial"])])
    _table(ws, ["Institution", "Workbook", "Scored at", "Scorer", "Ref", "Dataset", "Determination", "Score %",
                "Blocking not met", "Blocking partial"], rows, [30, 46, 20, 8, 12, 44, 16, 9, 24, 24])
    ws.auto_filter.ref = f"A1:J{len(rows) + 1}"
    ws.cell(row=len(rows) + 3, column=1,
            value=f"Rebuilt {dt.datetime.now(SAST).strftime('%Y-%m-%d %H:%M SAST')} by MDA Readiness Scorer v{__version__}")
    wb.save(path)


# v1.7.0: content of the template's worked example (ZRA Taxpayer Register) that an MDA has left in its pack.
TEMPLATE_EXAMPLE_FIELDS = {"TPIN", "TaxpayerName", "TaxpayerType", "NRC", "RegDate", "PrimaryTaxType", "Status"}
TEMPLATE_EXAMPLE_MARKERS = [
    ("01", "ZRA-TPIN-001", "The 01 Nominations sheet still holds the worked example (Taxpayer Register (TPIN), ZRA-TPIN-001, ZRA contact). Replace it with this dataset's nomination."),
    ("05", "ZRA Domestic Taxes", "The 05 Classification sheet still holds the worked example's text (ZRA Domestic Taxes, tax assessments). Replace it with this dataset's own classification."),
    ("06", "taxpayer_sample_masked.csv", "The 06 Evidence Index still lists the worked example's files (taxpayer_schema.xlsx, taxpayer_sample_masked.csv, ...), none of which were sent. List the files you actually sent."),
]

# v1.6.0: links between a pack dataset and a data file that Howard has confirmed in writing, used when the pack's
# own 06 Evidence Index does not name the file exactly. Key: (Responses folder code, dataset identifier).
# The difference from the file the pack names is still reported as a metadata finding.
# v1.6.0: files Howard renamed after receipt, so a review still records the name the MDA sent.
# Key: (Responses folder code, current file name) -> (name as submitted, who/when).
RENAMED_FILES = {
    ("NAPSA", "Member Register_sample_masked.csv"): ("Masked Member data.csv",
        "renamed by the assessment team on 2026-12-31 to match the 06 Evidence Index"),
}
# v1.6.4: facts from the MDA's covering email, added to a requirement's notes (Howard supplied the email).
# Key: (Responses folder code, dataset identifier) -> {requirement code: [notes]}
SUBMISSION_NOTES = {
    ("NAPSA", "NPS-SSNO-001"): {
        "D12": ["NAPSA sent the sample by email on 31 Dec 2026 as 'Masked Member data.csv' and said the details of the "
                "data masking methodology will be shared later. Until they arrive, the masking method is not documented."],
    },
}
CONFIRMED_LINKS = {
    ("NAPSA", "NPS-SSNO-001"): ("Member Register.csv",
        "confirmed by the assessment team on 2026-12-31"),
    # Howard, 2026-12-31, decision card: "Link USER LIST IFMIS as the sample for the IFMIS User/Client Creation pack?" Yes.
    ("MoFNP", "PN NUMBER"): ("USER LIST IFMIS.XLSX", "confirmed by the assessment team on 2026-12-31"),
}


def link_samples(group):
    """A metadata pack and a separate sample file in the same folder: score the pack's D12 on the sample's rows."""
    packs = [r for r in group if r.get("layout") == "mda_pack"]
    samples = [d for r in group if r.get("layout") == "sample_only" for d in r["datasets"] if d.get("_rows")]
    for r in group:
        if r.get("layout") == "sample_only":
            for d in r["datasets"]:
                d.setdefault("_file", r.get("file", ""))
    if not packs:
        return
    key = lambda x: re.sub(r"[^a-z0-9]", "", str(x).lower())
    titles_in_group = [(d.get("title"), d, r.get("file", "")) for r in packs for d in r["datasets"]]

    def consistency(d, linked=None):
        """v1.5.9 (Howard 2026-12-31): the pack's metadata must describe the files actually submitted.
        Reports, without guessing which file was meant: a dataset title that names no submitted file, and a
        dictionary whose field names match no submitted file's columns."""
        out = [d.pop("_link_note")] if d.get("_link_note") else []
        out += d.pop("_template_left", None) or []
        # v1.7.0: the title must describe the dataset the pack's own answers describe
        stop = {"the", "of", "and", "a", "an", "for", "in", "to", "data", "dataset", "register", "list", "system", "information",
                "government", "national", "zambia", "ministry", "records", "record"}
        tw = {w for w in re.findall(r"[a-z]+", str(d.get("title", "")).lower()) if w not in stop and len(w) > 2}
        own = " ".join((x.get("response") or "") for x in d["requirements"] if x["code"] in ("D1",)).lower()
        if tw and own.strip() and not any(w in own for w in tw):
            out.append(f"Dataset title '{d.get('title')}' does not match the pack's own description of the dataset. "
                       f"D1 says: '{next((x.get('response') or '' for x in d['requirements'] if x['code'] == 'D1'), '')[:160]}'. "
                       "Correct the title or the answers so they describe the same dataset.")
        same = [x for x in titles_in_group if key(x[0]) == key(d.get("title")) and x[1] is not d]
        if same:
            out.append(f"Another pack in this submission uses the same dataset title '{d.get('title')}' ({', '.join(x[2] for x in same)}). "
                       "Give each dataset its own title and identifier.")
        nm = d.get("_schema_names") or []
        if nm:
            dup = sorted({n for n in nm if nm.count(n) > 1})
            if dup and len(dup) >= max(2, len(set(nm)) // 2):
                out.append(f"The 03 dictionary lists the same fields more than once ({len(dup)} fields, e.g. {', '.join(dup[:4])}), "
                           "with different types or lengths in places. Keep one definition per field.")
            for t2, d2, f2 in titles_in_group:
                n2 = set(d2.get("_schema_names") or [])
                if d2 is not d and n2 and len(set(nm) & n2) >= 0.8 * len(set(nm)) and key(t2) != key(d.get("title")):
                    out.append(f"The 03 dictionary is the same as the one in another pack ('{t2}', {f2}): "
                               f"{', '.join(sorted(set(nm) & n2)[:5])}, .... It does not describe this dataset.")
                    break
        if not str(d.get("identifier") or "").strip() or str(d.get("identifier")).strip() == "-":
            out.append("The dataset has no identifier. Give it a stable identifier in the 02 sheet.")
        serious = bool(out)
        files = [x["title"] for x in samples]
        if linked is None and files and key(d.get("title")) not in {key(f) for f in files}:
            serious = True
            out.append(f"Dataset title '{d.get('title')}' does not match any submitted data file ({', '.join(files)}), "
                       "and the pack names no submitted file as its sample.")
        names = d.get("_schema_names") or []
        if names:
            sk = {key(n) for n in names}
            cands = [linked] if linked is not None else samples
            best = None
            for x in cands:
                cols = [h for h in x["_rows"][0] if str(h or "").strip()]
                hit = [h for h in cols if key(h) in sk]
                if cols and (best is None or len(hit) / len(cols) > best[1] / best[2]):
                    best = (x["title"], len(hit), len(cols))
            if linked is not None:
                # v1.6.0: a field-by-field comparison of the dictionary with the linked file's header, reported as found
                cols = [str(h).strip() for h in linked["_rows"][0] if str(h or "").strip()]
                ck = {key(c): c for c in cols}
                exact = [c for c in cols if key(c) in sk]
                strip = lambda c: re.sub(r"^(masked|hashed|enc|encrypted|tokeni[sz]ed)_?", "", c, flags=re.I)
                prefixed = [c for c in cols if key(c) not in sk and key(strip(c)) in sk]
                matched = {key(c) for c in exact} | {key(strip(c)) for c in prefixed}
                dict_only = [n for n in dict.fromkeys(names) if key(n) not in matched]
                file_only = [c for c in cols if c not in exact and c not in prefixed]
                dups = sorted({n for n in names if names.count(n) > 1})
                d["schema_vs_sample"] = {"file": linked.get("_file") or linked["title"], "dictionary_fields": len(names),
                                         "file_columns": len(cols), "exact": exact, "prefixed": prefixed,
                                         "dictionary_only": dict_only, "file_only": file_only, "duplicates": dups}
                if dict_only or file_only or prefixed or dups:
                    msg = (f"The 03 dictionary does not use the same field names as the file. "
                           f"The dictionary has {len(names)} fields and '{linked.get('_file') or linked['title']}' has {len(cols)} columns. "
                           f"{len(exact)} names match exactly.")
                    if prefixed:
                        msg += f" {len(prefixed)} match only once 'masked_' is removed: {', '.join(prefixed)}."
                    if dict_only:
                        msg += f" In the dictionary but not in the file: {', '.join(dict_only)}."
                    if file_only:
                        msg += f" In the file but not in the dictionary: {', '.join(file_only)}."
                    if dups:
                        msg += f" Listed more than once in the dictionary: {', '.join(dups)}."
                    out.append(msg)
                    fixes = []
                    if prefixed or dict_only:
                        fixes.append("Correct the 03 dictionary so every field name is spelled exactly as the column name in the sample file"
                                     + (f" (for example {prefixed[0]}, not {strip(prefixed[0])})" if prefixed else "") + ".")
                    if dict_only:
                        fixes.append(f"Remove or correct the dictionary fields that are not in the file: {', '.join(dict_only)}.")
                    if file_only:
                        fixes.append(f"Add the file's undocumented columns to the dictionary: {', '.join(file_only)}.")
                    if dups:
                        fixes.append(f"Remove the duplicate dictionary entries: {', '.join(dups)}.")
                    d["_m2_asks"] = fixes
                    # columns the dictionary leaves out are reported; a wrong or missing dictionary name also lowers M2
                    serious = serious or bool(dict_only or prefixed or dups)
            elif best and (best[1] < 0.5 * best[2] or best[1] < min(3, best[2])):
                if False:
                    pass
                else:
                    serious = True
                    mx = max(sum(1 for h in x["_rows"][0] if str(h or "").strip() and key(h) in sk) for x in cands)
                    out.append(f"The 03 dictionary ({len(names)} fields: {', '.join(names[:15])}) does not describe any submitted "
                               f"data file: no file has more than {mx} of its column names in it.")
        if out:
            d["metadata_consistency"] = out
            m2 = next(x for x in d["requirements"] if x["code"] == "M2")
            asks = d.pop("_m2_asks", [])
            if any("submitted as" in o for o in out):
                asks.insert(0, "Send each file under the name the 06 Evidence Index gives it, or correct the Evidence Index.")
            if any(o.startswith("Dataset title") for o in out):
                asks.append("Send the data file this dataset describes, or correct the title and 06 Evidence Index to name a file you sent.")
            if any(o.startswith("The 03 dictionary") and "any submitted" in o for o in out):
                asks.append("Make the 03 dictionary describe the columns of the file you send for this dataset.")
            m2.setdefault("asks", []).extend(a for a in asks if a not in m2.get("asks", []))
            if serious and m2["result"] == "Met":
                m2.update(result="Partial", score=1)
            m2.setdefault("notes", []).extend(o for o in out if o not in m2.get("notes", []))
            d.update(rollup(d))
            if serious:
                d["summary"]["reasons"] = "Metadata does not match the submitted files. " + d["summary"].get("reasons", "")
    def words(t):
        return {w for w in re.findall(r"[a-z]+", (t or "").lower()) if w not in ("details", "data", "the", "of", "and", "sample")}
    for r in packs:
        for d in r["datasets"]:
            dw = words(d.get("title"))
            ev = d.pop("_d12_evidence", None) or []
            q = next(x for x in d["requirements"] if x["code"] == "D12")
            folder = (r.get("source_path", "").split("/")[-2:-1] or [""])[0]
            conf = CONFIRMED_LINKS.get((folder, d.get("identifier")))
            for code, extra in SUBMISSION_NOTES.get((folder, d.get("identifier")), {}).items():
                rq = next((x for x in d["requirements"] if x["code"] == code), None)
                if rq is not None:
                    rq.setdefault("notes", []).extend(n for n in extra if n not in rq["notes"])
            named = [x for pair in ev for x in pair if x]
            k = lambda t: re.sub(r"\.[a-z0-9]{2,4}$", "", re.sub(r"[^a-z0-9.]", "", str(t).lower()))
            pick = None
            if ev:
                # v1.5.7: the pack names its sample in 06 Evidence Index. v1.6.0: the file name must match exactly
                # (ignoring case, spaces and punctuation); a file whose name only contains it is not assumed.
                names = {k(x) for x in named}
                pick = next((x for x in samples if k(x.get("_file") or x["title"]) in names or k(x["title"]) in names), None)
                how = "named in the pack's 06 Evidence Index"
                ren = RENAMED_FILES.get((folder, (pick or {}).get("_file", "")))
                if pick is not None and ren:
                    d["_link_note"] = (f"The data file was sent with the wrong name. It was sent as '{ren[0]}'. "
                                       f"The 06 Evidence Index names it '{pick.get('_file')}'. It was {ren[1]}.")
            if pick is None and conf:
                pick = next((x for x in samples if (x.get("_file") or "").lower() == conf[0].lower()), None)
                if pick is not None:
                    how = conf[1].replace("confirmed", "confirmed as this dataset's sample", 1)
                    d["_link_note"] = (
                        (f"The pack's 06 Evidence Index names its sample as '{' '.join(named)}', but the file received is "
                         f"'{pick.get('_file')}'. The file names do not match. " if named else
                         f"The pack does not name its sample file; the file received is '{pick.get('_file')}'. ")
                        + f"It is linked as this dataset's sample because this was {conf[1]}.")
            if pick is None:
                if ev:
                    q.setdefault("notes", []).append(
                        "The sample named in the 06 Evidence Index (" + "; ".join(" ".join(x for x in pair if x) for pair in ev)
                        + ") is not in the folder, so no data file is linked. Other files in the folder are not assumed to be this sample.")
                else:
                    # v1.5.8 (Howard 2026-12-31): never pair files because their names look alike.
                    q.setdefault("notes", []).append("The pack does not name its sample file in the 06 Evidence Index, so no data file in the folder is linked to it.")
                consistency(d)
                continue
            header, data, total, prov = pick["_rows"]
            if q.get("sample_check", {}).get("linked"):
                continue
            sc = assess_sample(header, data, None, text=" | ".join([q.get("response", ""), prov]))
            sc["rows"], sc["linked"] = total, pick["title"]
            q["notes"] = [n for n in q["notes"] if not n.startswith(("Sample returned", "Sample is structural", "Sample to be assessed"))]
            q["notes"].append(f"Sample rows read from the separate file '{pick['title']}' ({how}).")
            apply_sample_gate(q, sc)
            d.update(rollup(d))
            consistency(d, pick)
            # show the linked sample's gate and data profile on the pack's dataset row (v1.5.4)
            d["sample_check"], d["sample_rows"], d["linked_sample"] = sc, total, pick["title"]
            if pick.get("_profile"):
                d["profile_summary"] = profile_summary(pick["_profile"])
            d["_linked_ds"] = pick
        r["overall"]["mean_score_pct"] = round(sum(x["summary"]["score_pct"] for x in r["datasets"]) / len(r["datasets"]), 1)
        dets = [x["summary"]["determination"] for x in r["datasets"]]
        r["overall"].update({"ready": dets.count("Ready"), "ready_with_gaps": dets.count("Ready with gaps"), "not_ready": dets.count("Not ready")})


# Responses subfolder code -> institution name, used when a file does not name its institution.
ENTITY_NAMES = {
    "CDR": "Centre for Infectious Disease Research in Zambia (CIDRZ)",
    "CIDRZ": "Centre for Infectious Disease Research in Zambia (CIDRZ)",
    "DPC": "Data Protection Commission (DPC)",
    "ZCA": "Zambia Centre for Accountancy Studies (ZCAS)",
    "ZCAS": "Zambia Centre for Accountancy Studies (ZCAS)",
    "ZRA": "Zambia Revenue Authority (ZRA)",
    "ZST": "Zambia Statistics Agency (ZamStats · ZST)",
    "PSPF": "Public Service Pensions Fund (PSPF)",
    "NAPSA": "National Pension Scheme Authority (NAPSA)",
    "MOFNP": "Ministry of Finance and National Planning (MoFNP)",
    "ZDH": "Zambia Statistics Agency (ZamStats · ZST)",  # ZDHS 2024 response folder
}


def institution_from_path(path):
    """Institution name from the entity subfolder (ZRA/file.xlsx) or a scored-file prefix (ZRA__file)."""
    p = str(path or "").replace("\\", "/")
    code = p.split("/")[0] if "/" in p else (p.split("__")[0] if "__" in p else "")
    code = code.strip()
    if not code:
        return ""
    return ENTITY_NAMES.get(code.upper(), code)


def main(argv=None):
    ap = argparse.ArgumentParser(description=f"MDA Readiness Scorer v{__version__}")
    ap.add_argument("folder", help="Responses folder (or a single .xlsx)")
    ap.add_argument("--out", help="Output folder (default <folder>/Scored)")
    ap.add_argument("--include-examples", action="store_true", help="Also score 'Example' sheets (validation)")
    ap.add_argument("--force", action="store_true", help="Re-score even if the output is newer than the workbook")
    a = ap.parse_args(argv)

    if os.path.isfile(a.folder):
        files = [a.folder]
        base = os.path.dirname(os.path.abspath(a.folder))
    else:
        base = a.folder
        files = []
        for root, dirs, fs in os.walk(base):
            dirs[:] = [d for d in dirs if d.lower() not in ("scored", "archive", "_to_delete")]
            files += [os.path.join(root, f) for f in fs
                      if f.lower().endswith(DATA_EXT) and not f.startswith("~$") and "__SCORED" not in f]
        files.sort()
    out = a.out or os.path.join(base, "Scored")
    os.makedirs(out, exist_ok=True)
    print(f"MDA Readiness Scorer v{__version__}  |  {len(files)} workbook(s)  |  output: {out}")
    results, todo, errors, by_folder = [], [], [], {}
    for f in files:
        folder = os.path.dirname(f)
        FOLDER_NOTES["text"] = " ".join(
            open(os.path.join(folder, t), encoding="utf-8", errors="replace").read()[:6000]
            for t in sorted(os.listdir(folder)) if t.lower().endswith((".txt", ".md")))
        rel = os.path.relpath(f, base)
        stem = os.path.splitext(rel)[0].replace(os.sep, "__").replace("/", "__")
        jpath = os.path.join(out, stem + "__SCORED.json")
        xpath = os.path.join(out, stem + "__SCORED.xlsx")
        if not a.force and os.path.exists(jpath) and os.path.getmtime(jpath) >= os.path.getmtime(f):
            with open(jpath, encoding="utf-8") as fh:
                results.append(json.load(fh))
            print(f"  = {stem}: unchanged, kept previous score")
            continue
        try:
            res = score_workbook(f, a.include_examples)
        except Exception as e:  # keep going on bad files
            print(f"  ! {stem}: {e}")
            errors.append({"file": rel, "error": str(e)})
            continue
        res["source_path"] = rel.replace(os.sep, "/")
        if not res.get("mda_name"):
            derived = institution_from_path(res["source_path"])
            if derived:
                res["mda_name"] = derived
                res["mda_name_source"] = "folder"
        by_folder.setdefault(folder, []).append(res)
        todo.append((stem, res, jpath, xpath))
    # v1.7.3: a blank template left in an MDA's folder is not a submission; it gets no score and no register row
    blank = {id(r) for g in by_folder.values() for r in g if r.get("layout") == "mda_pack" and not r.get("datasets")}
    for stem, res, _, _ in todo:
        if id(res) in blank:
            print(f"  - {stem}: blank metadata pack template, not scored")
    todo = [t for t in todo if id(t[1]) not in blank]
    by_folder = {k: [r for r in g if id(r) not in blank] for k, g in by_folder.items()}
    for group in by_folder.values():
        link_samples(group)
        for r in [x for x in group if x.get("layout") == "response_templates"]:
            credited = apply_institution_evidence([x for x in group if x is not r], r["_responses"], r["file"])
            r["credited"] = credited
    stem_of = {id(d): stem for stem, res, _, _ in todo for d in res.get("datasets", [])}
    # v1.6.1 (Howard 2026-12-31): a data file that a pack names as its sample belongs to that pack's dataset only.
    # It gets no SCORED file or register row of its own; its PROFILE is still written for the pack row to show.
    linked_ids = {id(d["_linked_ds"]) for _, res, _, _ in todo for d in res.get("datasets", []) if d.get("_linked_ds") is not None}
    for stem, res, jpath, xpath in todo:
        sample_of_pack = res.get("layout") == "sample_only" and res.get("datasets") and all(id(d) in linked_ids for d in res["datasets"])
        for d in res.get("datasets", []):
            d.pop("_schema_names", None)
            d.pop("_d12_evidence", None)
            ln = d.pop("_linked_ds", None)
            if ln is not None and id(ln) in stem_of and d.get("profile_summary"):
                d["profile_file"] = os.path.basename(stem_of[id(ln)]) + "__PROFILE.json"
        if res.get("layout") == "response_templates":  # institution evidence, not a dataset submission
            ev = res.pop("_responses")
            with open(os.path.join(out, stem + "__RESPONSES.json"), "w", encoding="utf-8") as fh:
                json.dump({"file": res["file"], "source_path": res.get("source_path", ""), "mda_name": res.get("mda_name", ""),
                           "read_at": res["scored_at"], "scorer_version": __version__, "credited_to_datasets": res.get("credited", []),
                           "section_map": DOCX_MAP, **ev}, fh, indent=2, ensure_ascii=False)
            print(f"  + {stem}: Response Templates, {ev['filled']} of {ev['rows']} rows answered in {len(ev['sections'])} sections; "
                  f"credited to datasets in the same folder: {', '.join(res.get('credited') or []) or 'nothing (no dataset file beside it)'}")
            continue
        if res.get("layout") == "classification_register":  # institution evidence (M5/M7 context), not a dataset submission
            units = res.pop("_classification")
            with open(os.path.join(out, stem + "__CLASSIFICATION.json"), "w", encoding="utf-8") as fh:
                json.dump({"file": res["file"], "source_path": res.get("source_path", ""), "mda_name": res.get("mda_name", ""),
                           "read_at": res["scored_at"], "scorer_version": __version__, "units": units}, fh, indent=2, ensure_ascii=False)
            print(f"  + {stem}: data classification inventory, {len(units)} units, "
                  f"{sum(u['data_types'] for u in units)} data types (evidence, not scored)")
            continue
        profiles = []
        for d in res["datasets"]:
            d.pop("_rows", None)
            pf = d.pop("_profile", None)
            extra_pf = d.pop("_profiles_extra", None) or []
            if pf:
                profiles.append({"identifier": d["identifier"], "title": d["title"] + (f" · {d['main_table']}" if d.get("main_table") else ""), **pf})
                for tname, epf in extra_pf:  # table pack: the other tables of the dataset
                    profiles.append({"identifier": d["identifier"] + "/" + tname, "title": tname, **epf})
                d["profile_summary"] = profile_summary(pf)
                d["profile_file"] = os.path.basename(stem) + "__PROFILE.json"
        if profiles:
            with open(os.path.join(out, stem + "__PROFILE.json"), "w", encoding="utf-8") as fh:
                json.dump({"file": res["file"], "source_path": res.get("source_path", ""), "mda_name": res.get("mda_name", ""),
                           "profiled_at": res["scored_at"], "scorer_version": __version__, "datasets": profiles},
                          fh, ensure_ascii=False, separators=(",", ":"), default=str)
        if sample_of_pack:
            for x in (jpath, xpath):  # remove a stale stand-alone result from an earlier run
                if os.path.exists(x):
                    os.remove(x)
            print(f"  + {stem}: sample of a pack dataset; scored under that dataset, profile written")
            continue
        with open(jpath, "w", encoding="utf-8") as fh:
            json.dump(res, fh, indent=2, ensure_ascii=False)
        write_report(res, xpath, profiles)
        results.append(res)
        o = res["overall"]
        print(f"  + {stem}: {o.get('datasets', 0)} dataset(s); ready {o.get('ready', 0)}, "
              f"with gaps {o.get('ready_with_gaps', 0)}, not ready {o.get('not_ready', 0)}; "
              f"mean {o.get('mean_score_pct', '-')}%")
        for d in res["datasets"]:
            s = d["summary"]
            print(f"      {d['identifier'] or '-':<14} {s['determination']:<16} {s['score_pct']:>5}%  {d['title'][:60]}")
    if results:
        write_register(results, os.path.join(out, "Scoring_Register.xlsx"))
    if errors:
        with open(os.path.join(out, "Unreadable_files.json"), "w", encoding="utf-8") as fh:
            json.dump({"checked_at": dt.datetime.now(SAST).strftime("%Y-%m-%d %H:%M SAST"), "files": errors}, fh, indent=2)
    return 0


if __name__ == "__main__":
    sys.exit(main())
