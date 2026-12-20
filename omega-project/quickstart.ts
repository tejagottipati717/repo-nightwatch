import { mkdir, writeFile } from "node:fs/promises";
import {
  chatCompletionsModel,
  OmegaRuntime,
  ProviderRegistry,
  SkillRegistry,
  ToolRegistry,
  type AgentSpec
} from "@future-agi/omega-core";

import agentJson from "./omega.agent.json" with { type: "json" };
import { scaffoldTools } from "./tools.js";
import { fetchSonarQubeIssues } from "./sonarqube-client.js";
import { scaffoldSkills } from "./skills.js";

const configuredAgent = agentJson as AgentSpec;

// The SonarQube API call is performed deterministically by the application.
// Qwen receives the fetched data for analysis; it is not asked to call tools.
const agent: AgentSpec = {
  ...configuredAgent,
  tools: [],
  instructions:
    configuredAgent.instructions +
    "\nAnalyze only the SonarQube data supplied in the input. " +
    "Never pretend to call APIs or invent findings. " +
    "Clearly distinguish actual findings from recommendations."
};

const baseUrl = process.env.OMEGA_MODEL_BASE_URL;
const modelName = process.env.OMEGA_MODEL;
const apiKey = process.env.OMEGA_MODEL_API_KEY;

if (!baseUrl || !modelName || !apiKey) {
  throw new Error("LM Studio configuration is missing.");
}

const localModel = chatCompletionsModel({
  id: "lmstudio-local",
  baseUrl,
  model: modelName,
  apiKey,
  timeoutMs: 600000
});

const providers = new ProviderRegistry().register(localModel);

const tools = new ToolRegistry();
for (const item of scaffoldTools) {
  tools.register(item);
}

const skills = new SkillRegistry();
for (const skill of scaffoldSkills) {
  skills.register(skill);
}

console.log("Fetching SonarQube issues...");

const sonarResult = await fetchSonarQubeIssues(100);

console.log(
  `Fetched ${sonarResult.returnedIssues} of ${sonarResult.totalIssues} issues.`
);

const runtime = new OmegaRuntime({ providers, tools, skills });


const unreviewedIssues = sonarResult.issues.filter(
  (issue) => issue.rule !== "typescript:S905"
);
const analysisText =
  unreviewedIssues.length === 0
    ? "All retrieved issues have reviewed rule-specific explanations. No unreviewed rules were sent to the AI model."
    : await (async () => {
        const input = `
Analyze these actual, unreviewed SonarQube Cloud issues for project ${sonarResult.projectKey}.

Summarize the findings, explain their likely impact, and recommend practical next actions.
Do not invent findings. Human review is required before changing source code.

Unreviewed SonarQube issues:
${JSON.stringify(unreviewedIssues, null, 2)}
`;

        const output = await runtime.run(agent, {
          input,
          sessionId: "repo-nightwatch-session",
          userId: "local-user",
          workspaceId: "local-workspace"
        });

        return typeof output.content === "string"
          ? output.content
          : JSON.stringify(output.content, null, 2);
      })();

const markdownCell = (value: unknown): string =>
  String(value ?? "—")
    .replace(/\|/g, "\\|")
    .replace(/[\r\n]+/g, " ")
    .trim();

const issueTable =
  sonarResult.issues.length === 0
    ? "No open issues were returned by SonarQube."
    : [
        "| Rule | Quality | Impact | Priority | Legacy type/severity | Location | Effort | Message |",
        "|---|---|---|---:|---|---|---|---|",
        ...sonarResult.issues.map((issue) => {
          const location =
            `${issue.file ?? "Unknown"}${issue.line != null ? `:${issue.line}` : ""}`;

          return `| ${markdownCell(issue.rule)} | ${markdownCell(issue.softwareQuality)} | ${markdownCell(issue.impactSeverity)} | ${issue.priorityScore}/5 (${markdownCell(issue.priorityLabel)}) | ${markdownCell(issue.type)} / ${markdownCell(issue.legacySeverity)} | ${markdownCell(location)} | ${markdownCell(issue.effort)} | ${markdownCell(issue.message)} |`;
        })
      ].join("\n");

const remediationGuidance =
  sonarResult.issues.length === 0
    ? "No remediation guidance is required because SonarQube returned no open issues."
    : sonarResult.issues.map((issue) => {
        if (issue.rule === "typescript:S905") {
          return [
            `### ${issue.rule} — Unused expression`,
            "",
            `**Observed:** ${issue.message}`,
            "",
            "**Recommended review:** Determine what the equality expression is intended to accomplish. Its current result is discarded.",
            "",
            "**Possible correction if the function should return the comparison result:**",
            "",
            "```typescript",
            "export function demonstrateS905(cool: string): boolean {",
            '  return cool === "TypeScript";',
            "}",
            "```",
            "",
            "**Alternative:** If the comparison should control program behavior, use it in an appropriate conditional statement. If it serves no purpose, remove it.",
            "",
            "**Important:** Do not blindly replace `==` with `=`. Equality comparison and assignment have different meanings.",
            "",
            "**Verification:** Review the intended behavior, add or update a relevant test, and rerun SonarQube analysis.",
            "",
            "**Approval:** Human review is required before changing source code."
          ].join("\n");
        }

        return [
          `### ${issue.rule ?? "Unknown rule"}`,
          "",
          `**Observed:** ${issue.message}`,
          "",
          "No reviewed rule-specific fix is configured yet. Consult the SonarQube rule description and inspect the affected code before making changes.",
          "",
          "**Approval:** Human review is required."
        ].join("\n");
      }).join("\n\n");
const generatedAt = new Date();
const timestamp = generatedAt.toISOString().replace(/[:.]/g, "-");

const reportDirectory = new URL("./.omega/reports/", import.meta.url);
await mkdir(reportDirectory, { recursive: true });

const reportPath = new URL(
  `./.omega/reports/morning-report-${timestamp}.md`,
  import.meta.url
);

const report = [
  "# RepoNightWatch Morning Report",
  "",
  `- Generated: ${generatedAt.toISOString()}`,
  `- Source: SonarQube Cloud`,
  `- Project: ${sonarResult.projectKey}`,
  `- Total issues: ${sonarResult.totalIssues}`,
  `- Issues retrieved: ${sonarResult.returnedIssues}`,
  "",
  "## Authoritative SonarQube Findings",
  "",
  "The following issue details are taken directly from the SonarQube API.",
  "",
  issueTable,
  "",
  "## Rule-Specific Remediation Guidance",
  "",
  remediationGuidance,
  "",
  "## AI-Generated Explanation for Unreviewed Rules",
  "",
  "AI explanations are advisory and apply only to rules without reviewed guidance.",
  "",
  analysisText,
  "",
  "## Priority Methodology",
  "",
  "- Priority uses SonarQube software-quality impact severity when available.",
  "- Legacy issue type and severity are displayed separately for reference.",
  "- Priority scores are RepoNightWatch heuristics, not official SonarQube ratings.",
  "- Remediation effort is reported from SonarQube.",
  ""
].join("\n");

await writeFile(reportPath, report, "utf8");

console.log("\n===== REPO NIGHTWATCH MORNING REPORT =====\n");
console.log(analysisText);
console.log("\nReport saved to:", reportPath.pathname);
