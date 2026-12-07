export type ListingCondition = {
  condition_id: string;
  category: string;
  source_text: string;
  start: number;
  end: number;
};
const labels: Record<string, string> = {
  degree: "Qualification or grade", experience: "Experience duration",
  location: "Location or attendance", work_eligibility: "Work eligibility or sponsorship",
};
export default function ListingConditions({ conditions, responses, onChange }: {
  conditions: ListingCondition[];
  responses: Record<string, string>;
  onChange: (category: string, value: string) => void;
}) {
  const groups = new Map<string, Map<string, ListingCondition>>();
  for (const condition of conditions) {
    const sources = groups.get(condition.category) || new Map<string, ListingCondition>();
    const wording = condition.source_text.replace(/\s+/g, " ").trim();
    if (!sources.has(wording)) sources.set(wording, condition);
    groups.set(condition.category, sources);
  }
  const quote = (condition: ListingCondition) => (
    <blockquote key={condition.condition_id}>{condition.source_text}</blockquote>
  );
  return <article className="panel listing-conditions">
    <h2>Check listing conditions</h2>
    {conditions.length === 0 ? <p className="notice">No conditions found. Check the original listing.</p>
      : [...groups].map(([category, sources]) => {
        const [first, ...more] = sources.values();
        const label = labels[category] || category;
        return <section className="requirement-card" key={category}>
          <h3>{label}</h3>
          {quote(first)}
          {more.length > 0 && <details>
            <summary>View {more.length} more source {more.length === 1 ? "passage" : "passages"}</summary>
            {more.map(quote)}
          </details>}
          <label className="field">Your private checklist
            <select aria-label={"Your private checklist: " + label} value={responses[category] || "unknown"}
              onChange={(e) => onChange(category, e.target.value)}>
              <option value="unknown">Unknown / needs review</option>
              <option value="appears_met">Appears met — self-checked</option>
              <option value="clarify">Clarify with the employer</option>
              <option value="not_applicable">Not applicable after reviewing the wording</option>
            </select>
          </label>
        </section>;
      })}
  </article>;
}
