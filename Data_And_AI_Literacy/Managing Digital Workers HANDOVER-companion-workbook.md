---
title: Handover: Managing Digital Workers Companion Workbook (HTML application)
version: 1.0.0
date: 2026-12-06
prepared_by: Howard Diesel (prepared with Claude)
status: ready to start a new project
---

# Handover: Managing Digital Workers Companion Workbook

Version 1.0.0 · 2026-12-06 · Prepared by Howard Diesel (with Claude)

This document is self-contained. A new project can start from it without reading any other thread.

## 1. What to build, in one paragraph

Build an HTML application that lets a manager work through every exercise and tool in Bryant Lister's book *Managing Digital Workers: People, Processes, and Governance for an AI-Powered World* (first edition, © 2027 Bryant Lister) on their own real workflow. It starts with the Chapter 5 classification and runs to the Chapter 12 capstone, the Chapter 13 compliance handoff and the Appendix B development path. Each tool's record links to the records it depends on, so one digital worker builds up a single traceable file. That file runs from allocation, assignment, authority, verification and scorecard through incident, improvement, hybrid team and compliance. The app holds no data. Everything loads from and saves to a private GitHub repo.

## 2. Does Bryant already have a companion workbook?

Checked on 2026-12-06 against the full manuscript text, Bryant's brief to Howard and Howard's technical review:

- The manuscript has **no companion workbook, download link, website or template pack**. The tools are printed inside the chapters as field lists and numbered steps.
- Howard's technical review **recommends** one: "Keep the book readable, but add a companion workbook." The fluency review recommends the same thing, because the reader already carries about ten named tools.
- Bryant may have materials outside the manuscript that we have not seen. This is recorded as decision **D-01** below, and the build plan allows for importing his templates.

## 3. Users and purpose

