import { jsonObjectSchema, tool } from "@future-agi/omega-core";
import { fetchSonarQubeIssues } from "./sonarqube-client.js";

export const scaffoldTools = [
  tool({
    name: "sonarqube_get_issues",
    description:
      "Fetch and prioritize real SonarQube Cloud issues for the configured project.",
    inputSchema: jsonObjectSchema({
      maxIssues: "number"
    }),
    annotations: {
      title: "Fetch SonarQube Issues",
      readOnly: true,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: {
        mode: "never",
        reason: "Read-only SonarQube issue retrieval."
      },
      evidence: {
        required: true,
        kinds: ["content_preview"],
        maxPreviewChars: 1200
      },
      provenance: {
        kind: "local",
        source: "RepoNightWatch SonarQube connector"
      }
    },
    async execute(input) {
      return fetchSonarQubeIssues(input.maxIssues);
    }
  })
];
