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

__version__ = "1.2.0"
__updated__ = "2026-12-08 14:48 SAST"

import argparse
import datetime as dt
import json
import os
import re
import sys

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


def read_mda_pack(wb, include_examples=False):
    mda = {"layout": "mda_pack", "mda_level": {}, "datasets": []}
    # 00 Transmittal
    for ws in wb.worksheets:
        if ws.title.lower().startswith("00"):
            for row in cells(ws):
                if row and row[0]:
                    mda["mda_level"][norm(row[0])] = norm(row[1] if len(row) > 1 else "")
    mda["mda_name"] = next((v for k, v in mda["mda_level"].items() if k.lower().startswith("mda")), "")

    # shared sheets (one per pack in the template)
    schema = {"fields": 0, "fields_meaning": 0, "fields_type": 0, "fields_key": 0}
    flags_y = {}
    class_text = []
    for ws in wb.worksheets:
        t = ws.title.lower()
        if t.startswith("03"):
            for row in cells(ws)[3:]:
                if row and norm(row[0]):
                    schema["fields"] += 1
                    schema["fields_meaning"] += bool(norm(row[1]) if len(row) > 1 else "")
                    schema["fields_type"] += bool(norm(row[2]) if len(row) > 2 else "")
                    k = norm(row[5]).lower() if len(row) > 5 else ""
                    schema["fields_key"] += k in ("pk", "fk", "bk") or "key" in k
        if t.startswith("05"):
            for row in cells(ws):
                if row and row[0]:
                    k, v = norm(row[0]), norm(row[1] if len(row) > 1 else "")
                    class_text.append(f"{k}: {v}")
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
        }))
    mda["mda_checks"] = mda_level_checks_pack(mda["mda_level"])
    return mda


def mda_level_checks_pack(t):
    def has(prefix):
        return next((v for k, v in t.items() if k.lower().startswith(prefix)), "")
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


def sample_provenance(text):
    """Classify where the sample came from, from the submission's own words."""
    t = text or ""
    if PROV_FROM_REAL.search(t):
        return "Synthetic from real data"
    if PROV_INVENTED.search(t):
        return "Invented synthetic data"
    if PROV_OBFUSC.search(t):
        return "Obfuscated real data"
    if PROV_REAL.search(t):
        return "Real data, not stated as masked"
    return "Not stated"


def assess_sample(header, data, sens_fields=None, text=""):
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
            nums = []
            for r in rows:
                v = re.sub(r"\D", "", r[j]) if j < len(r) else ""
                if v and len(v) >= 4:
                    nums.append(int(v))
            if len(nums) >= 3 and (all(b - a == 1 for a, b in zip(nums, nums[1:])) or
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
                 and re.search(r"gender|status|type|sex|marital|scanned|paid|approval|ministry|code", h, I)]
        add("G06", "Coded columns come with their code lists", not coded,
            ("Bare codes with no code list in the pack: " + ", ".join(coded)) if coded else "No bare codes.")
        if sens_fields:
            hl = " ".join(hdr).lower()
            covered = [f for f, phys in sens_fields
                       if any(tok and tok.lower() in hl for tok in re.split(r"[/;()]| or ", phys or "") if len(tok.strip()) > 2)]
            add("G03", "Sensitive fields in scope are not deleted from the sample", len(covered) >= len(sens_fields) / 2,
                f"{len(covered)} of {len(sens_fields)} sensitive catalogue fields appear as sample columns. Field deletion "
                "fails the gate while the field stays in scope; tokenise it instead.")
        clear = sorted({k for r in rows for c in r if c for k, p in (("email", EMAIL_VAL), ("phone", PHONE_VAL), ("NRC", NRC_VAL)) if p.search(c)})
        if synthetic:
            add("G08", "No clear direct identifiers without release authority", True, "Not applicable: synthetic values.", na=True)
        else:
            add("G08", "No clear direct identifiers without release authority", not clear or bool(RELEASE_TXT.search(text)),
                ("Clear " + ", ".join(clear) + " values in the sample" + (" with release approval stated; confirm the release covers them."
                 if RELEASE_TXT.search(text) else " and no release authority stated.")) if clear else "No clear emails, phone numbers or NRCs found.")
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
                                   "Public = Level 1, Internal = Level 2, Confidential = Level 3, Restricted = Level 4.")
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
def score_workbook(path, include_examples=False):
    wb = openpyxl.load_workbook(path, data_only=True)
    titles = [ws.title.lower() for ws in wb.worksheets]
    if any(t.startswith("02") or "dataset metadata" in t for t in titles):
        out = read_mda_pack(wb, include_examples)
    elif any("register" in t and "dataset" in t for t in titles):
        out = read_data_pack(wb)
    else:
        raise ValueError("Layout not recognised: expected a '02 Dataset Metadata' sheet or a 'Dataset Register' sheet.")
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


def write_report(res, path):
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
        files = sorted(os.path.join(base, f) for f in os.listdir(base)
                       if f.lower().endswith(".xlsx") and not f.startswith("~$") and "__SCORED" not in f)
    out = a.out or os.path.join(base, "Scored")
    os.makedirs(out, exist_ok=True)
    print(f"MDA Readiness Scorer v{__version__}  |  {len(files)} workbook(s)  |  output: {out}")
    results = []
    for f in files:
        stem = os.path.splitext(os.path.basename(f))[0]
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
            continue
        with open(jpath, "w", encoding="utf-8") as fh:
            json.dump(res, fh, indent=2, ensure_ascii=False)
        write_report(res, xpath)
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
    return 0


if __name__ == "__main__":
    sys.exit(main())
