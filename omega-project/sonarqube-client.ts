import { get as httpsGet } from "node:https";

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

function requestSonarJson(
  endpoint: URL,
  token: string
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = httpsGet(
      endpoint,
      {
        family: 4,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json"
        }
      },
      (response) => {
        let body = "";

        response.setEncoding("utf8");

        response.on("data", (chunk: string) => {
          body += chunk;
        });

        response.on("end", () => {
          const status = response.statusCode ?? 0;

          if (status < 200 || status >= 300) {
            if (status === 429) {
              reject(new Error("SonarQube Cloud rate limit reached."));
              return;
            }

            const detail = body
              .replaceAll(token, "[REDACTED]")
              .slice(0, 300);

            reject(
              new Error(
                `SonarQube API returned HTTP ${status}: ${detail}`
              )
            );
            return;
          }

          try {
            resolve(JSON.parse(body));
          } catch {
            reject(new Error("SonarQube returned invalid JSON."));
          }
        });
      }
    );

    request.setTimeout(30000, () => {
      request.destroy(
        new Error("SonarQube connection timed out after 30 seconds.")
      );
    });

    request.on("error", reject);
  });
}

export async function fetchSonarQubeIssues(requested: unknown = 25) {
  const token = process.env.SONARQUBE_TOKEN;
  const projectKey = process.env.SONARQUBE_PROJECT_KEY;
  const baseUrl = process.env.SONARQUBE_URL || "https://sonarcloud.io";

  if (!token) throw new Error("SONARQUBE_TOKEN is not configured.");
  if (!projectKey) throw new Error("SONARQUBE_PROJECT_KEY is not configured.");

  let endpoint: URL;

  try {
    const base = new URL(baseUrl);

    if (base.protocol !== "https:") {
      throw new Error("HTTPS required.");
    }

    endpoint = new URL("/api/issues/search", base.origin);
  } catch {
    throw new Error("SONARQUBE_URL is invalid. Use an HTTPS URL.");
  }

  const maxIssues =
    typeof requested === "number" && Number.isFinite(requested)
      ? Math.min(100, Math.max(1, Math.floor(requested)))
      : 25;

  endpoint.searchParams.set("componentKeys", projectKey);
  endpoint.searchParams.set("p", "1");
  endpoint.searchParams.set("ps", String(maxIssues));

  const payload = await requestSonarJson(endpoint, token) as {
    total?: unknown;
    issues?: unknown;
  };

  const rawIssues = Array.isArray(payload.issues)
    ? payload.issues as Record<string, unknown>[]
    : [];

  const issues = rawIssues.map((issue) => ({
    key: asText(issue.key),
    priorityScore: priorityScore(issue),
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
    tags: Array.isArray(issue.tags)
      ? issue.tags.filter(
          (tag): tag is string => typeof tag === "string"
        )
      : []
  })).sort((a, b) => b.priorityScore - a.priorityScore);

  const totalIssues =
    typeof payload.total === "number"
      ? payload.total
      : rawIssues.length;

  return {
    source: "SonarQube Cloud",
    projectKey,
    totalIssues,
    returnedIssues: issues.length,
    requestedIssues: maxIssues,
    moreAvailable: totalIssues > issues.length,
    generatedAt: new Date().toISOString(),
    issues
  };
}
