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
import { scaffoldSkills } from "./skills.js";

const agent = agentJson as AgentSpec;

const baseUrl = process.env.OMEGA_MODEL_BASE_URL;
const modelName = process.env.OMEGA_MODEL;
const apiKey = process.env.OMEGA_MODEL_API_KEY;

if (!baseUrl || !modelName || !apiKey) {
  throw new Error(
    "LM Studio configuration missing. Set OMEGA_MODEL_BASE_URL, OMEGA_MODEL and OMEGA_MODEL_API_KEY."
  );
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
for (const tool of scaffoldTools) {
  tools.register(tool);
}

const skills = new SkillRegistry();
for (const skill of scaffoldSkills) {
  skills.register(skill);
}

const runtime = new OmegaRuntime({ providers, tools, skills });

const output = await runtime.run(agent, {
  input: "Hello RepoNightWatch. Briefly explain your purpose.",
  sessionId: "repo-nightwatch-session",
  userId: "local-user",
  workspaceId: "local-workspace"
});

console.log("\nRepoNightWatch response:");
console.log(output.content);
