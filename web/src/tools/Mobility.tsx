import { useState } from "react";
import { ArrowUpRight, Route } from "lucide-react";
import type { Bootstrap } from "../lib/api";

type Posting = { canonical_url: string; title: string; employer_name: string; role_name: string };
type Evidence = { canonical_url: string; skill_id: string; skill_name: string; source_phrase: string };
type Skill = { name: string; sources: Map<string, Evidence & { posting: Posting }> };
type Role = { name: string; postings: Posting[]; employers: Set<string>; skills: Map<string, Skill> };

const minimumPostings = 3;
const minimumEmployers = 2;

function canCompare(role: Role) {
  return role.postings.length >= minimumPostings && role.employers.size >= minimumEmployers && role.skills.size > 0;
}

function postingCount(role: Role) {
  return `${role.postings.length} reviewed ${role.postings.length === 1 ? "posting" : "postings"}`;
}

function RoleSources({ role }: { role: Role }) {
  return <details>
    <summary>View {role.name} source {role.postings.length === 1 ? "posting" : "postings"}</summary>
    <ul>{role.postings.map(posting => <li key={posting.canonical_url}>
      <a className="text-link" href={posting.canonical_url} target="_blank" rel="noreferrer">
        {posting.title} · {posting.employer_name} <ArrowUpRight size={12} aria-hidden="true" />
      </a>
    </li>)}</ul>
  </details>;
}

function reviewedRoles(postings: Posting[], evidence: Evidence[]) {
  const roles = new Map<string, Role>();
  const byUrl = new Map<string, Posting>();
  for (const posting of postings) {
    if (!posting.role_name || posting.role_name === "Unclassified" || byUrl.has(posting.canonical_url)) continue;
    byUrl.set(posting.canonical_url, posting);
    let role = roles.get(posting.role_name);
    if (!role) {
      role = { name: posting.role_name, postings: [], employers: new Set(), skills: new Map() };
      roles.set(posting.role_name, role);
    }
    role.postings.push(posting);
    if (posting.employer_name) role.employers.add(posting.employer_name);
  }
  for (const row of evidence) {
    const posting = byUrl.get(row.canonical_url);
    const role = posting && roles.get(posting.role_name);
    if (!posting || !role) continue;
    let skill = role.skills.get(row.skill_id);
    if (!skill) {
      skill = { name: row.skill_name, sources: new Map() };
      role.skills.set(row.skill_id, skill);
    }
    if (!skill.sources.has(row.canonical_url)) skill.sources.set(row.canonical_url, { ...row, posting });
  }
  return [...roles.values()].sort((a, b) =>
    Number(canCompare(b)) - Number(canCompare(a)) || b.postings.length - a.postings.length || a.name.localeCompare(b.name),
  );
}

function SkillEvidence({ skill, target, fromSkill, current, otherTarget }: {
  skill: Skill; target: Role; fromSkill?: Skill; current: Role; otherTarget?: string;
}) {
  return <li>
    <details>
      <summary>{skill.name} · {skill.sources.size}/{target.postings.length} in {target.name}
        {fromSkill && <> · {fromSkill.sources.size}/{current.postings.length} in {current.name}</>}
        {otherTarget && <> · Also seen in {otherTarget}</>}
      </summary>
      {(fromSkill ? [[target, skill], [current, fromSkill]] as const : [[target, skill]] as const).map(([role, roleSkill]) => (
        <div key={role.name}>
          <h4>{role.name} source postings</h4>
          <ul>{[...roleSkill.sources.values()].map(({ posting, source_phrase }) => (
            <li key={posting.canonical_url}>
              <q>{source_phrase}</q>{" · "}
              <a className="text-link" href={posting.canonical_url} target="_blank" rel="noreferrer">
                {posting.title} · {posting.employer_name} <ArrowUpRight size={12} aria-hidden="true" />
              </a>
            </li>
          ))}</ul>
        </div>
      ))}
    </details>
  </li>;
}

