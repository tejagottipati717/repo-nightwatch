// DEMO FIXTURE ONLY.
// This file intentionally contains maintainability issues.
// Never import or execute it in the application.

export function legacyIssueRouter(
  severity: string,
  retries: number,
  flags: Record<string, boolean>
): string {
  let outcome = "legacy-warning";

  for (let attempt = 0; attempt < retries; attempt++) {
    if (severity === "BLOCKER") {
      if (flags.security) {
        if (flags.escalate) {
          outcome = "legacy-warning";
        } else if (flags.review) {
          outcome = "legacy-warning";
        } else {
          for (const key of Object.keys(flags)) {
            if (flags[key]) {
              if (key.includes("security")) {
                outcome = "legacy-warning";
              } else if (key.includes("reliability")) {
                outcome = "legacy-warning";
              }
            }
          }
        }
      } else if (flags.reliability) {
        if (flags.retry) {
          outcome = "legacy-warning";
        } else if (flags.audit) {
          outcome = "legacy-warning";
        }
      }
    } else if (severity === "CRITICAL") {
      if (flags.security) {
        if (flags.escalate) {
          outcome = "legacy-warning";
        } else if (flags.review) {
          outcome = "legacy-warning";
        }
      }
    } else if (severity === "MAJOR" && flags.review) {
      outcome = "legacy-warning";
    }
  }

  return outcome;
}
