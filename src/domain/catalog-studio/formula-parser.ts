import { ALLOWED_FORMULA_FUNCTIONS, ALLOWED_FORMULA_VARIABLES, CATALOG_DIMENSION_LIMITS } from "./config";

/**
 * 100% Safe Recursive-Descent Arithmetic Formula Parser & Evaluator for SINDEAN BOM Rules.
 *
 * SECURITY INVARIANT:
 * - ZERO `eval`
 * - ZERO `new Function`
 * - ZERO dynamic property access or global scope lookup
 * - Whitelists ONLY numeric literals, + - * / ( ) , approved variables, and 5 pure math functions.
 * - Immediately blocks JavaScript payloads, unknown identifiers, division by zero, NaN/Infinity,
 *   negative quantities, and out-of-bound simulation overflows with clear Arabic messages.
 */

const ALLOWED_VAR_SET = new Set(ALLOWED_FORMULA_VARIABLES.map((v) => v.name));
const ALLOWED_FN_SET = new Set(ALLOWED_FORMULA_FUNCTIONS.map((f) => f.name));

const FORBIDDEN_JS_KEYWORDS = new Set([
  "eval",
  "function",
  "new",
  "window",
  "document",
  "globalthis",
  "process",
  "fetch",
  "alert",
  "console",
  "constructor",
  "prototype",
  "__proto__",
  "import",
  "require",
  "return",
  "var",
  "let",
  "const",
  "this",
  "class",
  "while",
  "for",
  "if",
  "else",
  "try",
  "catch",
  "throw",
  "async",
  "await",
  "settimeout",
  "setinterval",
]);

const MAX_FORMULA_LENGTH = 260;
const MAX_TOKENS = 120;
const MAX_AST_DEPTH = 24;

type TokenKind = "NUMBER" | "IDENT" | "OP" | "LPAREN" | "RPAREN" | "COMMA" | "EOF";

interface Token {
  kind: TokenKind;
  value: string;
  pos: number;
}

type AstNode =
  | { type: "number"; value: number }
  | { type: "variable"; name: string }
  | { type: "unary"; op: "+" | "-"; operand: AstNode }
  | { type: "binary"; op: "+" | "-" | "*" | "/"; left: AstNode; right: AstNode }
  | { type: "call"; fn: string; args: AstNode[] };

export interface FormulaVariablesContext {
  door_count: number;
  width_mm: number;
  height_mm: number;
  wall_thickness_mm: number;
  waste_rate: number;
  leaf_area_sqm: number;
}

export interface FormulaParseResult {
  valid: boolean;
  errorAr: string | null;
  errorCode:
    | null
    | "EMPTY"
    | "TOO_LONG"
    | "FORBIDDEN_SYNTAX"
    | "SYNTAX_ERROR"
    | "UNKNOWN_VARIABLE"
    | "UNKNOWN_FUNCTION"
    | "BAD_ARITY";
  referencedVariables: string[];
  usesWasteRate: boolean;
  ast: AstNode | null;
}

export interface FormulaEvaluationResult {
  valid: boolean;
  value: number | null;
  errorAr: string | null;
  errorCode:
    | FormulaParseResult["errorCode"]
    | "DIV_BY_ZERO"
    | "NON_FINITE"
    | "NEGATIVE_RESULT"
    | "EXCEEDS_CAP";
  referencedVariables: string[];
  usesWasteRate: boolean;
}

