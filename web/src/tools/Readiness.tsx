import type { DescriptionTransfer } from "../lib/descriptionJourney";
import ToolStatus from "../components/ToolStatus";
import { useEffect, useRef, useState } from "react";
import { Compass, Download, ArrowRight, RotateCcw } from "lucide-react";
import { api, Bootstrap, downloadJSON, format, DescriptionSample } from "../lib/api";
import DescriptionLibrary, { descriptionProvenance, MarketListingSource } from "../components/DescriptionLibrary";
import ListingConditions, { ListingCondition } from "../components/ListingConditions";
import EvidencePlanner, { ActionPlan, EvidenceAction, EvidenceBreakdown } from "../components/EvidencePlanner";
import EvidenceCoverage, { type EvidenceReuse } from "../components/EvidenceCoverage";
type Entry = { status: string; note: string; provenance?: string };
type ManualRequirement = { name: string; quote: string; kind: string };
const emptyManualRequirement: ManualRequirement = { name: "", quote: "", kind: "required" };
const provenanceLabels: Record<string, string> = { self_declared: "Self-declared", project_linked: "Project-linked", coursework_linked: "Coursework-linked" };
function Summary({ result }: { result: any }) {
  return (
    <>
      <div className="metrics three">
        <div className="metric">
          <span>Assessed-weight coverage</span>
          <strong>{format(result.coverage_pct, 1, "%")}</strong>
          <small>Unknowns excluded and reported</small>
        </div>
        <div className="metric">
          <span>Evidence alignment index</span>
          <strong>
            {result.alignment_pct == null
              ? "Suppressed"
              : format(result.alignment_pct, 1) + " / 100"}
          </strong>
          <small>Not a hiring prediction</small>
        </div>
        <div className="metric">
          <span>Unassessed requirement weight</span>
          <strong>
            {result.unassessed_weight} / {result.total_weight}
          </strong>
          <small>Required = 3 · preferred = 1</small>
        </div>
      </div>
      {result.alignment_pct == null && (
        <p className="notice">
          The index needs confirmed requirements and at least 80%
          assessed-weight coverage. Unknown is not failure.
        </p>
      )}
    </>
  );
}
export default function Readiness({
  bootstrap, incoming, onConsume,
}: {
  bootstrap: Bootstrap | null;
  incoming: DescriptionTransfer | null;
  onConsume: (id: string) => void;
}) {
  const [text, setText] = useState(incoming?.text || ""),
    [requirements, setRequirements] = useState<any[]>([]),
    [entries, setEntries] = useState<Record<string, Entry>>({}),
    [kinds, setKinds] = useState<Record<string, string>>({}),
    [result, setResult] = useState<any>(null),
    [scenario, setScenario] = useState<any>(null),
    [report, setReport] = useState<any>(null),
    [actionPlan, setActionPlan] = useState<ActionPlan | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [gap, setGap] = useState(""),
    [plan, setPlan] = useState(""),
    [conditions, setConditions] = useState<ListingCondition[]>([]),
    [conditionResponses, setConditionResponses] = useState<Record<string, string>>({}),
    [extracted, setExtracted] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [manualRequirements, setManualRequirements] = useState<ManualRequirement[]>([]);
  const [manualDraft, setManualDraft] = useState(emptyManualRequirement);
  const [coverageStarted, setCoverageStarted] = useState(false);
  const [reuse, setReuse] = useState<EvidenceReuse | null>(null);
  const whatIf = useRef<HTMLDetailsElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  const [reference, setReference] = useState<DescriptionSample | null>(incoming?.reference || null);
  const [referenceModified, setReferenceModified] = useState(incoming?.referenceModified || false);
  const [marketListing, setMarketListing] = useState(incoming?.marketListing);
  const [fromDiagnostic, setFromDiagnostic] = useState(Boolean(incoming && !incoming.marketListing));
  useEffect(() => { if (incoming) onConsume(incoming.id); }, [incoming, onConsume]);
  const invalidate = () => {
    setCoverageStarted(false);
    setReuse(null);
    setManualRequirements([]);
    setManualDraft(emptyManualRequirement);
    setRequirements([]);
    setConditions([]);
    setConditionResponses({});
    setExtracted(false);
    setEntries({});
    setKinds({});
    setResult(null);
    setReport(null);
    setActionPlan(null);
    setScenario(null);
    setGap("");
    setPlan("");
  };
  const clear = () => {
    request.current?.abort();
    setBusy(false);
    setError("");
    setText("");
    setFromDiagnostic(false);
    setMarketListing(undefined);
    setReference(null);
    setReferenceModified(false);
    invalidate();
  };
  async function send(mode: "extract" | "assess" | "scenario" | "add") {
    const manual = mode === "add"
      ? [...manualRequirements, { ...manualDraft, name: manualDraft.name.trim(), quote: manualDraft.quote.trim() }]
      : manualRequirements;
    request.current?.abort();
    const c = new AbortController();
    request.current = c;
    setBusy(true);
    setError("");
    try {
      const data = await api(
        "readiness",
        {
          text,
          manual_requirements: manual,
          ...(mode === "assess" || mode === "scenario"
            ? { evidence: entries, classifications: kinds }
            : {}),
          ...(mode === "scenario"
            ? { hypothetical: { requirement_id: gap, note: plan } }
            : {}),
        },
        c.signal,
      );
      if (mode === "extract") {
        setManualDraft(emptyManualRequirement);
        setRequirements(data.requirements);
        setConditions(data.listing_conditions || []);
        setConditionResponses({});
        setExtracted(true);
        setKinds({});
        setEntries({});
        setResult(null);
        setScenario(null);
        setReport(null);
        setActionPlan(null);
      } else if (mode === "add") {
        setRequirements(data.requirements);
        setManualRequirements(manual);
        setManualDraft(emptyManualRequirement);
        setResult(null);
        setScenario(null);
        setReport(null);
        setActionPlan(null);
      } else if (mode === "assess") {
        setResult(data.assessment);
        setReport({ ...data.report, input_journey: fromDiagnostic ? "JD Diagnostic → Readiness Studio" : null, description_source: descriptionProvenance(reference, referenceModified), evidence_provenance: Object.fromEntries(
          data.requirements.map((r: any) => [r.requirement_id, entries[r.requirement_id]?.provenance || "self_declared"])
        ), provenance_limitation: "Candidate-supplied categories only; no artefacts or credentials verified." });
        setActionPlan(data.action_plan);
        setScenario(null);
        setGap("");
        setPlan("");
      } else {
        setScenario(data.scenario);
      }
    } catch (e: any) {
      if (e.name !== "AbortError") setError(e.message);
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }
  const update = (id: string, key: keyof Entry, value: string) => {
    setEntries({
      ...entries,
      [id]: {
        ...(entries[id] || { status: "unknown", note: "" }),
        [key]: value,
      },
    });
    setResult(null);
    setScenario(null);
    setReport(null);
    setActionPlan(null);
  };
  const removeManualRequirement = (requirement: { requirement_id: string; skill_name: string }) => {
    const { requirement_id: id, skill_name: name } = requirement;
    setRequirements(current => current.filter(row => row.requirement_id !== id));
    setManualRequirements(current => current.filter(item => item.name !== name));
    setEntries(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));
    setKinds(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));
    setResult(null);
    setScenario(null);
    setReport(null);
    setActionPlan(null);
    setError("");
  };
  const reviewAction = (action: EvidenceAction) => {
    const row = result.rows.find((r: any) => action.requirement_ids.includes(r.requirement_id) && r.status === "unknown");
    const field = document.getElementById("evidence-status-" + (row?.requirement_id || action.requirement_ids[0]));
    const moreMentions = field?.closest("details");
    if (moreMentions) moreMentions.open = true;
    field?.focus();
  };
  const exploreAction = (action: EvidenceAction) => {
    const row = result.rows.find((r: any) => action.requirement_ids.includes(r.requirement_id) && r.status !== "supported");
    setGap(row?.requirement_id || "");
    setPlan(action.project_brief || "");
    setScenario(null);
    if (whatIf.current) whatIf.current.open = true;
    requestAnimationFrame(() => document.getElementById("planned-evidence")?.focus());
  };
  const skillSummary: Pick<EvidenceAction, "skill_name" | "requirement_ids" | "status" | "weight">[] = result?.skill_summary || [];
  const strongest = skillSummary.filter(skill => skill.status === "supported").sort((a, b) => b.weight - a.weight)[0];
  const strongestRow = strongest && result.rows.find((row: any) =>
    strongest.requirement_ids.includes(row.requirement_id) && row.evidence_note,
  );
  const strongestNote = strongestRow?.evidence_note;
  const priority = actionPlan?.actions[0];
  const priorityRow = result?.rows.find((row: any) => priority?.requirement_ids.includes(row.requirement_id));
  const evidenceTarget = strongestRow || priorityRow || result?.rows[0];
  const conditionToClarify = conditions.find(condition => conditionResponses[condition.category] === "clarify")
    || conditions.find(condition => (conditionResponses[condition.category] || "unknown") === "unknown");
  const preparation = [
    {
      label: "Draft one CV bullet",
      prompt: strongestRow
        ? `Use your ${strongestRow.skill_name} evidence to describe what you did and the result you can substantiate.`
        : evidenceTarget
          ? `Find an example from your work, projects, or coursework that demonstrates ${evidenceTarget.skill_name}. Use the facts you can substantiate to draft a bullet.`
          : "Find a requirement in the job description and an example from your own work that addresses it.",
      source: evidenceTarget?.source_text,
    },
    {
      label: "Prepare one interview example",
      prompt: strongestRow
        ? `For ${strongestRow.skill_name}, prepare a short account of the situation, your own actions, and the outcome you observed.`
        : evidenceTarget
          ? `Look for a real instance where you used ${evidenceTarget.skill_name}. Write down the situation, what you did, and what you can say about the outcome.`
          : "Pick a responsibility from the listing and find a real example you can explain in an interview.",
      source: evidenceTarget?.source_text,
    },
    {
      label: "Prepare one question to clarify",
      prompt: conditionToClarify
        ? "Ask the recruiter how they interpret the condition below and what evidence or alternatives they accept."
        : priorityRow
          ? `Ask what an example of ${priorityRow.skill_name} at the level expected for this role would look like.`
          : evidenceTarget
            ? `Ask how ${evidenceTarget.skill_name} is used in the role day to day.`
            : "Identify a point in the job description you would like the recruiter to clarify.",
      source: conditionToClarify?.source_text || priorityRow?.source_text || evidenceTarget?.source_text,
    },
  ];
  const gaps = (result?.rows || []).filter(
    (r: any) => r.weight && r.status !== "supported" &&
      result.skill_summary.some((s: any) => s.requirement_ids.includes(r.requirement_id)),
  );
  const renderRequirement = (r: any) => {
    const entry = entries[r.requirement_id];
    const kind = kinds[r.requirement_id] ?? r.requirement_type;
    const note = entry?.note.trim();
    const canReuse = note && (entry.status === "supported" || entry.status === "partial")
      && (kind === "required" || kind === "preferred");
    return (
      <div key={r.requirement_id} className="requirement-mention">
        <div className="requirement-head">
          <span className="badge">{r.classification_provenance === "user-added" ? "USER-ADDED" : kinds[r.requirement_id] == null ? "RULE-EXTRACTED" : "USER-CONFIRMED"}: {kinds[r.requirement_id] ?? r.requirement_type}</span>
        </div>
        <blockquote>{r.source_text}</blockquote>
        <p className="caption">Exact matched phrase: <q>{r.source_phrase}</q> · Unicode character span [{r.start}:{r.end}].
          {r.context_truncated && <> Context excerpt [{r.context_start}:{r.context_end}] is truncated; review the complete description above.</>}
        </p>
        {r.classification_provenance === "user-added" && (
          <button className="button-small" disabled={busy} onClick={() => removeManualRequirement(r)}>
            Remove {r.skill_name}
          </button>
        )}
        <div className="grid-two">
          <label className="field">
            Confirm classification for {r.skill_name}
            <select
              aria-label={"Confirm classification for " + r.skill_name}
              value={kinds[r.requirement_id] ?? r.requirement_type}
              disabled={busy}
              onChange={(e) => {
                setKinds({
                  ...kinds,
                  [r.requirement_id]: e.target.value,
                });
                setResult(null);
                setScenario(null);
                setReport(null);
                setActionPlan(null);
              }}
            >
              {["required", "preferred", "uncertain", "negated"].map(
                (k) => (
                  <option key={k}>{k}</option>
                ),
              )}
            </select>
          </label>
          <label className="field">
            Evidence status for {r.skill_name}
            <select
              id={"evidence-status-" + r.requirement_id}
              aria-label={"Evidence status for " + r.skill_name}
              value={entries[r.requirement_id]?.status || "unknown"}
              disabled={busy}
              onChange={(e) =>
                update(r.requirement_id, "status", e.target.value)
              }
            >
              {["unknown", "supported", "partial", "missing"].map(
                (k) => (
                  <option key={k}>{k}</option>
                ),
              )}
            </select>
          </label>
        </div>
        <label className="field">
          Evidence provenance for {r.skill_name}
          <select aria-label={"Evidence provenance for " + r.skill_name}
            value={entries[r.requirement_id]?.provenance || "self_declared"} disabled={busy}
            onChange={(e) => update(r.requirement_id, "provenance", e.target.value)}>
            {Object.entries(provenanceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <p className="caption">All provenance is self-reported. Project-linked or coursework-linked describes your note’s basis;
          it does not verify a link, completion, assessment or proficiency.</p>
        <label className="field">
          Evidence note for {r.skill_name}
          <input
            maxLength={500}
            value={entries[r.requirement_id]?.note || ""}
            disabled={busy}
            onChange={(e) =>
              update(r.requirement_id, "note", e.target.value)
            }
            placeholder="A specific project, assessed activity or experience — no personal identifiers."
          />
        </label>
        {canReuse && <button className="button-small" disabled={busy} onClick={() => {
          setCoverageStarted(true);
          setReuse({ requirementId: r.requirement_id, note });
        }}>Use this evidence in comparison</button>}
      </div>
    );
  };
  const requirementsBySkill = new Map<string, typeof requirements>();
  for (const requirement of requirements) {
    const group = requirementsBySkill.get(requirement.skill_id);
    if (group) group.push(requirement);
    else requirementsBySkill.set(requirement.skill_id, [requirement]);
  }
  return (
    <section className="tool-page">
      <div className="tool-header">
        <div>
          <p className="eyebrow">02 / SELF-REPORTED EVIDENCE</p>
          <h1>Opportunity Readiness Studio</h1>
          <p className="lede">
            Make your evidence visible. Keep the unknowns visible, too.
          </p>
        </div>
        <div className="tool-symbol">
          <Compass size={38} />
        </div>
      </div>
      <div className="notice">
        Evidence alignment is not a callback probability. Grades, degree,
        location and work eligibility are outside this skill index. Check
        explicit conditions in the original listing.
      </div>
      {fromDiagnostic && <div className="journey-received" role="note" aria-label="Description carried from Diagnostic"><div><strong>Continue your role assessment</strong><p>Started from JD Diagnostic. Review the current text, then extract its requirements. Your findings and candidate evidence have not been pre-filled.</p></div><button className="button-small" onClick={clear}>Discard carried description</button></div>}
      <ToolStatus busy={busy}>Checking requirements and your submitted evidence…</ToolStatus>
      {marketListing && <MarketListingSource listing={marketListing} />}
      <article className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">STEP 01</p>
            <h2>Understand the requirements.</h2>
          </div>
          <button className="button-small" onClick={clear}>
            <RotateCcw size={14} />
            Clear all
          </button>
        </div>
        <label className="field">
          Job description
          <textarea
            aria-label="Job description"
            rows={7}
            value={text}
            maxLength={30000}
            disabled={busy}
            onChange={(e) => {
              setText(e.target.value);
              if (reference) setReferenceModified(e.target.value !== reference.text);
              invalidate();
            }}
            placeholder="Paste the description you want to compare. Leave out names and contact details."
          />
        </label>
        <DescriptionLibrary samples={bootstrap?.description_samples || []} selected={reference}
          modified={referenceModified} disabled={busy} onSelect={(sample) => {
            setFromDiagnostic(false); setText(sample.text); setReference(sample); setReferenceModified(false);
            setMarketListing(undefined);
            setError(""); invalidate();
          }} />
        <div className="action-row">
          <button
            className="button"
            aria-busy={busy}
            disabled={busy || !text.trim()}
            onClick={() => send("extract")}
          >
            {busy ? "Working…" : "Extract requirements"}
            <ArrowRight size={16} />
          </button>
        </div>
      </article>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {extracted && <ListingConditions conditions={conditions} responses={conditionResponses}
        onChange={(category, value) => setConditionResponses({ ...conditionResponses, [category]: value })} />}
      {extracted && (
        <article className="panel">
          <p className="eyebrow">STEP 02</p>
          <h2>Review the requirement. Add your evidence.</h2>
          <p>
            Expand additional source mentions when the same skill needs different evidence.
            Correct the rule’s classification where necessary. Supported or
            partial claims need a concrete coursework, project or experience
            note. These are self-reported, not independently verified.
          </p>
          <div className="requirement-list">
            {[...requirementsBySkill.values()].map(group => {
              const primary = group.find(r => r.requirement_type === "required")
                || group.find(r => r.requirement_type === "preferred") || group[0];
              const otherMentions = group.filter(r => r.requirement_id !== primary.requirement_id);
              return <article className="requirement-card" key={primary.skill_id}>
                <h3>{primary.skill_name}</h3>
                {renderRequirement(primary)}
                {otherMentions.length > 0 && <details className="requirement-mentions">
                  <summary>View {otherMentions.length} more source {otherMentions.length === 1 ? "mention" : "mentions"} for {primary.skill_name}</summary>
                  {otherMentions.map(renderRequirement)}
                </details>}
              </article>;
            })}
          </div>
          <details>
            <summary>Add a missing requirement</summary>
            <div className="grid-two">
              <label className="field">Requirement name
                <input value={manualDraft.name} maxLength={100} disabled={busy}
                  onChange={event => setManualDraft({ ...manualDraft, name: event.target.value })} />
              </label>
              <label className="field">Requirement priority
                <select aria-label="Requirement priority" value={manualDraft.kind} disabled={busy}
                  onChange={event => setManualDraft({ ...manualDraft, kind: event.target.value })}>
                  <option value="required">Required</option>
                  <option value="preferred">Desirable</option>
                </select>
              </label>
            </div>
            <label className="field">Exact wording from the job description
              <textarea aria-label="Exact wording from the job description" rows={2} value={manualDraft.quote} maxLength={600} disabled={busy}
                onChange={event => setManualDraft({ ...manualDraft, quote: event.target.value })} />
            </label>
            <p className="caption">Use a short name without personal details. The name appears in the report. The quoted wording stays out of the download.</p>
            {manualDraft.quote.trim() && !text.includes(manualDraft.quote.trim()) && <p className="notice">Copy the wording exactly as it appears in the job description.</p>}
            <button className="button-secondary" disabled={busy || !manualDraft.name.trim() || !manualDraft.quote.trim() || !text.includes(manualDraft.quote.trim())} onClick={() => send("add")}>
              Add requirement
            </button>
          </details>
          <p className="caption">
            Uncertain and negated mentions are excluded. Repeated skills count
            once at the strongest requirement level. Untouched classifications retain
            their rule-extracted label. Changing a classification records your
            manual confirmation; submitting evidence alone does not confirm the rule’s interpretation.
          </p>
          <button
            className="button"
            disabled={busy || requirements.length === 0}
            onClick={() => send("assess")}
          >
            {busy ? "Assessing evidence…" : "Assess my evidence"} <ArrowRight size={16} />
          </button>
        </article>
      )}
      {!extracted && result === null && text && (
        <p className="caption">
          Extract requirements first. A description with no recognised skills
          cannot support an alignment index.
        </p>
      )}
      {result && (
          <section className="panel" aria-labelledby="application-brief">
            <h2 id="application-brief">Your application brief</h2>
            <dl className="definition-list application-brief">
              <div>
                <dt>Strongest evidence</dt>
                <dd>{strongest ? <><strong>{strongest.skill_name}</strong>{strongestNote && <> · {strongestNote}</>}</> : "No skill has fully supported evidence in this assessment yet."}</dd>
              </div>
              <div>
                <dt>Priority gap</dt>
                <dd>{priority ? <><strong>{priority.skill_name}</strong> · {priority.reason}</> : "No priority gap was identified in the assessed skill requirements."}</dd>
              </div>
              <div>
                <dt>Next action</dt>
                <dd>{priority?.status === "unknown"
                  ? priority.completion_checks[0]
                  : priority?.status === "partial"
                    ? `Start with your existing ${priority.skill_name} evidence. Add a concrete result or artefact that covers the missing part of the requirement.`
                    : priority?.project_brief || (strongest
                      ? `Prepare a short explanation of what you did and what changed for your ${strongest.skill_name} example.`
                      : "Check the original description and confirm the requirements before assessing your evidence.")}</dd>
              </div>
            </dl>
          </section>
      )}
      {extracted && <div hidden={!result && !coverageStarted}>
        <EvidenceCoverage requirements={requirements} classifications={kinds} reuse={reuse}
          onDismissReuse={() => setReuse(null)} />
      </div>}
      {result && (
        <>
          <details className="panel" aria-labelledby="prepare-application">
            <summary id="prepare-application">Prepare this application</summary>
            <div className="definition-list application-brief application-checklist">
              {preparation.map(({ label, prompt, source }) => (
                <div key={label}>
                  <label><input type="checkbox" /> {label}</label>
                  <div>
                    <p>{prompt}</p>
                    {source && <details>
                      <summary>View source wording</summary>
                      <blockquote>{source}</blockquote>
                    </details>}
                  </div>
                </div>
              ))}
            </div>
          </details>
          <details className="panel">
            <summary>View score and evidence breakdown</summary>
            <h2>Evidence you can explain.</h2>
            <Summary result={result} />
            <EvidenceBreakdown breakdown={result.evidence_breakdown} totalWeight={result.total_weight} />
            <p className="caption">{result.formula}</p>
            {result.rows
              .filter((r: any) => r.issue)
              .map((r: any) => (
                <p className="notice" key={r.requirement_id}>
                  {r.skill_name}: {r.issue}
                </p>
              ))}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Skill</th>
                    <th>Requirement / classification source</th>
                    <th>Status</th>
                    <th>Your evidence</th>
                    <th>Provenance · self-reported</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r: any) => (
                    <tr key={r.requirement_id}>
                      <td>{r.skill_name}</td>
                      <td>{r.requirement_type}<br /><small>{r.classification_provenance || "rule-extracted"}</small></td>
                      <td>{r.status}</td>
                      <td>{r.evidence_note || "Not supplied"}</td>
                      <td>{provenanceLabels[entries[r.requirement_id]?.provenance || "self_declared"]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="caption">
              {result.limitation} {result.eligibility_status}
            </p>
          </details>
          {actionPlan && <EvidencePlanner plan={actionPlan} rows={result.rows} busy={busy}
            onExplore={exploreAction} onReview={reviewAction} />}
          {gaps.length > 0 && (
            <details className="panel" ref={whatIf}>
              <summary>Explore a what-if scenario</summary>
              <p>
                Compare hypothetical completed evidence without changing your
                submitted baseline. This changes one source requirement only;
                repeated contexts may still limit the skill's assessed evidence.
              </p>
              <div className="grid-two">
                <label className="field">
                  Requirement to explore
                  <select
                    aria-label="Requirement to explore"
                    value={gap}
                    onChange={(e) => {
                      setGap(e.target.value);
                      setScenario(null);
                    }}
                  >
                    <option value="">Choose a gap</option>
                    {gaps.map((r: any) => (
                      <option value={r.requirement_id} key={r.requirement_id}>
                        {r.skill_name} · {r.requirement_type}
                        {(result.rows.filter((row: any) => row.skill_id === r.skill_id).length > 1)
                          ? ` · mention ${result.rows.filter((row: any) => row.skill_id === r.skill_id).findIndex((row: any) => row.requirement_id === r.requirement_id) + 1}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Planned evidence
                  <input
                    id="planned-evidence"
                    maxLength={500}
                    value={plan}
                    onChange={(e) => {
                      setPlan(e.target.value);
                      setScenario(null);
                    }}
                    placeholder="What would you build or demonstrate?"
                  />
                </label>
              </div>
              <button
                className="button-secondary"
                disabled={!gap || !plan.trim() || busy}
                onClick={() => send("scenario")}
              >
                Compare hypothetical evidence
              </button>
              {scenario && (
                <>
                  <h3>Hypothetical — not completed or verified</h3>
                  <div className="grid-two readiness-comparison">
                    <section aria-label="Submitted baseline comparison"><h3>Submitted baseline</h3><Summary result={result} /></section>
                    <section aria-label="Hypothetical comparison"><h3>Hypothetical evidence</h3><Summary result={scenario} /></section>
                  </div>
                  <p className="notice">Listing conditions and your private checklist remain separate and unchanged.
                    This scenario changes skill evidence only; it cannot establish qualifications or work eligibility.</p>
                  <p className="caption">
                    Baseline index: {format(result.alignment_pct, 1)}. Your
                    submitted evidence is unchanged. This does not establish a
                    hiring outcome.
                  </p>
                </>
              )}
            </details>
          )}
          <div className="export-panel">
            <div>
              <h3>A report without personal notes.</h3>
              <p>
                The download excludes your evidence notes and original job text.
                Clear all removes browser inputs and results.
              </p>
            </div>
            <button
              className="button-secondary"
              onClick={() =>
                downloadJSON("readiness-evidence-report.json", report)
              }
            >
              <Download size={16} />
              Download analysis
            </button>
          </div>
        </>
      )}
    </section>
  );
}
