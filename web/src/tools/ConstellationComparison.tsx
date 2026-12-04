import { useState } from "react";
import { Download } from "lucide-react";
import { downloadJSON, format } from "../lib/api";
import { categoryColour } from "./constellationModel";

const topicRoles = {
  "Data & Analytics": ["Data Analyst", "BI Analyst", "Product Analyst", "Business Analyst", "Data Engineer", "Data Scientist"],
  Engineering: ["Software Engineer", "Backend Developer", "Frontend Developer", "Full Stack Developer", "Mobile Developer", "Embedded Engineer", "QA Engineer", "DevOps / SRE", "Cloud Engineer", "Security Engineer", "Network Engineer", "Solutions Architect", "Machine Learning Engineer", "Data Engineer", "IT Support"],
  Product: ["Product Manager", "Product Analyst"],
} as const;

type Topic = "" | keyof typeof topicRoles;

const topicCategories: Record<Exclude<Topic, "">, readonly string[]> = {
  "Data & Analytics": ["Data", "BI", "Analytics", "Data Engineering", "AI", "Governance", "Business Analysis", "Domain"],
  Engineering: ["Software", "Frontend", "Backend", "Engineering Practice", "Cloud", "Infrastructure", "Security", "Quality", "IT Support", "Data Engineering", "Data", "AI"],
  Product: ["Product", "Business Analysis", "Delivery", "Analytics", "Data", "BI", "Domain"],
};

const rowLimit = 8;

export default function ConstellationComparison({ comparison, reviewed = false }: { comparison: any; reviewed?: boolean }) {
  const [topic, setTopic] = useState<Topic>("");
  const [leftChoice, setLeft] = useState("Data Analyst");
  const [rightChoice, setRight] = useState("BI Analyst");
  const [query, setQuery] = useState("");
  if (!comparison) return <article className="panel"><h2>Role comparison unavailable</h2><p>The comparison sample has not loaded. The network above remains a separate sample.</p></article>;
  const topicRoleNames: readonly string[] | null = topic ? topicRoles[topic] : null;
  const roles: any[] = (comparison.roles || []).filter((role: any) => !topicRoleNames || topicRoleNames.includes(role.role));
  const roleNames: string[] = roles.map(role => role.role);
  const left = roleNames.includes(leftChoice) ? leftChoice : roleNames[0];
  const right = roleNames.includes(rightChoice) ? rightChoice : roleNames.find(role => role !== left) || left;
  const selected = [...new Set([left, right].filter(Boolean))];
  const search = query.trim().toLowerCase();
  const topics = Object.keys(topicRoles) as Exclude<Topic, "">[];
  const selectedTopics = selected.map(role =>
    topic || topics.find(name => (topicRoles[name] as readonly string[]).includes(role)),
  );
  const matchingSkills = (comparison.skills || []).flatMap((skill: any) => {
    if (!`${skill.skill_name} ${skill.category}`.toLowerCase().includes(search)) return [];
    const shares = selected.flatMap((role, index) => {
      const roleTopic = selectedTopics[index];
      if (roleTopic && !topicCategories[roleTopic].includes(skill.category)) return [];
      const value = skill.values.find((entry: any) => entry.role === role);
      return value?.job_count > 0 ? [value.share ?? 0] : [];
    });
    return shares.length ? [{skill, share: Math.max(...shares)}] : [];
  });
  matchingSkills.sort((a: any, b: any) => b.share - a.share || a.skill.skill_name.localeCompare(b.skill.skill_name));
  const rows: any[] = matchingSkills.slice(0, rowLimit).map(({skill}: any) => skill);
  return <article className="panel constellation-comparison">
    <p className="eyebrow">COMPARE LIKE WITH LIKE</p><h2>One skill axis. Separate role samples.</h2>
    <p>{reviewed ? `Role comparison uses the same reviewed release as the network. Geography is shared; the role selectors below define the comparison independently of the network role filter. ${comparison.data_label}.` : "Separate fictional comparison sample: 90 examples across three roles before geography filters. These generated differences demonstrate analysis; they are not measured Irish demand. The 30-posting network above is unchanged."}</p>
    <div className="filter-bar">
      <label className="field">Skill topic
        <select aria-label="Skill topic" value={topic} onChange={(event) => {
          setTopic(event.target.value as Topic);
          setQuery("");
        }}>
          <option value="">Based on selected roles</option>
          {Object.keys(topicRoles).map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      {[{ label: "First comparison role", value: left, change: setLeft }, { label: "Second comparison role", value: right, change: setRight }].map(({label, value, change}) => <label className="field" key={label}>{label}<select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>{roles.map((role) => <option key={role.role}>{role.role}</option>)}</select></label>)}
      <label className="field">Search comparison skills<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Skill or taxonomy category" /></label>
    </div>
    <p className="caption">Geography: {comparison.geography}. Skills are ranked by their highest share in either selected role, within the relevant skill categories. Each cell gives unique postings mentioning the skill / all unique postings in that role sample.</p>
    {matchingSkills.length > rowLimit && <p className="caption">Showing {rowLimit} of {matchingSkills.length} matching skills. Search to narrow the list.</p>}
    {roles.length === 1 ? <p role="status">Only one role is present for this selection. Comparing role shares needs at least two roles.</p> : roles.length > 1 && left === right && <p role="status">Choose two different roles to compare their shares.</p>}
    {selected.length > 0 && <div className="table-wrap"><table className="skill-heatmap"><caption>Accessible role skill heatmap and exact comparison table</caption><thead><tr><th scope="col">Skill / category</th>{selected.map((role) => <th scope="col" key={role}>{role}<br /><small>N = {roles.find((r) => r.role === role)?.sample_size}; with skill evidence = {roles.find((r) => r.role === role)?.jobs_with_skills}</small></th>)}{selected.length === 2 && <th scope="col">Share difference<br /><small>First − second, percentage points</small></th>}</tr></thead>
      <tbody>{rows.map((skill) => { const values = selected.map((role) => skill.values.find((value: any) => value.role === role)); return <tr key={skill.skill_id}><th scope="row">{skill.skill_name}<small className="skill-category" style={{color: categoryColour(skill.category)}}>{skill.category}</small></th>{values.map((value: any) => <td key={value.role} style={{backgroundColor: `rgba(36, 107, 89, ${value.share == null ? 0 : .06 + value.share * .25})`}}>{value.sample_size ? `${value.job_count} / ${value.sample_size} · ${format(value.share * 100, 1, "%")}` : "Unavailable · N = 0"}</td>)}{selected.length === 2 && <td>{values.every((value: any) => value.share != null) ? `${format((values[0].share - values[1].share) * 100, 1)} pp` : "Unavailable"}</td>}</tr>; })}</tbody></table></div>}
    {!rows.length && <p role="status">{!roles.length && topic ? `No ${topic} roles are available in this comparison sample.` : search ? "No comparison skills match your search." : "No skills were found in the selected role samples."}</p>}
    <p className="caption">A zero extraction count does not establish that a skill is unnecessary. The taxonomy and rule coverage limit what can be counted. These are descriptive sample shares without significance or generalisation claims.</p>
    <button className="button-secondary" onClick={() => downloadJSON(reviewed ? "reviewed-role-skill-comparison.json" : "fictional-role-skill-comparison.json", { ...comparison, selected_roles: selected, interpretation: reviewed ? "Reviewed sample comparison, not complete market coverage; shares use all unique postings in each selected role." : "Fictional descriptive comparison, not market evidence; shares use all unique postings in each selected role." })}><Download size={16} />Download role comparison</button>
  </article>;
}
