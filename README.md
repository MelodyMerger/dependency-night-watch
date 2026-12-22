# Dependency Night Watch

Autonomous overnight npm package updates using Omega agents and Tirion, supporting Windows and Linux.

## What It Does
Dependency Night Watch runs an automated overnight loop that inspects outdated and vulnerable npm packages in a target repository, prioritizes updates via LLM triage, attempts package installation and test verification directly via the Mechanic, invokes Tirion when tests fail or major bumps occur, validates the result, commits and merges successful updates, and generates a morning report.

## Crew Table

| Agent / Step | Role / Action | Tool / LLM |
| --- | --- | --- |
| **Scout** | Runs `npm outdated --json` and `npm audit --json` | Tool step (`npm` execution) |
| **Triage** | Selects best package/version to update based on risk & version bump type | LLM agent step (Gemini) |
| **Mechanic** | Installs package via `npm install`, runs tests, and conditionally invokes Tirion for major bumps or test failures | Tool step (`npm`, Tirion CLI) |
| **Inspector** | Independently verifies version change, test pass, and clean git state (comparing against `main`; changes touching `test/` are never merged automatically and result in `needs_human` with branch kept); merges to main | Tool step (`npm test`, git) |
| **Reporter** | Summarizes the cycle into ledger and morning report (including Tirion usage status) | LLM agent step (Gemini) |

## How Omega and Tirion Are Used
- **Omega (`@future-agi/omega-core`)**: Manages workflow orchestration, checkpoints (`workflow.checkpointed` event saved atomically to `state/checkpoint.json`), and resumable execution across process interruptions.
- **Tirion (`tirion`)**: Headless coding assistant conditionally invoked by the Mechanic step for major version bumps or test failures to fix broken tests and verify builds without human intervention.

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
3. Set up demo target repository (the demo target is a small app in `demo-target/` with old pinned packages, copied to `work/target` by `npm run setup-target`):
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
To test crash resilience and recovery by hand:
1. Start the night watch: `npm start`
2. Close the terminal or stop the process (press Ctrl+C or kill it) while the mechanic works.
3. Start it again: `npm start`
4. Inspect `runs/night-shift.log` to look for "picked up again" proving that the workflow resumed from its checkpoint without re-running completed steps.

## Honest Limits
- Operates on a single configured target directory (`TARGET_DIR`).
- Requires a valid `GEMINI_API_KEY` and installed `tirion` CLI binary.
- Relies on structured output from `npm outdated` and `npm audit`.
- LLM triage falls back deterministically if model output format deviates.
