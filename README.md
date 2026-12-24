# Rego in JavaScript — desk entry

[![make.fun bounty](https://make.fun/badge/desk-spec-rego-20261218.svg)](https://make.fun/bounty/desk-spec-rego-20261218)
[![rank](https://make.fun/badge/desk-spec-rego-20261218/KJ3693/Public2/rank.svg)](https://make.fun/bounty/desk-spec-rego-20261218)
[![reward](https://make.fun/badge/desk-spec-rego-20261218/KJ3693/Public2/reward.svg)](https://make.fun/bounty/desk-spec-rego-20261218)

Entry for the make.fun bounty: https://make.fun/bounty/desk-spec-rego-20261218

This entry is for the make.fun **“Rego in JavaScript desk round”** campaign:

- **Bounty:** $250
- **Deadline:** December 25, 2026 at 12:00 UTC
- **Campaign ID:** `spec-rego`
- **Reference implementation:** OPA v1.23.0

This is **not regex golf**. The campaign builds Rego, the Open Policy Agent policy language, in plain JavaScript. Work is divided into leaves of the house design described by `DESIGN.md` and `design/dag.json` in the campaign repository. Each implementation pull request should address one leaf and is checked on hidden cases against OPA.

## Entry steps

1. Create `DESK.json` containing exactly:

       {"schema":"makefun/desk-entry/v1","campaign":"spec-rego"}

2. Optionally include an entry README and a licence.
3. Submit the entry through `makefun desk join`, following the CLI prompts.
4. Read the campaign repository’s `DESIGN.md`, `design/dag.json`, and contribution instructions.
5. Select and implement one eligible leaf, then submit that work as a pull request to the campaign repository.

`solution.js` is a local starter, not a replacement for the required `DESK.json` and not a claim of completing any campaign leaf.

## Plan for selecting a leaf

1. Inspect the actual design and dependency graph; do not invent a leaf ID.
2. Find a small, unclaimed leaf whose prerequisites are already implemented.
3. Prefer a narrowly specified feature with straightforward OPA comparisons—for example, a particular builtin or expression behavior, if the design exposes one.
4. Confirm its required interface and semantics before adapting this starter.
5. Add focused tests for ordinary cases, boundaries, undefined values, and errors.
6. Compare results against OPA v1.23.0 using the campaign’s prescribed harness.
7. Submit one leaf per pull request, documenting scope and remaining limitations.

## Starter evaluator

No dependencies are required:

    node solution.js

CommonJS API:

    const { evaluate } = require("./solution");
    const decisions = evaluate(
      "default allow = false\nallow { input.x > 1 }",
      { x: 2 },
      {}
    );
    // { allow: true }

`evaluate(policy, input, data)` returns an object containing defined top-level decisions. An undefined decision is omitted.

Implemented subset:

- Complete rules such as `p = 1` and `p := 1`.
- Boolean rules such as `allow { input.x > 1 }`.
- Basic modern syntax such as `allow if { input.x > 1 }`.
- Default rules.
- Conjunctive bodies separated by newlines or semicolons.
- Literals: numbers, strings, booleans, null, arrays, and objects.
- Dot and bracket references into supplied `input` and `data`.
- References to other top-level decisions by their unqualified names.
- Arithmetic: `+`, `-`, `*`, `/`, `%`, and unary minus.
- Comparisons: `==`, `!=`, `<`, `<=`, `>`, `>=`.
- `count`, `sum`, and `concat`.

Important limitations:

- This is a deliberately small interpreter, **not an OPA-compatible implementation**.
- A `package` declaration is accepted but does not namespace the returned decisions.
- `data` references read the supplied data document, not virtual policy documents.
- No imports, local-variable binding, unification, sets, comprehensions, partial rules, functions, `else`, `with`, or general negation.
- `=` is supported in rule heads, not as body unification.
- Ordering comparisons support numbers and strings of the same type only.
- Arithmetic uses JavaScript numbers rather than OPA’s numeric representation.
- Unsupported syntax and builtin type errors throw exceptions.
- Multiple successful complete rules must produce equal values; otherwise evaluation throws a conflict error.

The campaign specification and OPA behavior take precedence over this starter’s behavior.
