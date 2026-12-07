import type { ActionPlan } from "../components/EvidencePlanner";
import { format } from "./api";

type AnalysisReport = {
  alignment_pct: number | null;
  coverage_pct: number | null;
  requirements: {
    skill_name: string;
    requirement_type: string;
    status: string;
    classification_provenance: string;
  }[];
  action_plan: ActionPlan;
  description_source?: { title: string; organisation: string; source_url: string } | null;
};

const statusLabels: Record<string, string> = {
  supported: "Supported",
  partial: "Partial evidence",
  missing: "Missing evidence",
  unknown: "Unassessed",
};

export function readinessActionText(plan: ActionPlan) {
  const lines = ["Readiness action plan", "", plan.label, ""];
  if (!plan.actions.length) lines.push("No new evidence action was suggested.");
  for (const action of plan.actions) {
    lines.push(`${action.rank}. ${action.title}`, action.reason);
    if (action.project_brief) lines.push(action.project_brief);
    if (action.deliverables.length) lines.push("Deliverables:", ...action.deliverables.map(item => "- " + item));
    if (action.completion_checks.length) lines.push("Checks:", ...action.completion_checks.map(item => "- " + item));
    lines.push("");
  }
  return [...lines, plan.limitation, ""].join("\n");
}

export function readinessAnalysisText(report: AnalysisReport) {
  const lines = [
    "Readiness evidence analysis", "",
    `Evidence alignment: ${format(report.alignment_pct, 1, " / 100")}`,
    `Assessed-weight coverage: ${format(report.coverage_pct, 1, "%")}`, "",
  ];
  if (report.description_source) {
    const { title, organisation, source_url } = report.description_source;
    lines.push(`Archived source: ${title} · ${organisation}`, source_url, "");
  }
  lines.push("Requirements");
  for (const row of report.requirements) {
    lines.push(
      `- ${row.skill_name} · ${row.requirement_type} · ${statusLabels[row.status] || row.status} · ${row.classification_provenance || "rule-extracted"}`,
    );
  }
  lines.push("", readinessActionText(report.action_plan));
  return lines.join("\n");
}

export function textDownloadUrl(content: string) {
  return `data:text/plain;charset=utf-8,${encodeURIComponent(content)}`;
}