| Persona | Who | What they need from the workbook |
|---|---|---|
| Primary: Manager reader | A manager or project leader responsible for digital workers, with limited AI experience (the book's persona) | Work an exercise on a real workflow, see the worked example beside it, save, come back, and print or export a clean record |
| Secondary: Executive reader | Sponsors scaling beyond one pilot (Ch 14) | A portfolio view of all digital workers, their owners, autonomy bands, scorecard status and open incidents |
| Secondary: Specialists | Legal, Privacy, Security, Risk, Audit (Ch 13 handoff) | A read-only Compliance Record that pulls in the linked records |
| Facilitator | Bryant, Howard or a trainer running a workshop | A worked-example (refund case) project to demonstrate, and a "blank exercise" mode per chapter |

Fluency target for the app's own text: **E3-M3-F3** (plain, structured, action-enabling). Every screen states what the reader will produce and when the exercise is complete, using the book's own completion tests.

## 4. Inventory of tools and exercises

These are the tools the workbook must model. The fields come from the manuscript (chapter and section named), so the build can be checked against the book.

| # | Tool / exercise | Chapter | Structure in the book | Links to |
|---|---|---|---|---|
| T1 | Digital Work Classification Worksheet | Ch 5 | 13 fields: business outcome; workflow boundaries; task or decision; current owner and effort; stability and variation; consequence and reversibility; verification; human value; review feasibility; proposed classification (Human only / Human-led with AI support / AI-led with human review / Digital-worker autonomous); evidence and assumptions; reclassification triggers; workforce and customer impact | One row per task in a workflow |
| E1 | Exercise: Classify One Real Workflow | Ch 5 | 7 steps, ending in "select one bounded place to learn" | T1 |
| T2 | Digital Work Assignment | Ch 6 | 10 elements: objective; inputs; context; constraints; authority; required process; output; success; exceptions; escalation route | One T1 task classified as anything other than Human only |
| E2 | Exercise: Build One Digital Work Assignment | Ch 6 | 10 steps plus testing on ordinary and difficult cases | T2 |
| T3 | Authority and Escalation Matrix | Ch 7 | Per action: autonomy band (Assist / Recommend / Act with approval / Act with exceptions / Autonomous within mandate); risk; reversibility; evidence supporting confidence; boundary; approval rule; escalation triggers and destinations; enforceability check; accountable manager and suspension owner | T2 |
| E3 | Exercise: Build an Authority and Escalation Matrix | Ch 7 | 10 steps; test one ordinary case and at least three boundary cases | T3 |
| T4 | Verification Plan | Ch 8 | 10 steps: consequential outputs; ground truth; method; error types (hallucination, drift, false positive, false negative, inconsistency); benchmark; boundary and adversarial scenarios; confidence calibration; coverage and ownership; failure responses; evidence preserved | T2, T3 |
| E4 | Exercise: Build a Verification Plan | Ch 8 | Run on ordinary cases and cases designed to fail | T4 |
| T5 | Digital Worker Scorecard | Ch 9 | Header (worker, business purpose, assignment and authority, review period). Per measure: measure; definition; source; baseline; target or range; trend; trigger; owner. Six core operating measures plus business outcome | T2, T4 |
| E5 | Exercise: Build a Scorecard for One Digital Worker | Ch 9 | Five to seven measures, one trigger each, cadence | T5 |
| T6 | Digital Worker Incident Lifecycle + Incident Record | Ch 10 | 8 stages (Detect, Contain, Suspend or override, Investigate, Correct, Test, Restore, Monitor). Record has 12 fields: statement; business impact; time and scope; current control; continuity plan; evidence preserved; accountable owner; investigation status; correction and impact repair; test criteria; restoration plan; monitoring and closure | T3, T5 |
| E6 | Exercise: Run a Digital-Worker Tabletop | Ch 10 | 7 steps on the "outside its mandate" scenario | T6 |
| T7 | Digital Worker Improvement Plan + ten levers | Ch 11 | 12 fields: business purpose; observed gap; scope; recent changes; likely lever; proposed change; success criteria; test set; authority and risk review; rollout plan; version record; lifecycle decision. Levers: instructions, context, knowledge, memory, tools, workflow, model, permissions, thresholds, integrations | T5, T6 |
| T8 | Capability inventory and version record | Ch 11, Ch 14 | One entry per digital worker: owner, version, status, lifecycle decision | All |
| E7 | Exercise: Diagnose One Digital Worker | Ch 11 | Six lifecycle outcomes (improve, upgrade, redesign, restrict, replace, retire) | T7 |
| T9 | Hybrid Team Operating Model | Ch 12 | 10 parts: business outcome; human and digital roles; end-to-end owner; workflow and handoffs; shared context; supervision; reliance rules; coordination; transition plan; fairness and contestability | Several T2s and T8 |
| E8 | Capstone: Redesign One Business Function | Ch 12 | Brings all eight responsibilities together | T1-T9 |
| T10 | Digital Worker Compliance Record | Ch 13 | Identity and ownership; use and population; data and systems; organizational role; applicable requirements; assessments and approvals; assignment and authority (attached); validation and monitoring (attached); transparency and rights; and further items in the chapter | Pulls T2, T3, T4, T5 |
| E9 | Exercise: Conduct a Compliance Handoff | Ch 13 | Handoff to Legal, Privacy, Compliance, Risk, Security, Audit | T10 |
| T11 | Five-stage organizational build | Ch 14 | Stages through "Pilot the system" and "Measure and expand" | T8 portfolio |
| E10 | Exercise: Map Your Development Path | App B | 7 steps; proposed levels Supervisor, Manager, Executive; evidence record | Reader's own artifacts |

Before release, confirm the exact wording of every field against the final manuscript (decision D-04). Wording may change in Bryant's edit.

## 5. Features

**Must have (v1.0.0)**

1. **Workbook project per workflow.** A reader creates a workbook for one real workflow, adds tasks (T1) and promotes a task to a digital worker. That worker then gets T2 to T7, T10 and its T8 inventory entry.
2. **Guided exercise screens.** Each exercise shows its numbered steps, one labelled field per element, the book's completion test, and a "See the worked example" panel. The worked example is the refund case used in Chapters 5 to 8, plus the inventory and credit cases.
3. **Linked records.** For example, the Compliance Record shows the linked Assignment, Matrix, Verification Plan and Scorecard read-only, so nothing is typed twice.
4. **Progress map.** The eight responsibilities run in the book's order, with each tool's status (not started, in progress, complete by the book's test) for the selected digital worker.
5. **Checks that teach.** Each check is a soft prompt, never a block. Examples: a T1 task classified "AI-led with human review" with an empty Review feasibility field; a T3 action at Act with exceptions or higher with no enforceability check; a T5 measure with no trigger or owner; an incident with no evidence preserved before correction.
6. **Export.** Word export per tool and per digital worker, with Author and Last Modified set to the signed-in user's name, plus JSON export and import.
7. **Portfolio view (executive).** One table of all digital workers: owner, autonomy band per action, scorecard status, open incidents, last version change, lifecycle decision.

**Should have (v1.1)**

- Tabletop mode for E6: a timed walk through the eight incident stages.
- Workshop mode: a facilitator opens a blank exercise for a group and exports all answers.
- Print layouts that match the book's chapter order.

**Not in scope:** running or monitoring real AI systems; legal opinions (T10 records facts and evidence, and Legal still gives the opinion, as the book says); any certification or assessment claim (Appendix B levels stay "proposed").

## 6. Data model (JSON, stored in the private repo)

Folder: `modelware_app_storage/DigitalWorkerWorkbook/` (decision D-02 may move it).

```
workbooks.json                      registry: [{workbook_id, title, owner, created, status}]
workbooks/<workbook_id>/
  workbook.json                     {workbook_id, title, business_outcome, workflow_boundaries, owner, created, updated, app_version}
  tasks.json                        [T1 rows: {task_id, task, current_owner_effort, stability_variation, consequence_reversibility,
                                       verification, human_value, review_feasibility, classification, evidence_assumptions,
                                       reclassification_triggers, workforce_customer_impact, worker_id|null}]
  workers/<worker_id>/
    profile.json                    {worker_id, name, purpose, business_owner, operational_manager, technical_owner, vendor,
                                       version, status, lifecycle_decision}   (T8 entry)
    assignment.json                 T2: {objective, inputs[], context, constraints[], authority, process[], output, success, exceptions[], escalation}
    authority_matrix.json           T3: {actions:[{action, band, risk, reversibility, confidence_evidence, boundary, approval_rule,
                                       escalation:{triggers[], destination, package, prohibited}, enforceability:{checked_by, date, note},
                                       accountable_manager, suspension_owner}], boundary_tests[]}
    verification_plan.json          T4
    scorecard.json                  T5: {header, measures:[{measure, definition, source, baseline, target, trend, trigger, owner}], cadence}
    incidents/<incident_id>.json    T6: {stage, record:{12 fields}, timeline[]}
    improvement_plans/<id>.json     T7
    compliance_record.json          T10 (links, not copies)
  hybrid_team.json                  T9
  dev_path/<person>.json            E10
reference/
  tools.json                        the tool and field definitions (labels, help, book chapter, completion test): the app renders from this
  worked_examples.json              refund, inventory and credit examples (only with Bryant's permission, D-03)
```

**Rules for every record:**
- Long text is stored as labelled parts and bullet arrays, not single paragraphs. For example, `constraints[]` and `exceptions[]` are lists.
- Each record carries `updated`, `updated_by` and `app_version`.
- Links are by id only. A record never holds a copy of another record.
- `reference/tools.json` drives the screens, so a field change in the book means a data change, not a code change.

## 7. Build standards (Howard's standing rules)

1. **No data in the app.** Everything loads from and saves to the private `modelware_app_storage` repo through the GitHub contents API. Use the same technique and localStorage connection keys as the ACPP board (`acpp.gh.pat`, `owner`, `repo`, `branch`, `dir`). Only connection keys and per-viewer UI state may live in localStorage: no embedded seed data, no register caches, no download fallback. If the repo is not connected, show a "Connect the private repo" card and stop. Reference implementation: `data-management-tools/Fluency_Validator/index.html` (v2.6.0), which has the GitHub panel, `ghGetPath`, `ghPutPath`, the in-browser Word export (`zipStore` + WordprocessingML) and project grouping.
2. **Versioning.** Use `<meta name="version" content="1.0.0">` in the `<head>`, and a badge read from that tag by script. Bump PATCH for a fix, MINOR for a feature and MAJOR for a redesign, editing only the meta tag. Also add `<meta name="build-date">`. Never rename the tag.
3. **Navigator pickup.** Put the app at `data-management-tools/Digital_Worker_Workbook/index.html`, as the main index of its own folder. Sub-pages stay hidden. The Modelware Asset Navigator's `build-manifest.mjs` reads the version tag, and its "updated" date comes from git.
4. **Readable text, never squashed.** Use labelled fields, one per element. Every textarea auto-grows to its full content with no inner scroll. Long values never go in truncated single-line inputs. Use bullets for lists. Word exports use one table row per field.
5. **Screen check.** Before each delivery, check the layouts in headless Chrome at about 1300 px and 420 px.
6. **Git.** Claude pulls and pushes `data-management-tools` (code) and `modelware_app_storage` (data) and reports the commits. Commits carry the Co-Authored-By attribution.

## 8. Decisions to capture (record answers in `DigitalWorkerWorkbook/decisions.json`)

Build on the default in each row until the decision is recorded. Every default can be reversed.

| ID | Decision | Owner | Default until decided |
|---|---|---|---|
| D-01 | Does Bryant have existing templates or workbook material to import or align with? | Bryant | Build from the manuscript's field lists; `reference/tools.json` can absorb his templates later |
| D-02 | Hosting and data for readers: Modelware pilot in Howard's private repo, each reader's own GitHub repo, or a hosted back end later | Bryant and Howard | Pilot in `modelware_app_storage` for Howard and Bryant only. Keep storage behind one adapter so the back end can change |
| D-03 | Copyright and permission: the tool structures, field wording and worked examples are Bryant's copyrighted work (© 2027, all rights reserved). Is a companion app permitted, and under whose name and brand? | Bryant | Build only for a private pilot. Reproduce field labels, not chapter text. Leave worked examples out of `reference/` until permission is recorded |
| D-04 | Final wording of tools after Bryant's edit, including any additions from Howard's technical review that Bryant accepts (for example a worker profile, layered accountability terms, measurement formulas) | Bryant | Use the current manuscript. Additions sit behind a "proposed extension" flag |
| D-05 | Ownership and attribution of the app (Bryant, Modelware, or joint), and the name shown on screen | Bryant and Howard | "Companion Workbook for Managing Digital Workers (pilot)" with no brand claim |
| D-06 | Whether the workbook links to the Appendix B proposed credential | Bryant | No link. The levels are shown as "proposed" only |
| D-07 | Distribution: free with the book, paid, or workshop-only | Bryant | Private pilot, not distributed |

## 9. Delivery plan

1. **Scaffold (v0.1.0).** Folder, GitHub panel, connect card, version badge, `reference/tools.json` for T1 to T3, and workbook and task CRUD.
2. **Core chain (v0.5.0).** T1 to T5 with links, checks, progress map, and Word export per tool.
3. **Operations (v0.9.0).** T6 incident lifecycle and record, T7 improvement plan with the ten levers, and T8 inventory.
4. **Team and compliance (v1.0.0).** T9, T10 (with linked attachments), E10, the portfolio view, and a full-worker Word export.
5. **Acceptance.** Work the refund example end to end and the capstone (E8) on one function. Every completion test from the book can be ticked, and screens are checked at 1300 and 420 px.

## 10. Source references

- Manuscript text: project file `uploads` (Managing_Digital_Workers_with_Cover_and_Copyright.pdf.txt). Chapters 5 to 13 and Appendix B hold the tools.
- Fluency review of the book (v1.2.0): `modelware_app_storage/ACPP/database/fluency_reports/mdw-bryant-lister/`. Its fit findings (the tool map early in the book, a glossary of named tools, and the reader's tool load) apply to this app's design.
- Reference app for the repo technique and Word export: `data-management-tools/Fluency_Validator/index.html`.
