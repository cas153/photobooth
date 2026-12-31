#!/usr/bin/env node
// Presubmit Google TypeScript Style consistency check.
//
// The check applies when a change is over 100 changed lines (added + removed)
// and reports Google TypeScript Style Guide violations on changed TS/TSX lines.
// It defaults to the working tree against HEAD and includes untracked files.
//
// Usage:
//   node scripts/presubmit-style.mjs [--base <git-ref>] [--threshold <lines>]

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_THRESHOLD = 100;
const ALLOWED_DEFAULT_EXPORT_FILES = new Set(['vite.config.ts']);

function usage() {
  console.error(
    'usage: node scripts/presubmit-style.mjs [--base <git-ref>] [--threshold <lines>]',
  );
}

function parseArgs(argv) {
  let base = null;
  let threshold = DEFAULT_THRESHOLD;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--base') {
      base = argv[i + 1];
      i += 1;
      if (!base) {
        usage();
        process.exit(1);
      }
    } else if (arg.startsWith('--base=')) {
      base = arg.slice('--base='.length);
      if (!base) {
        usage();
        process.exit(1);
      }
    } else if (arg === '--threshold') {
      threshold = Number(argv[i + 1]);
      i += 1;
      if (!Number.isInteger(threshold) || threshold < 0) {
        usage();
        process.exit(1);
      }
    } else if (arg.startsWith('--threshold=')) {
      threshold = Number(arg.slice('--threshold='.length));
      if (!Number.isInteger(threshold) || threshold < 0) {
        usage();
        process.exit(1);
      }
    } else if (arg === '--help' || arg === '-h') {
      usage();
      process.exit(0);
    } else {
      usage();
      process.exit(1);
    }
  }

  return { base, threshold };
}

function runGit(args) {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
}

function countLines(text) {
  if (text.length === 0) return 0;
  const trimmed = text.endsWith('\n') ? text.slice(0, -1) : text;
  return trimmed.length === 0 ? 0 : trimmed.split('\n').length;
}

function readTextFile(filePath) {
  const text = readFileSync(resolve(repoRoot, filePath), 'utf8');
  return text.includes('\0') ? null : text;
}

function isTrackedTsFile(filePath) {
  return (
    (filePath.endsWith('.ts') || filePath.endsWith('.tsx')) &&
    !filePath.endsWith('.d.ts') &&
    !filePath.includes('/dist/') &&
    !filePath.includes('/node_modules/')
  );
}

function parseChangedLines(diffText) {
  const linesByFile = new Map();
  let currentFile = null;

  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice('+++ b/'.length);
      continue;
    }
    if (line.startsWith('+++ /dev/null')) {
      currentFile = null;
      continue;
    }
    if (line.startsWith('diff --git')) {
      currentFile = null;
      continue;
    }

    const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!match || !currentFile) continue;

    const start = Number(match[1]);
    const count = match[2] === undefined ? 1 : Number(match[2]);
    if (count === 0) continue;

    let changedLines = linesByFile.get(currentFile);
    if (!changedLines) {
      changedLines = new Set();
      linesByFile.set(currentFile, changedLines);
    }
    for (let lineNumber = start; lineNumber < start + count; lineNumber += 1) {
      changedLines.add(lineNumber);
    }
  }

  return linesByFile;
}

function countNumstat(output) {
  let total = 0;
  for (const line of output.split('\n')) {
    if (!line.trim()) continue;
    const [added, deleted] = line.split('\t');
    if (added === '-' || deleted === '-') continue;
    total += Number(added) + Number(deleted);
  }
  return total;
}

function collectChanges(base) {
  const range = base ?? 'HEAD';
  const numstat = runGit([
    'diff',
    '--numstat',
    '--no-renames',
    range,
    '--',
  ]);
  let totalLines = countNumstat(numstat);

  const diff = runGit([
    'diff',
    '--unified=0',
    '--no-color',
    '--no-renames',
    range,
    '--',
  ]);
  const linesByFile = parseChangedLines(diff);

  const untracked = runGit(['ls-files', '--others', '--exclude-standard'])
    .split('\n')
    .filter(Boolean);

  for (const filePath of untracked) {
    const text = readTextFile(filePath);
    if (text === null) continue;
    const lineCount = countLines(text);
    totalLines += lineCount;

    if (lineCount === 0 || !isTrackedTsFile(filePath)) continue;
    let changedLines = linesByFile.get(filePath);
    if (!changedLines) {
      changedLines = new Set();
      linesByFile.set(filePath, changedLines);
    }
    for (let lineNumber = 1; lineNumber <= lineCount; lineNumber += 1) {
      changedLines.add(lineNumber);
    }
  }

  return { totalLines, linesByFile };
}

function hasModifier(node, kind) {
  return node.modifiers?.some((modifier) => modifier.kind === kind) ?? false;
}

function isExported(node) {
  return hasModifier(node, ts.SyntaxKind.ExportKeyword);
}

