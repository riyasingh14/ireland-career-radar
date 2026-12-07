import { useEffect, useRef, useState } from "react";

type Requirement = {
  requirement_id: string;
  skill_id: string;
  skill_name: string;
  requirement_type: string;
  source_text: string;
};
type Example = { id: number; name: string; selected: boolean; links: string[]; reusedNotes: Record<string, string> };
export type EvidenceReuse = { requirementId: string; note: string };

const exampleLimit = 3;

export default function EvidenceCoverage({ requirements, classifications, reuse, onDismissReuse }: {
  requirements: Requirement[];
  classifications: Record<string, string>;
  reuse: EvidenceReuse | null;
  onDismissReuse: () => void;
}) {
  const [examples, setExamples] = useState<Example[]>([]);
  const [nextId, setNextId] = useState(1);
  const [newName, setNewName] = useState("");
  const [linkedTo, setLinkedTo] = useState("");
  const reuseHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!reuse) return;
    setNewName("");
    setLinkedTo("");
    reuseHeading.current?.focus();
  }, [reuse]);
  const distinctContexts = new Map<string, Requirement & { kind: "required" | "preferred" }>();
  for (const requirement of requirements) {
    const kind = classifications[requirement.requirement_id] ?? requirement.requirement_type;
    if (kind !== "required" && kind !== "preferred") continue;
    const key = JSON.stringify([requirement.skill_id, requirement.source_text.trim()]);
    const previous = distinctContexts.get(key);
    if (!previous || (previous.kind === "preferred" && kind === "required")) {
      distinctContexts.set(key, { ...requirement, kind });
    }
  }
  const confirmed = [...distinctContexts.values()];
  const original = reuse && requirements.find(requirement => requirement.requirement_id === reuse.requirementId);
  const reuseTarget = original && distinctContexts.get(JSON.stringify([original.skill_id, original.source_text.trim()]));
  const groupedSkills = new Map<string, typeof confirmed>();
  for (const requirement of confirmed) {
    const group = groupedSkills.get(requirement.skill_id) || [];
    groupedSkills.set(requirement.skill_id, [...group, requirement]);
  }
  const enabled = examples.filter(example => example.selected && example.name.trim());
  const coverage = confirmed.map(requirement => ({
    ...requirement,
    examples: enabled.filter(example => example.links.includes(requirement.requirement_id)),
  }));
  const covered = coverage.filter(row => row.examples.length > 0);
  const overlap = covered.filter(row => row.examples.length > 1);
  const uncovered = coverage.filter(row => row.examples.length === 0);
  const candidates = examples.filter(example => example.name.trim()
    && confirmed.some(requirement => example.links.includes(requirement.requirement_id)));
  const pairs = candidates.flatMap((first, index) => candidates.slice(index + 1).map(second => {
    const pair = confirmed.filter(requirement =>
      first.links.includes(requirement.requirement_id) || second.links.includes(requirement.requirement_id));
    return {
      names: [first.name.trim(), second.name.trim()],
      required: pair.filter(requirement => requirement.kind === "required").length,
      total: pair.length,
    };
  })).sort((a, b) => b.required - a.required || b.total - a.total);
  const best = pairs[0];
  const leadingPairs = best ? pairs.filter(pair => pair.required === best.required && pair.total === best.total) : [];

  function updateExample(id: number, patch: Partial<Example>) {
    setExamples(current => current.map(example => example.id === id ? { ...example, ...patch } : example));
  }

  function addExample(name = "", links: string[] = [], reusedNotes: Record<string, string> = {}) {
    setExamples(current => [...current, { id: nextId, name, selected: true, links, reusedNotes }]);
    setNextId(nextId + 1);
  }

  function confirmReuse(example?: Example) {
    if (!reuse || !reuseTarget) return;
    const id = reuseTarget.requirement_id;
    const name = example?.name.trim() || newName.trim();
    if (!name || (!example && examples.length >= exampleLimit)) return;
    if (example) {
      updateExample(example.id, {
        links: [...new Set([...example.links, id])],
        reusedNotes: { ...example.reusedNotes, [id]: reuse.note },
      });
    } else {
      addExample(name, [id], { [id]: reuse.note });
    }
    onDismissReuse();
    setLinkedTo(name);
  }

  return <section className="panel evidence-coverage" aria-labelledby="evidence-coverage">
    <h2 id="evidence-coverage">Compare your work examples</h2>
    <p>Add up to three real projects or work examples. Mark the exact requirements each example can demonstrate, then include or exclude examples to compare their coverage.</p>
    {reuse && <div className="requirement-card">
      <h3 ref={reuseHeading} tabIndex={-1}>Reuse an evidence note</h3>
      {reuseTarget ? <>
        <p>Choose an example only if this note demonstrates the source requirement below.</p>
        <blockquote>{reuseTarget.source_text}</blockquote>
        <p className="reused-evidence-note"><strong>Your evidence note:</strong> {reuse.note}</p>
        <div className="action-row">
          {examples.filter(example => example.name.trim()).map(example =>
            <button key={example.id} className="button-small" onClick={() => confirmReuse(example)}>Link to {example.name.trim()}</button>,
          )}
        </div>
        {examples.length < exampleLimit && <>
          <label className="field">New work example name
            <input maxLength={100} value={newName} onChange={event => setNewName(event.target.value)} />
          </label>
          <button className="button-secondary" disabled={!newName.trim()} onClick={() => confirmReuse()}>Create and link example</button>
        </>}
        {examples.length >= exampleLimit && !examples.some(example => example.name.trim()) && <p>Name an existing example to link it.</p>}
      </> : <p>Confirm the source requirement before linking this note.</p>}
      <button className="button-small" onClick={onDismissReuse}>Cancel reuse</button>
    </div>}
    {linkedTo && !reuse && <p role="status">Evidence linked to {linkedTo}.</p>}
    {!confirmed.length && <p className="notice">Confirm a required or desirable skill before mapping examples.</p>}
    {examples.map(example => (
      <div className="requirement-card" key={example.id}>
        <h3>Example {example.id}</h3>
        <label className="field">Name for example {example.id}
          <input value={example.name} maxLength={100} onChange={event => updateExample(example.id, { name: event.target.value })} />
        </label>
        <div className="action-row">
          <label><input type="checkbox" checked={example.selected} onChange={event => updateExample(example.id, { selected: event.target.checked })} /> Include example {example.id} in comparison</label>
          <button className="button-small" onClick={() => setExamples(current => current.filter(item => item.id !== example.id))}>Remove example {example.id}</button>
        </div>
        {confirmed.length > 0 && <details>
          <summary>Map example {example.id} to requirements</summary>
          {[...groupedSkills.values()].map(group => (
            <fieldset key={group[0].skill_id}>
              <legend>{group[0].skill_name}</legend>
              {group.map(requirement => {
                const id = requirement.requirement_id;
                const linked = example.links.includes(id);
                return <label className="evidence-coverage-mapping" key={id}>
                  <input type="checkbox" checked={linked}
                    onChange={() => updateExample(example.id, {
                      links: linked ? example.links.filter(link => link !== id) : [...example.links, id],
                      reusedNotes: linked ? Object.fromEntries(Object.entries(example.reusedNotes).filter(([key]) => key !== id)) : example.reusedNotes,
                    })} />
                  <span><strong>{requirement.kind === "required" ? "Required" : "Desirable"}</strong> · <q>{requirement.source_text}</q>
                    {linked && example.reusedNotes[id] && <small className="reused-evidence-note"><strong>Your evidence note:</strong> {example.reusedNotes[id]}</small>}
                  </span>
                </label>;
              })}
            </fieldset>
          ))}
        </details>}
      </div>
    ))}
    {examples.length < exampleLimit && <button className="button-secondary" disabled={!confirmed.length} onClick={() => addExample()}>Add a work example</button>}
    {examples.length > 0 && confirmed.length > 0 && <>
      <p className="notice" role="status">{covered.length} of {confirmed.length} requirements covered · {overlap.length} covered by more than one example · {uncovered.length} still need evidence</p>
      {enabled.length > 0 && <ul>
        {enabled.map(example => {
          const linked = covered.filter(row => row.examples.some(item => item.id === example.id));
          const unique = linked.filter(row => row.examples.length === 1).length;
          return <li key={example.id}><strong>{example.name.trim()}</strong> · {unique} unique, {linked.length - unique} shared</li>;
        })}
      </ul>}
      {best && <p><strong>{leadingPairs.length > 1 ? "Joint-best pairs" : "Best pair by coverage"}</strong>{" · "}
        {leadingPairs.map(pair => pair.names.join(" + ")).join(" / ")} · {best.required} required and {best.total - best.required} desirable requirements. Required coverage takes priority.</p>}
      <details>
        <summary>View coverage by requirement</summary>
        <div className="table-wrap">
          <table>
            <thead><tr><th scope="col">Requirement and source wording</th><th scope="col">Included examples</th></tr></thead>
            <tbody>{coverage.map(row => <tr key={row.requirement_id}>
              <th scope="row"><strong>{row.skill_name}</strong> · {row.kind === "preferred" ? "desirable" : "required"}<br /><q>{row.source_text}</q></th>
              <td>{row.examples.map(example => example.name.trim()).join(", ") || "Still needs evidence"}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </details>
      <p className="caption">Coverage reflects the links you mark. Examples and links stay in this page and do not change your readiness assessment.</p>
    </>}
  </section>;
}
