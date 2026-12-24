"use strict";

// A small, deliberately restricted Rego-like interpreter.
// No eval(), generated code, or dependencies.

const UNDEFINED = Symbol("undefined");
const own = (object, key) =>
  Object.prototype.hasOwnProperty.call(object, key);

function tokenize(source) {
  const tokens = [];
  let i = 0;

  while (i < source.length) {
    const c = source[i];

    if (c === " " || c === "\t" || c === "\r") {
      i++;
      continue;
    }
    if (c === "#") {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    if (c === "\n") {
      tokens.push({ type: "\n" });
      i++;
      continue;
    }
    if (c === '"') {
      const start = i++;
      let closed = false;
      while (i < source.length) {
        if (source[i] === "\\") {
          i += 2;
        } else if (source[i++] === '"') {
          closed = true;
          break;
        }
      }
      if (!closed) throw new SyntaxError("Unterminated string");
      tokens.push({
        type: "literal",
        value: JSON.parse(source.slice(start, i))
      });
      continue;
    }

    const number = source.slice(i).match(
      /^(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/
    );
    if (number) {
      const value = Number(number[0]);
      if (!Number.isFinite(value)) {
        throw new SyntaxError("Number is outside the supported range");
      }
      tokens.push({ type: "literal", value });
      i += number[0].length;
      continue;
    }

    const identifier = source.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (identifier) {
      tokens.push({ type: "id", value: identifier[0] });
      i += identifier[0].length;
      continue;
    }

    const pair = source.slice(i, i + 2);
    if ([":=", "==", "!=", "<=", ">="].includes(pair)) {
      tokens.push({ type: pair });
      i += 2;
      continue;
    }
    if ("{}[]().,:;=+-*/%<>".includes(c)) {
      tokens.push({ type: c });
      i++;
      continue;
    }
    throw new SyntaxError(`Unexpected character ${JSON.stringify(c)} at ${i}`);
  }

  tokens.push({ type: "eof" });
  return tokens;
}

class Parser {
  constructor(source) {
    this.tokens = tokenize(source);
    this.index = 0;
  }

  peek(type) {
    return this.tokens[this.index].type === type;
  }

  take(type) {
    if (!this.peek(type)) return false;
    return this.tokens[this.index++];
  }

  expect(type) {
    const token = this.take(type);
    if (!token) {
      throw new SyntaxError(
        `Expected ${type}, got ${this.tokens[this.index].type}`
      );
    }
    return token;
  }

  word(value) {
    const token = this.tokens[this.index];
    if (token.type === "id" && token.value === value) {
      this.index++;
      return true;
    }
    return false;
  }

  newlines() {
    while (this.take("\n")) {}
  }

  separators() {
    while (this.take("\n") || this.take(";")) {}
  }

  parse() {
    const rules = [];
    this.separators();

    if (this.word("package")) {
      this.expect("id");
      while (this.take(".")) this.expect("id");
      if (!this.peek("\n") && !this.peek(";") && !this.peek("eof")) {
        throw new SyntaxError("Expected separator after package");
      }
      this.separators();
    }

    while (!this.peek("eof")) {
      const isDefault = this.word("default");
      const name = this.expect("id").value;
      let value = { kind: "literal", value: true };
      let assigned = false;

      if (this.take("=") || this.take(":=")) {
        value = this.expression();
        assigned = true;
      }

      const hasIf = this.word("if");
      let body = null;
      if (this.take("{")) {
        body = [];
        this.separators();
        while (!this.take("}")) {
          body.push(this.expression());
          if (!this.peek("}") && !this.peek("\n") && !this.peek(";")) {
            throw new SyntaxError("Expected body separator");
          }
          this.separators();
        }
      } else if (hasIf) {
        throw new SyntaxError("This starter requires a braced if body");
      }

      if (!assigned && body === null) {
        throw new SyntaxError("A rule needs a value or body");
      }
      if (isDefault && (!assigned || body !== null)) {
        throw new SyntaxError("A default must have a value and no body");
      }

      rules.push({ name, value, body, isDefault });
      if (!this.peek("eof") && !this.peek("\n") && !this.peek(";")) {
        throw new SyntaxError("Expected rule separator");
      }
      this.separators();
    }
    return rules;
  }

  expression(minimum = 0) {
    let left;
    if (this.take("-")) {
      left = { kind: "negate", value: this.expression(40) };
    } else {
      left = this.primary();
    }

    const precedence = {
      "==": 10, "!=": 10, "<": 10, "<=": 10, ">": 10, ">=": 10,
      "+": 20, "-": 20,
      "*": 30, "/": 30, "%": 30
    };

    while (true) {
      const operator = this.tokens[this.index].type;
      const rank = precedence[operator];
      if (rank === undefined || rank < minimum) break;
      this.index++;
      left = {
        kind: "binary",
        operator,
        left,
        right: this.expression(rank + 1)
      };
    }
    return left;
  }

  primary() {
    let node;
    const literal = this.take("literal");

    if (literal) {
      node = { kind: "literal", value: literal.value };
    } else if (this.take("(")) {
      this.newlines();
      node = this.expression();
      this.newlines();
      this.expect(")");
    } else if (this.take("[")) {
      const items = [];
      this.newlines();
      if (!this.peek("]")) {
        do {
          this.newlines();
          if (this.peek("]")) break;
          items.push(this.expression());
          this.newlines();
        } while (this.take(","));
      }
      this.expect("]");
      node = { kind: "array", items };
    } else if (this.take("{")) {
      const entries = [];
      this.newlines();
      if (!this.peek("}")) {
        do {
          this.newlines();
          if (this.peek("}")) break;
          const key = this.expect("literal").value;
          if (typeof key !== "string") {
            throw new SyntaxError("Object keys must be quoted strings");
          }
          this.expect(":");
          this.newlines();
          entries.push([key, this.expression()]);
          this.newlines();
        } while (this.take(","));
      }
      this.expect("}");
      node = { kind: "object", entries };
    } else {
      const name = this.expect("id").value;
      if (["true", "false", "null"].includes(name)) {
        node = {
          kind: "literal",
          value: name === "null" ? null : name === "true"
        };
      } else if (this.take("(")) {
        const args = [];
        this.newlines();
        if (!this.peek(")")) {
          do {
            this.newlines();
            args.push(this.expression());
            this.newlines();
          } while (this.take(","));
        }
        this.expect(")");
        node = { kind: "call", name, args };
      } else {
        node = { kind: "name", name };
      }
    }

    while (true) {
      if (this.take(".")) {
        node = {
          kind: "get",
          base: node,
          key: { kind: "literal", value: this.expect("id").value }
        };
      } else if (this.take("[")) {
        this.newlines();
        const key = this.expression();
        this.newlines();
        this.expect("]");
        node = { kind: "get", base: node, key };
      } else {
        return node;
      }
    }
  }
}

function equal(a, b) {
  if (a === b) return true;
  if (a === null || b === null ||
      typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => own(b, key) && equal(a[key], b[key]));
}

function finite(value) {
  if (!Number.isFinite(value)) {
    throw new RangeError("Non-finite arithmetic result");
  }
  return value;
}

function builtin(name, args) {
  const fail = () => {
    throw new TypeError(`Invalid arguments to ${name}`);
  };

  switch (name) {
    case "count": {
      if (args.length !== 1) return fail();
      const value = args[0];
      if (typeof value === "string") return Array.from(value).length;
      if (Array.isArray(value)) return value.length;
      if (value !== null && typeof value === "object") {
        return Object.keys(value).length;
      }
      return fail();
    }
    case "sum":
      if (args.length !== 1 || !Array.isArray(args[0]) ||
          !args[0].every(value => typeof value === "number")) return fail();
      return finite(args[0].reduce((total, value) => total + value, 0));
    case "concat":
      if (args.length !== 2 || typeof args[0] !== "string" ||
          !Array.isArray(args[1]) ||
          !args[1].every(value => typeof value === "string")) return fail();
      return args[1].join(args[0]);
    default:
      throw new Error(`Unsupported builtin: ${name}`);
  }
}

function evaluate(policy, input = {}, data = {}) {
  const rules = new Parser(policy).parse();
  const groups = new Map();
  const cache = new Map();
  const active = new Set();

  for (const rule of rules) {
    if (["input", "data", "true", "false", "null"].includes(rule.name)) {
      throw new SyntaxError(`Reserved rule name: ${rule.name}`);
    }
    if (!groups.has(rule.name)) groups.set(rule.name, []);
    const group = groups.get(rule.name);
    if (rule.isDefault && group.some(item => item.isDefault)) {
      throw new SyntaxError(`Duplicate default: ${rule.name}`);
    }
    group.push(rule);
  }

  function decision(name) {
    if (cache.has(name)) return cache.get(name);
    if (!groups.has(name)) return UNDEFINED;
    if (active.has(name)) throw new Error(`Recursive rule: ${name}`);

    active.add(name);
    try {
      let result = UNDEFINED;
      const group = groups.get(name);

      for (const rule of group) {
        if (rule.isDefault) continue;
        if (rule.body !== null && !rule.body.every(condition => {
          const value = run(condition);
          // Rego body success is not JavaScript truthiness:
          // zero, null, and empty strings are not false.
          return value !== UNDEFINED && value !== false;
        })) continue;

        const value = run(rule.value);
        if (value === UNDEFINED) continue;
        if (result !== UNDEFINED && !equal(result, value)) {
          throw new Error(`Conflicting values for decision: ${name}`);
        }
        result = value;
      }

      if (result === UNDEFINED) {
        const fallback = group.find(rule => rule.isDefault);
        if (fallback) result = run(fallback.value);
      }
      cache.set(name, result);
      return result;
    } finally {
      active.delete(name);
    }
  }

  function run(node) {
    switch (node.kind) {
      case "literal":
        return node.value;

      case "name":
        if (node.name === "input") return input;
        if (node.name === "data") return data;
        return decision(node.name);

      case "get": {
        const base = run(node.base);
        const key = run(node.key);
        if (base === UNDEFINED || key === UNDEFINED || base === null) {
          return UNDEFINED;
        }
        if (Array.isArray(base)) {
          return Number.isInteger(key) && key >= 0 &&
            key < base.length && own(base, key) ? base[key] : UNDEFINED;
        }
        return typeof base === "object" && typeof key === "string" &&
          own(base, key) ? base[key] : UNDEFINED;
      }

      case "array": {
        const values = node.items.map(run);
        return values.includes(UNDEFINED) ? UNDEFINED : values;
      }

      case "object": {
        const entries = node.entries.map(([key, value]) => [key, run(value)]);
        if (entries.some(([, value]) => value === UNDEFINED)) return UNDEFINED;
        return Object.fromEntries(entries);
      }

      case "call": {
        const args = node.args.map(run);
        return args.includes(UNDEFINED) ? UNDEFINED : builtin(node.name, args);
      }

      case "negate": {
        const value = run(node.value);
        if (value === UNDEFINED) return UNDEFINED;
        if (typeof value !== "number") {
          throw new TypeError("Unary minus requires a number");
        }
        return finite(-value);
      }

      case "binary": {
        const a = run(node.left);
        const b = run(node.right);
        if (a === UNDEFINED || b === UNDEFINED) return UNDEFINED;

        const op = node.operator;
        if (op === "==") return equal(a, b);
        if (op === "!=") return !equal(a, b);

        if (["<", "<=", ">", ">="].includes(op)) {
          if (typeof a !== typeof b ||
              !["number", "string"].includes(typeof a)) {
            throw new TypeError("Ordering requires two numbers or two strings");
          }
          if (op === "<") return a < b;
          if (op === "<=") return a <= b;
          if (op === ">") return a > b;
          return a >= b;
        }

        if (typeof a !== "number" || typeof b !== "number") {
          throw new TypeError("Arithmetic requires numbers");
        }
        if ((op === "/" || op === "%") && b === 0) {
          throw new RangeError("Division by zero");
        }
        switch (op) {
          case "+": return finite(a + b);
          case "-": return finite(a - b);
          case "*": return finite(a * b);
          case "/": return finite(a / b);
          case "%": return finite(a % b);
          default: throw new Error(`Unsupported operator: ${op}`);
        }
      }

      default:
        throw new Error(`Unknown expression kind: ${node.kind}`);
    }
  }

  const result = {};
  for (const name of groups.keys()) {
    const value = decision(name);
    if (value !== UNDEFINED) {
      Object.defineProperty(result, name, {
        value,
        enumerable: true,
        writable: true,
        configurable: true
      });
    }
  }
  return result;
}

module.exports = { evaluate };

if (require.main === module) {
  const assert = require("node:assert/strict");

  assert.deepStrictEqual(evaluate(`
    package example
    default allow = false
    allow { input.x > 1 }
    p = 1
  `, { x: 2 }), { allow: true, p: 1 });

  assert.deepStrictEqual(evaluate(`
    default allow := false
    allow if {
      input.x > data.minimum
      count(input.items) == 2
    }
    total := sum(input.items) + 2 * 3
    label := concat("-", ["mini", "rego"])
    selected := input.items[0]
    copied := total
  `, { x: 3, items: [4, 5] }, { minimum: 1 }), {
    allow: true,
    total: 15,
    label: "mini-rego",
    selected: 4,
    copied: 15
  });

  assert.deepStrictEqual(evaluate(`
    default allow = false
    allow { input.missing > 1 }
    absent = data.missing
    zero_is_defined { 0 }
    object = {"x": [1, 2], "ok": true}
  `), {
    allow: false,
    zero_is_defined: true,
    object: { x: [1, 2], ok: true }
  });

  assert.deepStrictEqual(evaluate("p = 1\np = 1"), { p: 1 });
  assert.throws(() => evaluate("p = 1\np = 2"), /Conflicting/);
  assert.throws(() => evaluate("p = q\nq = p"), /Recursive/);
  assert.throws(() => evaluate("p = 1 / 0"), /Division by zero/);
  assert.throws(() => evaluate('p = sum(["x"])'), /Invalid arguments/);

  console.log("Self-tests passed.");
}