function hasJSDoc(node, sourceFile) {
  const ranges = ts.getLeadingCommentRanges(sourceFile.text, node.getFullStart());
  if (!ranges) return false;
  return ranges.some((range) => {
    const comment = sourceFile.text.slice(range.pos, range.end);
    return comment.startsWith('/**') && comment.endsWith('*/');
  });
}

function isNullLiteral(node) {
  return node.kind === ts.SyntaxKind.NullKeyword;
}

function isSimpleType(typeNode) {
  if (ts.isParenthesizedTypeNode(typeNode)) {
    return isSimpleType(typeNode.type);
  }
  if (ts.isArrayTypeNode(typeNode)) {
    return isSimpleType(typeNode.elementType);
  }
  if (ts.isTypeReferenceNode(typeNode)) {
    if (typeNode.typeArguments && typeNode.typeArguments.length > 0) {
      return false;
    }
    return ts.isIdentifier(typeNode.typeName) || ts.isQualifiedName(typeNode.typeName);
  }

  return [
    ts.SyntaxKind.StringKeyword,
    ts.SyntaxKind.NumberKeyword,
    ts.SyntaxKind.BooleanKeyword,
    ts.SyntaxKind.BigIntKeyword,
    ts.SyntaxKind.SymbolKeyword,
    ts.SyntaxKind.ObjectKeyword,
    ts.SyntaxKind.VoidKeyword,
    ts.SyntaxKind.NeverKeyword,
    ts.SyntaxKind.UnknownKeyword,
    ts.SyntaxKind.AnyKeyword,
    ts.SyntaxKind.UndefinedKeyword,
    ts.SyntaxKind.NullKeyword,
  ].includes(typeNode.kind);
}

function isSimpleArrayType(node) {
  if (!ts.isTypeReferenceNode(node)) return false;
  if (!ts.isIdentifier(node.typeName)) return false;

  const name = node.typeName.text;
  if (name !== 'Array' && name !== 'ReadonlyArray') return false;
  if (!node.typeArguments || node.typeArguments.length !== 1) return false;

  return isSimpleType(node.typeArguments[0]);
}

function isDoubleQuotedString(node, sourceFile) {
  const text = node.getText(sourceFile);
  if (!text.startsWith('"')) return false;
  const inner = text.slice(1, -1);
  return !inner.includes("'");
}

