import type TreeSitter from "web-tree-sitter";

export interface CodeSymbol {
  name: string;
  kind: "function" | "class" | "method" | "type" | "variable" | "interface";
  line: number;
  endLine: number;
  children?: CodeSymbol[];
}

// Node types that represent symbol definitions per language
const SYMBOL_QUERIES: Record<string, string[]> = {
  typescript: ["function_declaration", "class_declaration", "interface_declaration", "type_alias_declaration", "method_definition", "lexical_declaration"],
  javascript: ["function_declaration", "class_declaration", "method_definition", "lexical_declaration"],
  python: ["function_definition", "class_definition"],
  go: ["function_declaration", "method_declaration", "type_declaration"],
  rust: ["function_item", "struct_item", "enum_item", "impl_item", "trait_item"],
  java: ["class_declaration", "method_declaration", "interface_declaration"],
  c: ["function_definition", "struct_specifier", "enum_specifier"],
};

function getSymbolName(node: TreeSitter.SyntaxNode): string | null {
  // Try common child field names for the symbol's name
  for (const fieldName of ["name", "declarator"]) {
    const nameNode = node.childForFieldName(fieldName);
    if (nameNode) {
      // For declarators, dig deeper
      if (nameNode.type === "variable_declarator" || nameNode.type === "function_declarator") {
        const inner = nameNode.childForFieldName("name");
        return inner?.text || nameNode.text;
      }
      return nameNode.text;
    }
  }
  return null;
}

function getSymbolKind(nodeType: string): CodeSymbol["kind"] {
  if (nodeType.includes("class")) return "class";
  if (nodeType.includes("interface")) return "interface";
  if (nodeType.includes("type") || nodeType.includes("alias")) return "type";
  if (nodeType.includes("method")) return "method";
  if (nodeType.includes("function") || nodeType.includes("func")) return "function";
  if (nodeType.includes("struct") || nodeType.includes("enum") || nodeType.includes("trait") || nodeType.includes("impl")) return "class";
  return "variable";
}

export function extractSymbols(tree: TreeSitter.Tree, language: string): CodeSymbol[] {
  const symbolTypes = SYMBOL_QUERIES[language] || [];
  const symbols: CodeSymbol[] = [];

  function walk(node: TreeSitter.SyntaxNode) {
    if (symbolTypes.includes(node.type)) {
      const name = getSymbolName(node);
      if (name) {
        symbols.push({
          name,
          kind: getSymbolKind(node.type),
          line: node.startPosition.row + 1,
          endLine: node.endPosition.row + 1,
        });
      }
    }
    for (let i = 0; i < node.childCount; i++) {
      walk(node.child(i)!);
    }
  }

  walk(tree.rootNode);
  return symbols;
}
