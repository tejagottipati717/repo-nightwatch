import { jsonObjectSchema, tool } from "@future-agi/omega-core";

function asText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return null;
}

function priorityScore(issue: Record<string, unknown>): number {
  const weights: Record<string, number> = {
    BLOCKER: 5,
    CRITICAL: 5,
    HIGH: 4,
    MAJOR: 4,
    MEDIUM: 3,
    MINOR: 2,
    LOW: 2,
    INFO: 1
  };

  const candidates = [
    asText(issue.impactSeverity),
    asText(issue.severity)
  ].filter((value): value is string => value !== null);

  if (Array.isArray(issue.impacts)) {
    for (const impact of issue.impacts) {
      if (impact && typeof impact === "object") {
        const severity = asText(
          (impact as Record<string, unknown>).severity
        );
        if (severity) candidates.push(severity);
      }
    }
  }

  return candidates.reduce(
    (highest, value) =>
      Math.max(highest, weights[value.toUpperCase()] ?? 0),
    0
  );
}

export const scaffoldTools = [
  tool({
    name: "sonarqube_get_issues",
    description:
      "Fetch real SonarQube Cloud issues for the configured project. " +
      "Returns issue counts, severity, type, rule, message, file, line, " +
      "status and remediation effort. This tool is strictly read-only.",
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
      const token = process.env.SONARQUBE_TOKEN;
      const projectKey = process.env.SONARQUBE_PROJECT_KEY;
      const baseUrl = process.env.SONARQUBE_URL || "https://sonarcloud.io";

      if (!token) {
        throw new Error("SONARQUBE_TOKEN is not configured.");
      }

      if (!projectKey) {
        throw new Error("SONARQUBE_PROJECT_KEY is not configured.");
      }

      let endpoint: URL;

      try {
        const base = new URL(baseUrl);
        if (base.protocol !== "https:") {
          throw new Error("HTTPS is required.");
        }
        endpoint = new URL("/api/issues/search", base.origin);
      } catch {
        throw new Error("SONARQUBE_URL is invalid. Use an HTTPS URL.");
      }

      const requested = input.maxIssues;
      const maxIssues =
        typeof requested === "number" && Number.isFinite(requested)
          ? Math.min(100, Math.max(1, Math.floor(requested)))
          : 25;

      endpoint.searchParams.set("componentKeys", projectKey);
      endpoint.searchParams.set("p", "1");
      endpoint.searchParams.set("ps", String(maxIssues));

      const response = await fetch(endpoint, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(30000)
      });

      if (!response.ok) {
        const detail = (await response.text())
          .replaceAll(token, "[REDACTED]")
          .slice(0, 300);

        if (response.status === 429) {
          throw new Error(
            "SonarQube Cloud rate limit reached. Wait a few minutes and retry."
          );
        }

        throw new Error(
          `SonarQube API returned HTTP ${response.status}: ${detail}`
        );
      }

      const payload = await response.json() as {
        total?: unknown;
        issues?: unknown;
        paging?: { total?: unknown };
      };

      const rawIssues = Array.isArray(payload.issues)
        ? payload.issues as Record<string, unknown>[]
        : [];

      const issues = rawIssues.map((issue) => {
        const score = priorityScore(issue);
        const tags = Array.isArray(issue.tags)
          ? issue.tags.filter(
              (tag): tag is string => typeof tag === "string"
            )
          : [];

        return {
          key: asText(issue.key),
          priorityScore: score,
          severity: asText(issue.severity),
          impactSeverity: asText(issue.impactSeverity),
          type: asText(issue.type),
          rule: asText(issue.rule),
          message: (asText(issue.message) ?? "").slice(0, 300),
          file: asText(issue.component),
          line: typeof issue.line === "number" ? issue.line : null,
          status: asText(issue.status),
          effort: asText(issue.effort),
          debt: asText(issue.debt),
          createdAt: asText(issue.creationDate),
          tags
        };
      }).sort((a, b) => b.priorityScore - a.priorityScore);

      const reportedTotal =
        typeof payload.total === "number"
          ? payload.total
          : typeof payload.paging?.total === "number"
            ? payload.paging.total
            : rawIssues.length;

      return {
        source: "SonarQube Cloud",
        projectKey,
        totalIssues: reportedTotal,
        returnedIssues: issues.length,
        requestedIssues: maxIssues,
        moreAvailable: reportedTotal > issues.length,
        generatedAt: new Date().toISOString(),
        issues
      };
    }
  })
];