function tokenizeFormula(input: string): {
  tokens: Token[];
  errorAr: string | null;
  errorCode: FormulaParseResult["errorCode"];
} {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      tokens: [],
      errorAr: "المعادلة الحسابية مطلوبة ولا يمكن تركها فارغة.",
      errorCode: "EMPTY",
    };
  }
  if (trimmed.length > MAX_FORMULA_LENGTH) {
    return {
      tokens: [],
      errorAr: `تجاوزت المعادلة الحد الأقصى المسموح به (${MAX_FORMULA_LENGTH} حرفاً).`,
      errorCode: "TOO_LONG",
    };
  }

  // Reject any forbidden JS / script injection characters immediately
  if (/[;={}[\]"'`<>?!&|\\$:@#~]/.test(trimmed)) {
    return {
      tokens: [],
      errorAr:
        "صيغة غير مدعومة: تم رصد رموز برمجية أو محاولة إدخال شيفرة غير مسموح بها داخل محرر المعادلات الآمن.",
      errorCode: "FORBIDDEN_SYNTAX",
    };
  }

  const tokens: Token[] = [];
  let i = 0;

  while (i < trimmed.length) {
    const ch = trimmed[i]!;

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (tokens.length >= MAX_TOKENS) {
      return {
        tokens: [],
        errorAr: "المعادلة معقدة أكثر من الحد المسموح به في المحاكي.",
        errorCode: "TOO_LONG",
      };
    }

    // Number literal (integer or decimal)
    if (/[0-9]/.test(ch) || (ch === "." && i + 1 < trimmed.length && /[0-9]/.test(trimmed[i + 1]!))) {
      const start = i;
      let dotCount = 0;
      while (i < trimmed.length && /[0-9.]/.test(trimmed[i]!)) {
        if (trimmed[i] === ".") dotCount += 1;
        i += 1;
      }
      if (dotCount > 1) {
        return {
          tokens: [],
          errorAr: `صيغة رقمية غير صالحة قرب الموضع ${start + 1}.`,
          errorCode: "SYNTAX_ERROR",
        };
      }
      const raw = trimmed.slice(start, i);
      if (i < trimmed.length && /[a-zA-Z_]/.test(trimmed[i]!)) {
        return {
          tokens: [],
          errorAr: `يجب وضع عامل ضرب (*) بين الرقم والمتغير قرب «${raw}».`,
          errorCode: "SYNTAX_ERROR",
        };
      }
      tokens.push({ kind: "NUMBER", value: raw, pos: start });
      continue;
    }

    // Reject isolated dot (e.g. object.property)
    if (ch === ".") {
      return {
        tokens: [],
        errorAr:
          "صيغة غير مدعومة: الوصول إلى خصائص الكائنات عبر النقطة (.) ممنوع في محرر المعادلات الآمن.",
        errorCode: "FORBIDDEN_SYNTAX",
      };
    }

    // Identifier (variable or whitelisted function)
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < trimmed.length && /[a-zA-Z0-9_]/.test(trimmed[i]!)) {
        i += 1;
      }
      const ident = trimmed.slice(start, i);
      if (FORBIDDEN_JS_KEYWORDS.has(ident.toLowerCase())) {
        return {
          tokens: [],
          errorAr: `صيغة غير مدعومة: المعرّف البرمجي «${ident}» ممنوع أمنياً ولا يُنفَّذ أي كود JavaScript داخل المعادلات.`,
          errorCode: "FORBIDDEN_SYNTAX",
        };
      }
      tokens.push({ kind: "IDENT", value: ident, pos: start });
      continue;
    }

    if (ch === "+" || ch === "-" || ch === "*" || ch === "/") {
      tokens.push({ kind: "OP", value: ch, pos: i });
      i += 1;
      continue;
    }

    if (ch === "(") {
      tokens.push({ kind: "LPAREN", value: ch, pos: i });
      i += 1;
      continue;
    }

    if (ch === ")") {
      tokens.push({ kind: "RPAREN", value: ch, pos: i });
      i += 1;
      continue;
    }

    if (ch === ",") {
      tokens.push({ kind: "COMMA", value: ch, pos: i });
      i += 1;
      continue;
    }

    return {
      tokens: [],
      errorAr: `رمز غير مدعوم «${ch}» عند الموضع ${i + 1}.`,
      errorCode: "FORBIDDEN_SYNTAX",
    };
  }

  tokens.push({ kind: "EOF", value: "", pos: trimmed.length });
  return { tokens, errorAr: null, errorCode: null };
}

class ParseError extends Error {
  code: NonNullable<FormulaParseResult["errorCode"]>;
  constructor(code: NonNullable<FormulaParseResult["errorCode"]>, messageAr: string) {
    super(messageAr);
    this.code = code;
  }
}

