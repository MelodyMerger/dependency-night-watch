# Dependency Night Watch

Autonomous overnight npm package updates using Omega agents and Tirion, supporting Windows and Linux.

## What It Does
Dependency Night Watch runs an automated overnight loop that inspects outdated and vulnerable npm packages in a target repository, prioritizes updates via LLM triage, hands updates to Tirion for code patching and testing, validates the result, commits and merges successful updates, and generates a morning report.

## Crew Table

| Agent / Step | Role / Action | Tool / LLM |
| --- | --- | --- |
| **Scout** | Runs `npm outdated --json` and `npm audit --json` | Tool step (`npm` execution) |
| **Triage** | Selects best package/version to update based on risk & version bump type | LLM agent step (Gemini) |
| **Mechanic** | Creates git branch and invokes Tirion headless to update package and fix tests | Tool step (Tirion CLI) |
| **Inspector** | Independently verifies version change, test pass, and clean git state; merges to main | Tool step (`npm test`, git) |
| **Reporter** | Summarizes the cycle into ledger and morning report | LLM agent step (Gemini) |

## How Omega and Tirion Are Used
- **Omega (`@future-agi/omega-core`)**: Manages workflow orchestration, checkpoints (`workflow.checkpointed` event saved atomically to `state/checkpoint.json`), and resumable execution across process interruptions.
- **Tirion (`tirion`)**: Headless coding assistant invoked by the Mechanic step to update specific packages, fix broken tests, and verify builds without human intervention.

## Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment:
   ```bash
   cp .env.example .env
   # Add your GEMINI_API_KEY to .env
   ```
3. Set up demo target repository:
   ```bash
   npm run setup-target
   ```

## Run
- Run a single cycle:
  ```bash
  npm run once
  ```
- Start full nightly loop:
  ```bash
  npm start
  ```

## Pull-the-Plug Test (Durability)
Run the test suite to verify crash resistance, checkpoint recovery, and workflow resumption without repeating completed steps:
```bash
npm test
```

## Honest Limits
- Operates on a single configured target directory (`TARGET_DIR`).
- Requires a valid `GEMINI_API_KEY` and installed `tirion` CLI binary.
- Relies on structured output from `npm outdated` and `npm audit`.
- LLM triage falls back deterministically if model output format deviates.