function MoveCard({ current, target, alternative }: { current: Role; target: Role; alternative: Role }) {
  if (!canCompare(current) || !canCompare(target)) {
    return <article className="panel" aria-label={`Move to ${target.name}`}>
      <h3>{target.name}</h3>
      <p className="caption">{postingCount(target)}</p>
      <p>Too little reviewed evidence to compare {current.name} and {target.name}.</p>
      <RoleSources role={target} />
    </article>;
  }
  const rankedSkills = [...target.skills].sort(([, a], [, b]) =>
    b.sources.size - a.sources.size || a.name.localeCompare(b.name),
  );
  const shared = rankedSkills.filter(([id]) => current.skills.has(id));
  const targetOnly = rankedSkills.filter(([id]) => !current.skills.has(id));
  const groups = [
    { label: "Skills seen in both roles", skills: shared, empty: "No shared skills were detected in these postings." },
    { label: "Skills to investigate", skills: targetOnly, empty: "Every detected target skill also appeared in the current-role sample." },
  ];
  const skillEvidence = ([id, skill]: [string, Skill]) => (
    <SkillEvidence key={id} skill={skill} target={target} current={current} fromSkill={current.skills.get(id)}
      otherTarget={canCompare(alternative) && !current.skills.has(id) && alternative.skills.has(id) ? alternative.name : undefined} />
  );
  return <article className="panel" aria-label={`Move to ${target.name}`}>
    <h3>{target.name}</h3>
    <p className="caption">{postingCount(target)}</p>
    {groups.map(group => <section key={group.label}>
      <h4>{group.label}</h4>
      {group.skills.length ? <>
        <ul>{group.skills.slice(0, 3).map(skillEvidence)}</ul>
        {group.skills.length > 3 && <details>
          <summary>Show {group.skills.length - 3} more skills</summary>
          <ul>{group.skills.slice(3).map(skillEvidence)}</ul>
        </details>}
      </> : <p className="caption">{group.empty}</p>}
    </section>)}
  </article>;
}

export default function Mobility({ bootstrap }: { bootstrap: Bootstrap | null }) {
  const [choices, setChoices] = useState(["", "", ""]);
  const reviewed = bootstrap?.data_mode === "reviewed-sample" && bootstrap.release;
  const roles = reviewed ? reviewedRoles(bootstrap.snapshot.postings, bootstrap.snapshot.evidence) : [];
  const selected: Role[] = [];
  if (roles.length >= 3) {
    for (const choice of choices) {
      const remaining = roles.filter(role => !selected.includes(role));
      selected.push(remaining.find(role => role.name === choice) || remaining[0]);
    }
  }
  const [current, first, second] = selected;
  const allThree = current && selected.every(canCompare)
    ? [...current.skills].filter(([id]) => first.skills.has(id) && second.skills.has(id))
      .map(([, skill]) => skill.name).sort()
    : [];
  return (
    <section className="tool-page">
      <div className="tool-header">
        <h1>Career Mobility Lab</h1>
        <div className="tool-symbol"><Route size={38} aria-hidden="true" /></div>
      </div>
      {!bootstrap ? <p role="status">Waiting for reviewed posting data.</p> : !reviewed ? (
        <p className="notice">Career comparisons need a reviewed job-posting sample. No reviewed sample is available.</p>
      ) : !current ? (
        <section className="panel">
          <p>Comparing two moves needs at least three roles in the reviewed sample.</p>
          {roles.map(role => <RoleSources key={role.name} role={role} />)}
        </section>
      ) : <>
        <section className="panel">
          <h2>Compare two possible moves</h2>
          <div className="filter-bar">
            {["Current role", "First target role", "Second target role"].map((label, index) => (
              <label className="field" key={label}>{label}
                <select aria-label={label} value={selected[index].name} onChange={event => {
                  const next = selected.map(role => role.name);
                  const previousPosition = next.indexOf(event.target.value);
                  if (previousPosition !== -1) next[previousPosition] = next[index];
                  next[index] = event.target.value;
                  setChoices(next);
                }}>
                  {roles.map(role => <option key={role.name} value={role.name}>
                    {role.name}{!canCompare(role) ? " · limited evidence" : ""}
                  </option>)}
                </select>
              </label>
            ))}
          </div>
          <p className="caption">{current.name}: {postingCount(current)}. Counts show skill mentions in this sample. Actual career moves and pay are outside its scope.</p>
          {!canCompare(current) && <RoleSources role={current} />}
          {allThree.length > 0 && <p><strong>Seen in all three roles:</strong> {allThree.slice(0, 3).join(", ")}{allThree.length > 3 && ` · ${allThree.length - 3} more in the cards below`}</p>}
          <details>
            <summary>Sample and method</summary>
            <p>{reviewed.dataset_label}. Collection window: {reviewed.collected_from.slice(0, 10)} to {reviewed.collected_through.slice(0, 10)}.</p>
            <p>A skill comparison needs at least {minimumPostings} reviewed postings from {minimumEmployers} employers and an extracted skill for each role. A skill counts once per posting. Missing mentions may reflect sample size or extraction coverage.</p>
          </details>
        </section>
        <div className="grid-two">
          <MoveCard current={current} target={first} alternative={second} />
          <MoveCard current={current} target={second} alternative={first} />
        </div>
      </>}
    </section>
  );
}
