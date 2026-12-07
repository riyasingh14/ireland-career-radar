import { useState } from "react";
import { ArrowUpRight, Route } from "lucide-react";
import type { Bootstrap } from "../lib/api";
import type { DescriptionDestination, MarketListing } from "../lib/descriptionJourney";

type Posting = {
  canonical_url: string;
  title: string;
  employer_name: string;
  role_name: string;
  location_text?: string;
  description_text?: string;
};
type Evidence = { canonical_url: string; skill_id: string; skill_name: string; source_phrase: string };
type Skill = { name: string; sources: Map<string, Evidence & { posting: Posting }> };
type Role = { name: string; postings: Posting[]; employers: Set<string>; skills: Map<string, Skill> };
type UseDescription = (destination: DescriptionDestination, text: string, listing: MarketListing) => void;

const minimumPostings = 3;
const minimumEmployers = 2;

const employerKey = (name: string) => name.trim().toLowerCase();

function skillEmployers(skill: Skill) {
  const employers = new Map<string, { name: string; mentions: number }>();
  for (const { posting } of skill.sources.values()) {
    const key = employerKey(posting.employer_name);
    if (!key) continue;
    const employer = employers.get(key);
    if (employer) employer.mentions++;
    else employers.set(key, { name: posting.employer_name, mentions: 1 });
  }
  return employers;
}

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
    const employer = employerKey(posting.employer_name);
    if (employer) role.employers.add(employer);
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

function EmployerEvidence({ role, skill }: { role: Role; skill: Skill }) {
  const [excludeLeader, setExcludeLeader] = useState(false);
  const employers = skillEmployers(skill);
  const leader = [...employers].sort(([keyA, a], [keyB, b]) =>
    b.mentions - a.mentions || keyA.localeCompare(keyB),
  )[0];
  const excludedKey = excludeLeader ? leader?.[0] : undefined;
  const sources = [...skill.sources.values()].filter(({ posting }) => employerKey(posting.employer_name) !== excludedKey);
  const denominator = role.postings.filter(posting => employerKey(posting.employer_name) !== excludedKey).length;
  const employerCount = employers.size - Number(Boolean(excludedKey));
  const employerTotal = role.employers.size - Number(Boolean(excludedKey));

  return <section aria-label={`${skill.name} employer evidence for ${role.name}`}>
    <h4>{role.name} source postings</h4>
    <p className="caption" aria-live="polite">
      {denominator ? `${sources.length} of ${denominator} postings · ${employerCount} of ${employerTotal} named employers` : "No postings remain after exclusion."}
      {excludedKey && denominator > 0 && (denominator < minimumPostings || employerTotal < minimumEmployers) && " · Small remaining sample"}
    </p>
    {leader && <label className="field">
      <span><input className="mobility-employer-toggle" type="checkbox" checked={excludeLeader}
        onChange={event => setExcludeLeader(event.target.checked)} /> Exclude {leader[1].name} · {leader[1].mentions} {leader[1].mentions === 1 ? "mention" : "mentions"}</span>
    </label>}
    {sources.length > 0 ? <ul>{sources.map(({ posting, source_phrase }) => (
      <li key={posting.canonical_url}>
        <q>{source_phrase}</q>{" · "}
        <a className="text-link" href={posting.canonical_url} target="_blank" rel="noreferrer">
          {posting.title} · {posting.employer_name} <ArrowUpRight size={12} aria-hidden="true" />
        </a>
      </li>
    ))}</ul> : denominator > 0 && <p className="caption">No mentions in the remaining postings.</p>}
  </section>;
}

function SkillEvidence({ skill, target, fromSkill, current, otherTarget }: {
  skill: Skill; target: Role; fromSkill?: Skill; current: Role; otherTarget?: string;
}) {
  return <li>
    <details>
      <summary>{skill.name} · {skill.sources.size}/{target.postings.length} postings
        {" · "}{skillEmployers(skill).size}/{target.employers.size} employers in {target.name}
        {otherTarget && <> · Also seen in {otherTarget}</>}
      </summary>
      {(fromSkill ? [[target, skill], [current, fromSkill]] as const : [[target, skill]] as const).map(([role, roleSkill]) => (
        <EmployerEvidence key={role.name} role={role} skill={roleSkill} />
      ))}
    </details>
  </li>;
}

function NextPathAction({ target, skill, onUseDescription }: {
  target: Role; skill?: Skill; onUseDescription: UseDescription;
}) {
  const source = skill?.sources.values().next().value;
  const posting = source?.posting || target.postings[0];
  const description = posting.description_text?.trim() || "";
  const listing = {
    title: posting.title, employer: posting.employer_name, location: posting.location_text || "",
    role: target.name, url: posting.canonical_url,
  };
  return <section className="description-source" aria-label={`Next action for ${target.name}`}>
    <h4>Next action</h4>
    <p>{skill && source
      ? <>Check how you could demonstrate <strong>{skill.name}</strong>. This posting mentions <q>{source.source_phrase}</q>.</>
      : "Review this posting and pick one requirement you could demonstrate."}</p>
    <div className="action-row">
      <a className="text-link" href={listing.url} target="_blank" rel="noreferrer">
        {listing.title} · {listing.employer} <ArrowUpRight size={12} aria-hidden="true" />
      </a>
      {description && description.length <= 30000 && <button className="button-secondary"
        onClick={() => onUseDescription("readiness", description, listing)}>Open in Readiness Studio</button>}
    </div>
  </section>;
}

function MoveCard({ current, target, alternative, onUseDescription }: {
  current: Role; target: Role; alternative: Role; onUseDescription: UseDescription;
}) {
  if (!canCompare(current) || !canCompare(target)) {
    return <article className="panel" aria-label={`Move to ${target.name}`}>
      <h3>{target.name}</h3>
      <p className="caption">{postingCount(target)}</p>
      <p>Too little reviewed evidence to compare {current.name} and {target.name}.</p>
      <NextPathAction target={target} onUseDescription={onUseDescription} />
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
    <NextPathAction target={target} skill={(targetOnly[0] || shared[0])?.[1]} onUseDescription={onUseDescription} />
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

export default function Mobility({ bootstrap, onUseDescription }: {
  bootstrap: Bootstrap | null; onUseDescription: UseDescription;
}) {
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
            <p>Employer counts use named employers. Excluding the employer with the most mentions removes all its postings from that skill’s comparison. Ties are resolved alphabetically.</p>
          </details>
        </section>
        <div className="grid-two">
          <MoveCard current={current} target={first} alternative={second} onUseDescription={onUseDescription} />
          <MoveCard current={current} target={second} alternative={first} onUseDescription={onUseDescription} />
        </div>
      </>}
    </section>
  );
}
