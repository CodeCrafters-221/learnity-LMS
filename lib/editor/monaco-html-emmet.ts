'use client';

import type * as MonacoNS from 'monaco-editor';

const HTML_VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

interface HtmlSnippet {
  label: string;
  detail: string;
  insertText: string;
  sortText?: string;
}

const HTML5_BOILERPLATE = [
  '<!DOCTYPE html>',
  '<html lang="fr">',
  '<head>',
  '  <meta charset="UTF-8" />',
  '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
  '  <title>${1:Document}</title>',
  '</head>',
  '<body>',
  '  $0',
  '</body>',
  '</html>',
].join('\n');

const HTML_SNIPPETS: HtmlSnippet[] = [
  {
    label: '!',
    detail: 'Emmet · Structure complète HTML5',
    insertText: HTML5_BOILERPLATE,
    sortText: '0000',
  },
  {
    label: 'html:5',
    detail: 'Emmet · Structure complète HTML5',
    insertText: HTML5_BOILERPLATE,
    sortText: '0001',
  },
  {
    label: 'button',
    detail: 'HTML · <button type="button">...</button>',
    insertText: '<button type="${1:button}">$0</button>',
  },
  {
    label: 'btn',
    detail: 'Emmet · <button type="button">...</button>',
    insertText: '<button type="button">$0</button>',
  },
  {
    label: 'div',
    detail: 'HTML · <div>...</div>',
    insertText: '<div>\n  $0\n</div>',
  },
  {
    label: 'span',
    detail: 'HTML · <span>...</span>',
    insertText: '<span>$0</span>',
  },
  {
    label: 'p',
    detail: 'HTML · <p>...</p>',
    insertText: '<p>$0</p>',
  },
  {
    label: 'h1',
    detail: 'HTML · <h1>...</h1>',
    insertText: '<h1>$0</h1>',
  },
  {
    label: 'h2',
    detail: 'HTML · <h2>...</h2>',
    insertText: '<h2>$0</h2>',
  },
  {
    label: 'h3',
    detail: 'HTML · <h3>...</h3>',
    insertText: '<h3>$0</h3>',
  },
  {
    label: 'a',
    detail: 'HTML · <a href="...">...</a>',
    insertText: '<a href="${1:#}">$0</a>',
  },
  {
    label: 'img',
    detail: 'HTML · <img src="..." alt="..." />',
    insertText: '<img src="${1:}" alt="${2:}" />',
  },
  {
    label: 'form',
    detail: 'HTML · <form>...</form>',
    insertText: '<form action="${1:#}">\n  $0\n</form>',
  },
  {
    label: 'input',
    detail: 'HTML · <input type="..." />',
    insertText: '<input type="${1:text}" placeholder="${2:}" />',
  },
  {
    label: 'label',
    detail: 'HTML · <label for="...">...</label>',
    insertText: '<label for="${1:}">$0</label>',
  },
  {
    label: 'textarea',
    detail: 'HTML · <textarea>...</textarea>',
    insertText: '<textarea name="${1:}" rows="${2:4}">$0</textarea>',
  },
  {
    label: 'select',
    detail: 'HTML · <select>...</select>',
    insertText: '<select name="${1:}">\n  <option value="${2:}">$0</option>\n</select>',
  },
  {
    label: 'ul',
    detail: 'HTML · <ul><li>...</li></ul>',
    insertText: '<ul>\n  <li>$0</li>\n</ul>',
  },
  {
    label: 'ol',
    detail: 'HTML · <ol><li>...</li></ol>',
    insertText: '<ol>\n  <li>$0</li>\n</ol>',
  },
  {
    label: 'li',
    detail: 'HTML · <li>...</li>',
    insertText: '<li>$0</li>',
  },
  {
    label: 'header',
    detail: 'HTML · <header>...</header>',
    insertText: '<header>\n  $0\n</header>',
  },
  {
    label: 'nav',
    detail: 'HTML · <nav>...</nav>',
    insertText: '<nav>\n  $0\n</nav>',
  },
  {
    label: 'main',
    detail: 'HTML · <main>...</main>',
    insertText: '<main>\n  $0\n</main>',
  },
  {
    label: 'section',
    detail: 'HTML · <section>...</section>',
    insertText: '<section>\n  $0\n</section>',
  },
  {
    label: 'article',
    detail: 'HTML · <article>...</article>',
    insertText: '<article>\n  $0\n</article>',
  },
  {
    label: 'aside',
    detail: 'HTML · <aside>...</aside>',
    insertText: '<aside>\n  $0\n</aside>',
  },
  {
    label: 'footer',
    detail: 'HTML · <footer>...</footer>',
    insertText: '<footer>\n  $0\n</footer>',
  },
  {
    label: 'table',
    detail: 'HTML · Structure de tableau',
    insertText:
      '<table>\n  <thead>\n    <tr>\n      <th>${1:Colonne}</th>\n    </tr>\n  </thead>\n  <tbody>\n    <tr>\n      <td>$0</td>\n    </tr>\n  </tbody>\n</table>',
  },
  {
    label: 'link:css',
    detail: 'Emmet · Lien vers style.css',
    insertText: '<link rel="stylesheet" href="${1:style.css}" />',
  },
  {
    label: 'script:src',
    detail: 'Emmet · Script externe JS',
    insertText: '<script src="${1:script.js}"></script>',
  },
  {
    label: 'style',
    detail: 'HTML · <style>...</style>',
    insertText: '<style>\n  $0\n</style>',
  },
  {
    label: 'script',
    detail: 'HTML · <script>...</script>',
    insertText: '<script>\n  $0\n</script>',
  },
];

