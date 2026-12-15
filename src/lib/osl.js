
const KEYWORDS = [
  "as",
  "break",
  "case",
  "catch",
  "class",
  "continue",
  "default",
  "def",
  "defer",
  "each",
  "else",
  "endef",
  "enum",
  "for",
  "if",
  "import",
  "in",
  "is",
  "local",
  "loop",
  "mainloop",
  "match",
  "of",
  "return",
  "struct",
  "switch",
  "try",
  "type",
  "until",
  "wait",
  "while",
];

const TYPES = [
  "array",
  "auto",
  "boolean",
  "byte",
  "canvas",
  "char",
  "int",
  "int8",
  "int16",
  "int32",
  "int64",
  "map",
  "number",
  "number32",
  "number64",
  "object",
  "option",
  "promise",
  "regex",
  "result",
  "set",
  "string",
  "thread",
  "unknown",
  "void",
  "xml",
];

const LITERALS = ["true", "false", "null", "nil"];

const osl = (hljs) => {
  const interpolation = {
    className: "subst",
    begin: /\$\{/,
    end: /\}/,
    keywords: {
      keyword: KEYWORDS,
      type: TYPES,
      literal: LITERALS,
    },
  };

  return {
    name: "OSL",
    aliases: ["origin-script-language"],
    unicodeRegex: true,
    keywords: {
      $pattern: "[\\p{L}_][\\p{L}\\p{N}_]*",
      keyword: KEYWORDS,
      type: TYPES,
      literal: LITERALS,
      built_in: ["log", "random", "typeof", "self", "this"],
    },
    contains: [
      hljs.C_LINE_COMMENT_MODE,
      hljs.C_BLOCK_COMMENT_MODE,
      {
        className: "meta",
        begin: /^\s*\/@line\s+\d+/,
      },
      {
        className: "regexp",
        begin: /\$`/,
        end: /`[gimsuy]*/,
        contains: [hljs.BACKSLASH_ESCAPE],
      },
      {
        className: "string",
        begin: /`/,
        end: /`/,
        contains: [hljs.BACKSLASH_ESCAPE, interpolation],
      },
      hljs.QUOTE_STRING_MODE,
      hljs.APOS_STRING_MODE,
      {
        className: "number",
        relevance: 0,
        variants: [
          { begin: /\b0[xX][0-9a-fA-F](?:_?[0-9a-fA-F])*\b/ },
          { begin: /\b0[bB][01](?:_?[01])*\b/ },
          { begin: /\b(?:\d(?:_?\d)*)?(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d(?:_?\d)*)\b/ },
          { begin: /\b\d(?:_?\d)*(?:\.\d(?:_?\d)*)?\b/ },
        ],
      },
      {
        className: "title.function.invoke",
        begin: /\b(?!(?:def|if|for|while|until|loop|switch|match|catch)\b)[\p{L}_][\p{L}\p{N}_]*(?=\()/u,
        relevance: 0,
      },
      {
        className: "property",
        begin: /(?<=\.)[\p{L}_][\p{L}\p{N}_]*/u,
        relevance: 0,
      },
      {
        className: "operator",
        begin:
          /\.{3}|\?->|>>>=|\^\^=|\?\?=|=\?\?|===|!==|>>>|<<=|>>=|\+\+|--|\?\?|->|\|>|==|!=|!>|!<|<=|>=|<<|>>|\^\^|\+=|-=|\*=|\/=|%=|\^=|\|=|&=|\b(?:and|or|nor|xor|xnor|nand|to|catch|in|of|is)\b|[+*/%^|&!?~<>=-]/,
        relevance: 0,
      },
    ],
  };
};

export default osl;
