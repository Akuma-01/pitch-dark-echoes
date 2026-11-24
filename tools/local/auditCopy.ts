import ts from 'typescript';

// Inspect decoded literals, including the static portions of formatted messages.
export function auditCopy(source: string): void {
  const file = ts.createSourceFile(
    'copy.ts',
    source,
    ts.ScriptTarget.Latest,
    true
  );
  const banned =
    /\b(?:welcome|lorem|todo)\b|!{2,}|\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/iu;
  function visit(node: ts.Node) {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isTemplateHead(node)
    ) {
      const match = banned.exec(node.text);
      if (match) {
        const { line } = file.getLineAndCharacterOfPosition(
          node.getStart(file)
        );
        throw new Error(
          `src/shared/copy.ts:${line + 1}: disallowed UI copy "${match[0]}"`
        );
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
}
