# RepoNightWatch

**Local AI-powered SonarQube technical-debt analysis and morning reporting.**

RepoNightWatch connects to SonarQube Cloud, retrieves real project issues, prioritizes them, sends the data to a locally hosted Qwen model through Omega, and generates a Markdown morning report.

## 1. Current implementation

The application currently performs these steps:

1. Connects to SonarQube Cloud using its Issues API.
2. Retrieves up to 100 project issues.
3. Extracts issue type, severity, rule, message, file, line and remediation effort.
4. Calculates a priority score and sorts issues.
5. Sends the retrieved data to the local Qwen model.
6. Generates an analysis and recommendations.
7. Saves the report under `.omega/reports/`.

## 2. Architecture

SonarQube Cloud
       |
       v
SonarQube Issues API
       |
       v
sonarqube-client.ts
       |
       v
Priority scoring
       |
       v
Omega Runtime + Local Qwen
       |
       v
Markdown Morning Report

## 3. Technology stack

- TypeScript and Node.js 22+
- Omega SDK 1.5.0
- LM Studio
- Qwen2.5-Coder-3B-Instruct
- SonarQube Cloud Web API
- Ubuntu on WSL2

## 4. Prerequisites

- Windows 11 and Ubuntu WSL2
- Node.js 22+ and npm
- Git
- LM Studio with Qwen loaded
- SonarQube Cloud account and analyzed project

## 5. Install

Clone the repository and enter the application directory.

Install dependencies using `npm ci`.

## 6. Configure LM Studio

On Windows:

1. Open LM Studio.
2. Load `qwen2.5-coder-3b-instruct`.
3. Start the local server on port `1234`.
4. Enable serving on the local network.
5. Enable API authentication.
6. Set maximum concurrent predictions to `1`.

In Ubuntu WSL2, find the Windows host address using `ip route`.

Set these environment variables, replacing the host address with your Windows gateway:

`OMEGA_MODEL_BASE_URL=http://WINDOWS_HOST:1234/v1`

`OMEGA_MODEL=qwen2.5-coder-3b-instruct`

Enter the LM Studio token securely using a hidden terminal prompt.

## 7. Configure SonarQube Cloud

Generate an access token at https://sonarcloud.io/account/security.

Set the project configuration in Ubuntu:

```bash
export SONARQUBE_URL="https://sonarcloud.io"
export SONARQUBE_PROJECT_KEY="tejagottipati717_repo-nightwatch"
read -rsp "SonarQube token: " SONARQUBE_TOKEN
echo
export SONARQUBE_TOKEN
```

Never commit actual API tokens or passwords to GitHub.

## 8. Run RepoNightWatch

From the omega-project directory, run the TypeScript check:

```bash
npm run typecheck
```

Start the application:

```bash
npm start
```

The application retrieves SonarQube issues, sends the actual data to the local Qwen model, and generates a morning report.

Reports are saved in `.omega/reports/`.

## 9. Current limitations

- Retrieves only the first page of SonarQube issues, up to 100.
- Priority scores are project-defined heuristics, not official SonarQube ratings.
- Qwen analyzes supplied data; it does not reliably make structured tool calls.
- Automatic code fixes are not implemented.
- Agent-driven test execution is not implemented.
- Scheduled overnight execution is not implemented.
- Code changes still require human review.

## 10. Security

- Keep API tokens outside source code.
- Never commit `.env` files or credentials.
- Restrict the LM Studio API to trusted local access.
- Review AI-generated recommendations before acting on them.
- Generated reports are excluded from Git commits.

## 11. Repository

GitHub: https://github.com/tejagottipati717/repo-nightwatch
