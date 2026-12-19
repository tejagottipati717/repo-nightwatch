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

const input = `
Analyze this actual SonarQube Cloud report for project ${sonarResult.projectKey}.

Your tasks:
1. Summarize the actual number of issues.
2. Identify the highest-priority findings, if any.
3. Group findings by type and severity.
4. Recommend practical next actions.
5. If there are zero issues, clearly say so. Do not invent issues.

SonarQube report data:
${JSON.stringify(sonarResult, null, 2)}
`;

const output = await runtime.run(agent, {
  input,
  sessionId: "repo-nightwatch-session",
  userId: "local-user",
  workspaceId: "local-workspace"
});

const analysisText =
  typeof output.content === "string"
    ? output.content
    : JSON.stringify(output.content, null, 2);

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
  "## Analysis",
  "",
  analysisText,
  ""
].join("\n");

await writeFile(reportPath, report, "utf8");

console.log("\n===== REPO NIGHTWATCH MORNING REPORT =====\n");
console.log(analysisText);
console.log("\nReport saved to:", reportPath.pathname);