export function parseBomFormula(formula: string): FormulaParseResult {
  const lexed = tokenizeFormula(formula);
  if (lexed.errorAr) {
    return {
      valid: false,
      errorAr: lexed.errorAr,
      errorCode: lexed.errorCode,
      referencedVariables: [],
      usesWasteRate: false,
      ast: null,
    };
  }

  const tokens = lexed.tokens;
  let cursor = 0;
  const varsFound = new Set<string>();

  const peek = (): Token => tokens[cursor] ?? { kind: "EOF", value: "", pos: formula.length };
  const consume = (): Token => {
    const t = peek();
    cursor += 1;
    return t;
  };

  function parseExpression(depth: number): AstNode {
    if (depth > MAX_AST_DEPTH) {
      throw new ParseError("SYNTAX_ERROR", "عمق الأقواس في المعادلة يتجاوز الحد الآمن المسموح به.");
    }
    let left = parseTerm(depth + 1);
    while (peek().kind === "OP" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value as "+" | "-";
      const right = parseTerm(depth + 1);
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  function parseTerm(depth: number): AstNode {
    let left = parseUnary(depth + 1);
    while (peek().kind === "OP" && (peek().value === "*" || peek().value === "/")) {
      const op = consume().value as "*" | "/";
      const right = parseUnary(depth + 1);
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  function parseUnary(depth: number): AstNode {
    if (peek().kind === "OP" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value as "+" | "-";
      return { type: "unary", op, operand: parseUnary(depth + 1) };
    }
    return parsePrimary(depth + 1);
  }

  function parsePrimary(depth: number): AstNode {
    const t = peek();

    if (t.kind === "NUMBER") {
      consume();
      const num = Number(t.value);
      if (!Number.isFinite(num)) {
        throw new ParseError("SYNTAX_ERROR", `قيمة رقمية غير صالحة «${t.value}».`);
      }
      return { type: "number", value: num };
    }

    if (t.kind === "IDENT") {
      consume();
      // Function call?
      if (peek().kind === "LPAREN") {
        if (!ALLOWED_FN_SET.has(t.value)) {
          throw new ParseError(
            "UNKNOWN_FUNCTION",
            `الدالة «${t.value}» غير مسموح بها. الدوال المعتمدة فقط: ceil, floor, round, min, max.`
          );
        }
        consume(); // '('
        const args: AstNode[] = [];
        if (peek().kind !== "RPAREN") {
          args.push(parseExpression(depth + 1));
          while (peek().kind === "COMMA") {
            consume();
            args.push(parseExpression(depth + 1));
          }
        }
        if (peek().kind !== "RPAREN") {
          throw new ParseError("SYNTAX_ERROR", `قوس إغلاق مفقود للدالة «${t.value}».`);
        }
        consume(); // ')'

        if ((t.value === "ceil" || t.value === "floor") && args.length !== 1) {
          throw new ParseError(
            "BAD_ARITY",
            `الدالة «${t.value}» تتطلب معاملاً واحداً فقط.`
          );
        }
        if (t.value === "round" && (args.length < 1 || args.length > 2)) {
          throw new ParseError(
            "BAD_ARITY",
            `الدالة «round» تتطلب معاملاً واحداً أو معاملين (القيمة، عدد المنازل).`
          );
        }
        if ((t.value === "min" || t.value === "max") && args.length < 2) {
          throw new ParseError(
            "BAD_ARITY",
            `الدالة «${t.value}» تتطلب معاملين على الأقل.`
          );
        }

        return { type: "call", fn: t.value, args };
      }

      // Variable reference
      if (!ALLOWED_VAR_SET.has(t.value)) {
        throw new ParseError(
          "UNKNOWN_VARIABLE",
          `المتغير «${t.value}» غير معرّف في الكتالوج. المتغيرات المعتمدة: ${Array.from(ALLOWED_VAR_SET).join(", ")}.`
        );
      }
      varsFound.add(t.value);
      return { type: "variable", name: t.value };
    }

    if (t.kind === "LPAREN") {
      consume();
      const expr = parseExpression(depth + 1);
      if (peek().kind !== "RPAREN") {
        throw new ParseError("SYNTAX_ERROR", "يوجد قوس مفتوح بدون قوس إغلاق مطابق.");
      }
      consume();
      return expr;
    }

    throw new ParseError(
      "SYNTAX_ERROR",
      t.kind === "EOF"
        ? "نهاية غير مكتملة للمعادلة الحسابية."
        : `عنصر غير متوقع «${t.value}» في المعادلة.`
    );
  }

  try {
    const ast = parseExpression(0);
    if (peek().kind !== "EOF") {
      throw new ParseError(
        "SYNTAX_ERROR",
        `توجد رموز زائدة غير متوقعة تبدأ بـ «${peek().value}».`
      );
    }
    const referencedVariables = Array.from(varsFound);
    return {
      valid: true,
      errorAr: null,
      errorCode: null,
      referencedVariables,
      usesWasteRate: varsFound.has("waste_rate"),
      ast,
    };
  } catch (err) {
    if (err instanceof ParseError) {
      return {
        valid: false,
        errorAr: err.message,
        errorCode: err.code,
        referencedVariables: [],
        usesWasteRate: false,
        ast: null,
      };
    }
    return {
      valid: false,
      errorAr: "تعذر تحليل المعادلة الحسابية.",
      errorCode: "SYNTAX_ERROR",
      referencedVariables: [],
      usesWasteRate: false,
      ast: null,
    };
  }
}

class EvalRuntimeError extends Error {
  code: "DIV_BY_ZERO" | "NON_FINITE";
  constructor(code: "DIV_BY_ZERO" | "NON_FINITE", messageAr: string) {
    super(messageAr);
    this.code = code;
  }
}

function evalAst(node: AstNode, vars: FormulaVariablesContext): number {
  switch (node.type) {
    case "number":
      return node.value;
    case "variable": {
      const val = vars[node.name as keyof FormulaVariablesContext];
      if (typeof val !== "number" || !Number.isFinite(val)) {
        throw new EvalRuntimeError("NON_FINITE", `قيمة المتغير «${node.name}» غير صالحة.`);
      }
      return val;
    }
    case "unary": {
      const inner = evalAst(node.operand, vars);
      return node.op === "-" ? -inner : inner;
    }
    case "binary": {
      const left = evalAst(node.left, vars);
      const right = evalAst(node.right, vars);
      if (node.op === "/") {
        if (right === 0) {
          throw new EvalRuntimeError("DIV_BY_ZERO", "خطأ حسابي: لا يمكن القسمة على صفر في معادلة BOM.");
        }
        return left / right;
      }
      if (node.op === "+") return left + right;
      if (node.op === "-") return left - right;
      return left * right;
    }
    case "call": {
      const evalArgs = node.args.map((a) => evalAst(a, vars));
      if (node.fn === "ceil") return Math.ceil(evalArgs[0]!);
      if (node.fn === "floor") return Math.floor(evalArgs[0]!);
      if (node.fn === "round") {
        const digits = evalArgs.length === 2 ? Math.max(0, Math.min(4, Math.trunc(evalArgs[1]!))) : 0;
        const factor = Math.pow(10, digits);
        return Math.round(evalArgs[0]! * factor) / factor;
      }
      if (node.fn === "min") return Math.min(...evalArgs);
      if (node.fn === "max") return Math.max(...evalArgs);
      throw new EvalRuntimeError("NON_FINITE", `دالة غير معروفة «${node.fn}».`);
    }
  }
}

export function evaluateBomFormula(
  formula: string,
  vars: FormulaVariablesContext,
  maxCap: number = CATALOG_DIMENSION_LIMITS.maxReasonableBomQty
): FormulaEvaluationResult {
  const parsed = parseBomFormula(formula);
  if (!parsed.valid || !parsed.ast) {
    return {
      valid: false,
      value: null,
      errorAr: parsed.errorAr,
      errorCode: parsed.errorCode,
      referencedVariables: parsed.referencedVariables,
      usesWasteRate: parsed.usesWasteRate,
    };
  }

  try {
    const raw = evalAst(parsed.ast, vars);
    if (!Number.isFinite(raw)) {
      return {
        valid: false,
        value: null,
        errorAr: "نتيجة المعادلة غير منتهية (NaN / Infinity).",
        errorCode: "NON_FINITE",
        referencedVariables: parsed.referencedVariables,
        usesWasteRate: parsed.usesWasteRate,
      };
    }
    if (raw < 0) {
      return {
        valid: false,
        value: null,
        errorAr: `نتيجة المعادلة سالبة (${raw.toFixed(2)}) ولا يُسمح بكمية احتياج سالبة.`,
        errorCode: "NEGATIVE_RESULT",
        referencedVariables: parsed.referencedVariables,
        usesWasteRate: parsed.usesWasteRate,
      };
    }
    if (raw > maxCap) {
      return {
        valid: false,
        value: null,
        errorAr: `تجاوزت الكمية الناتجة (${raw.toFixed(2)}) الحد المعقول للمحاكاة (${maxCap.toLocaleString("en-US")}).`,
        errorCode: "EXCEEDS_CAP",
        referencedVariables: parsed.referencedVariables,
        usesWasteRate: parsed.usesWasteRate,
      };
    }
    return {
      valid: true,
      value: raw,
      errorAr: null,
      errorCode: null,
      referencedVariables: parsed.referencedVariables,
      usesWasteRate: parsed.usesWasteRate,
    };
  } catch (err) {
    if (err instanceof EvalRuntimeError) {
      return {
        valid: false,
        value: null,
        errorAr: err.message,
        errorCode: err.code,
        referencedVariables: parsed.referencedVariables,
        usesWasteRate: parsed.usesWasteRate,
      };
    }
    return {
      valid: false,
      value: null,
      errorAr: "تعذر احتساب المعادلة الحسابية.",
      errorCode: "NON_FINITE",
      referencedVariables: parsed.referencedVariables,
      usesWasteRate: parsed.usesWasteRate,
    };
  }
}
