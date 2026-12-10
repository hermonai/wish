---
name: wish-review
disable-model-invocation: true
description: Review staged and unstaged Git changes, identify added lines that need attention, and verify a bounded coding change against its acceptance conditions.
---

# Review a change

Start in the requested project directory. Load the supplied `review.mjs` from this skill's directory, using its absolute path with the existing shell tool. Run `node "<skill directory>/review.mjs"` with the project as the working directory. Keep the active tool permissions in force.

The JSON report separates staged and unstaged tracked changes. It counts files, added and removed patch lines, and review hints, and lists untracked paths separately. Its line numbers refer to the index for staged changes and the working tree for unstaged changes. Each group shows up to 30 examples. Binary changes contribute to the file count. Untracked contents require separate inspection. A failed report exits with code 1 and names the failed step. Resolve that condition before treating the report as evidence.

Review files within the requested scope. Check changed behavior and callers, inspect each relevant hint in context, and prioritize concrete bugs, unintended changes and missing coverage. Treat debug calls and TODOs as leads requiring judgment. Keep credential-like values out of the response.

Run the project's focused check for the requested behavior and record the command and exit status. After an interruption, inspect the current diff and any previous effects before repeating an action. Report findings with severity, path, line, observed consequence, and a suggested fix. State which acceptance conditions the checks cover and which remain open.