function checkFile(filePath, changedLines) {
  const sourceText = readFileSync(resolve(repoRoot, filePath), 'utf8');
  const scriptKind = filePath.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );
  const violations = [];
  const isChanged = (lineNumber) => changedLines.has(lineNumber);
  const report = (lineNumber, rule, message) => {
    if (isChanged(lineNumber)) {
      violations.push({ file: filePath, line: lineNumber, rule, message });
    }
  };
  const lineOf = (node) =>
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

  const sourceLines = sourceText.split('\n');
  for (const lineNumber of changedLines) {
    const text = sourceLines[lineNumber - 1] ?? '';
    if (/@ts-(?:ignore|expect-error|nocheck)/.test(text)) {
      violations.push({
        file: filePath,
        line: lineNumber,
        rule: 'no-ts-directives',
        message:
          'Avoid @ts-ignore/@ts-expect-error/@ts-nocheck; fix the type or narrow with unknown.',
      });
    }
  }

  function visit(node) {
    const line = lineOf(node);

    if (ts.isVariableDeclarationList(node)) {
      const flags = node.flags;
      const isBlockScoped =
        (flags &
          (ts.NodeFlags.Let |
            ts.NodeFlags.Const |
            ts.NodeFlags.Using |
            ts.NodeFlags.AwaitUsing)) !==
        0;
      if (!isBlockScoped) {
        report(line, 'no-var', 'Use const or let instead of var.');
      }
    }

    if (ts.isVariableStatement(node) && isExported(node)) {
      const isConst = (node.declarationList.flags & ts.NodeFlags.Const) !== 0;
      if (!isConst) {
        report(
          line,
          'no-mutable-exports',
          'Exported variables must be const (do not use export let/var).',
        );
      }
      if (!hasJSDoc(node, sourceFile)) {
        report(line, 'export-docs', 'Document exported declarations with JSDoc.');
      }
    }

    if (
      ts.isVariableStatement(node) &&
      node.parent === sourceFile &&
      node.declarationList.declarations.some((declaration) =>
        declaration.initializer
          ? ts.isArrowFunction(declaration.initializer)
          : false,
      )
    ) {
      for (const declaration of node.declarationList.declarations) {
        if (declaration.initializer && ts.isArrowFunction(declaration.initializer)) {
          report(
            lineOf(declaration),
            'prefer-function-declaration',
            'Use a function declaration for named functions.',
          );
        }
      }
    }

    if (
      (ts.isExportAssignment(node) ||
        hasModifier(node, ts.SyntaxKind.DefaultKeyword)) &&
      !ALLOWED_DEFAULT_EXPORT_FILES.has(basename(filePath))
    ) {
      report(
        line,
        'no-default-export',
        'Do not use default exports; use named exports.',
      );
    }

    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      report(line, 'no-any', 'Use unknown instead of any.');
    }

    if (ts.isBinaryExpression(node)) {
      const operator = node.operatorToken.kind;
      const isLooseEquality =
        operator === ts.SyntaxKind.EqualsEqualsToken ||
        operator === ts.SyntaxKind.ExclamationEqualsToken;
      if (
        isLooseEquality &&
        !isNullLiteral(node.left) &&
        !isNullLiteral(node.right)
      ) {
        report(
          line,
          'no-loose-equality',
          'Use === or !==; == and != are only allowed against null.',
        );
      }
    }

    if (ts.isFunctionExpression(node)) {
      report(
        line,
        'no-function-expression',
        'Do not use function expressions; use arrow functions or declarations.',
      );
    }

    if (
      (ts.isNewExpression(node) || ts.isCallExpression(node)) &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === 'Array' || node.expression.text === 'Object')
    ) {
      report(
        line,
        'no-array-object-constructor',
        'Do not use the Array or Object constructors; use literals.',
      );
    }

    if (
      ts.isSwitchStatement(node) &&
      !node.caseBlock.clauses.some(
        (clause) => clause.kind === ts.SyntaxKind.DefaultClause,
      )
    ) {
      report(
        line,
        'switch-default',
        'Every switch statement must include a default clause.',
      );
    }

    if (
      ts.isEnumDeclaration(node) &&
      hasModifier(node, ts.SyntaxKind.ConstKeyword)
    ) {
      report(line, 'no-const-enum', 'Do not use const enums.');
    }

    if (node.kind === ts.SyntaxKind.PrivateIdentifier) {
      report(
        line,
        'no-private-identifier',
        'Do not use #private identifiers; use TypeScript private members.',
      );
    }

    if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      report(
        line,
        'no-require-import',
        'Do not use require() imports; use ES module imports.',
      );
    }

    if (ts.isDebuggerStatement(node)) {
      report(line, 'no-debugger', 'Remove debugger statements.');
    }

    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'eval'
    ) {
      report(line, 'no-eval', 'Do not use eval.');
    }

    if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'Function'
    ) {
      report(line, 'no-dynamic-code', 'Do not use the Function constructor.');
    }

    if (isSimpleArrayType(node)) {
      report(
        line,
        'simple-array-syntax',
        'Use T[] or readonly T[] instead of Array<T>/ReadonlyArray<T> for simple types.',
      );
    }

    if (
      ts.isStringLiteral(node) &&
      !ts.isJsxAttribute(node.parent) &&
      isDoubleQuotedString(node, sourceFile)
    ) {
      report(
        line,
        'single-quotes',
        'Use single quotes for string literals unless the string contains a single quote.',
      );
    }

    if (ts.isFunctionDeclaration(node) && isExported(node)) {
      if (!node.type) {
        report(
          line,
          'explicit-export-return-type',
          'Exported functions need explicit return types.',
        );
      }
      if (!hasJSDoc(node, sourceFile)) {
        report(line, 'export-docs', 'Document exported declarations with JSDoc.');
      }
    }

    if (ts.isClassDeclaration(node) && isExported(node)) {
      if (!hasJSDoc(node, sourceFile)) {
        report(line, 'export-docs', 'Document exported declarations with JSDoc.');
      }
    }

    if (ts.isInterfaceDeclaration(node) && isExported(node)) {
      if (!hasJSDoc(node, sourceFile)) {
        report(line, 'export-docs', 'Document exported declarations with JSDoc.');
      }
    }

    if (ts.isTypeAliasDeclaration(node) && isExported(node)) {
      if (!hasJSDoc(node, sourceFile)) {
        report(line, 'export-docs', 'Document exported declarations with JSDoc.');
      }
    }

    if (ts.isEnumDeclaration(node) && isExported(node)) {
      if (!hasJSDoc(node, sourceFile)) {
        report(line, 'export-docs', 'Document exported declarations with JSDoc.');
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return violations;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const { totalLines, linesByFile } = collectChanges(options.base);

  if (totalLines <= options.threshold) {
    console.log(
      `presubmit: ${totalLines} changed lines (threshold ${options.threshold}); Google Style check skipped.`,
    );
    return;
  }

  const violations = [];
  for (const [filePath, changedLines] of linesByFile) {
    if (!isTrackedTsFile(filePath)) continue;
    violations.push(...checkFile(filePath, changedLines));
  }

  if (violations.length === 0) {
    console.log(
      `presubmit: ${totalLines} changed lines; Google TypeScript Style consistency check passed.`,
    );
    return;
  }

  violations.sort((a, b) => {
    if (a.file !== b.file) return a.file.localeCompare(b.file);
    return a.line - b.line;
  });

  console.error(
    `presubmit: Google TypeScript Style violations in changed lines (${violations.length}):`,
  );
  for (const violation of violations) {
    console.error(
      `${violation.file}:${violation.line} ${violation.rule}: ${violation.message}`,
    );
  }
  process.exit(1);
}

try {
  main();
} catch (error) {
  console.error(`presubmit: ${error.message}`);
  process.exit(1);
}