const registeredHtmlSnippets = new WeakSet<typeof MonacoNS>();

export function registerHtmlEmmetSnippets(monaco: typeof MonacoNS): void {
  if (registeredHtmlSnippets.has(monaco)) return;
  registeredHtmlSnippets.add(monaco);

  monaco.languages.registerCompletionItemProvider('html', {
    triggerCharacters: ['!'],
    provideCompletionItems(model, position) {
      const lineUntilCursor = model.getValueInRange({
        startLineNumber: position.lineNumber,
        startColumn: 1,
        endLineNumber: position.lineNumber,
        endColumn: position.column,
      });

      // Avoid interfering inside class="..." / attribute quotes (Tailwind IntelliSense handles that).
      const inQuotedAttr = /\b[a-zA-Z-]+\s*=\s*(?:"[^"]*|'[^']*)$/.test(
        lineUntilCursor
      );
      if (inQuotedAttr) {
        return { suggestions: [] };
      }

      const tokenMatch = lineUntilCursor.match(/([a-zA-Z][a-zA-Z0-9:-]*|!)$/);
      if (!tokenMatch) {
        return { suggestions: [] };
      }

      const token = tokenMatch[1];
      const startColumn = position.column - token.length;
      const range: MonacoNS.IRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn,
        endColumn: position.column,
      };

      const matching =
        token === '!'
          ? HTML_SNIPPETS.filter((s) => s.label === '!' || s.label === 'html:5')
          : HTML_SNIPPETS;

      return {
        suggestions: matching.map((snippet) => ({
          label: snippet.label,
          kind: monaco.languages.CompletionItemKind.Snippet,
          detail: snippet.detail,
          insertText: snippet.insertText,
          insertTextRules:
            monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          filterText: snippet.label,
          sortText: snippet.sortText ?? `0100_${snippet.label}`,
          range,
        })),
      };
    },
  });
}

/**
 * Automatically inserts the matching closing tag (`</tag>`) when the user
 * types `>` after an HTML opening tag, keeping the cursor between both tags.
 */
export function attachHtmlAutoCloseTags(
  editor: MonacoNS.editor.IStandaloneCodeEditor,
  monaco: typeof MonacoNS
): MonacoNS.IDisposable {
  let isInsertingClosingTag = false;

  return editor.onDidChangeModelContent((event) => {
    if (isInsertingClosingTag) return;
    if (event.isUndoing || event.isRedoing || event.isFlush) return;

    const model = editor.getModel();
    if (!model || model.getLanguageId() !== 'html') return;

    // Only react to a single '>' typed by the user.
    if (event.changes.length !== 1) return;
    const change = event.changes[0];
    if (change.text !== '>') return;

    const targetLine = change.range.startLineNumber;
    const targetColumn = change.range.startColumn + change.text.length;

    const lineBeforeCursor = model.getValueInRange({
      startLineNumber: targetLine,
      startColumn: 1,
      endLineNumber: targetLine,
      endColumn: targetColumn,
    });

    // Skip closing tags (</...>), self-closing tags (<.../>), doctypes/comments (<!...).
    if (lineBeforeCursor.endsWith('/>')) return;
    const tagMatch = lineBeforeCursor.match(
      /<([a-zA-Z][a-zA-Z0-9-]*)(?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?>$/
    );
    if (!tagMatch) return;

    const tagName = tagMatch[1];
    if (HTML_VOID_ELEMENTS.has(tagName.toLowerCase())) return;

    const afterCursor = model.getValueInRange({
      startLineNumber: targetLine,
      startColumn: targetColumn,
      endLineNumber: targetLine,
      endColumn: Math.min(
        model.getLineMaxColumn(targetLine),
        targetColumn + tagName.length + 3
      ),
    });

    // Don't double-insert if the closing tag is already right after the cursor.
    if (afterCursor.toLowerCase().startsWith(`</${tagName.toLowerCase()}>`)) {
      return;
    }

    const closingTag = `</${tagName}>`;

    // Schedule outside the content-change notification to avoid re-entrancy issues.
    queueMicrotask(() => {
      const currentModel = editor.getModel();
      if (!currentModel || currentModel !== model) return;

      isInsertingClosingTag = true;
      try {
        editor.executeEdits(
          'html-auto-close-tag',
          [
            {
              range: new monaco.Range(
                targetLine,
                targetColumn,
                targetLine,
                targetColumn
              ),
              text: closingTag,
              forceMoveMarkers: false,
            },
          ],
          () => [
            new monaco.Selection(
              targetLine,
              targetColumn,
              targetLine,
              targetColumn
            ),
          ]
        );
      } finally {
        isInsertingClosingTag = false;
      }
    });
  });
}
