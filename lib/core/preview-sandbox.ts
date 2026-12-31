import type { WorkspaceFiles } from './lab-types';

/**
 * Generates the inline JS body (intended to run inside an IIFE in a sandboxed
 * `srcDoc` iframe) that intercepts anchor clicks and unhandled form submissions.
 *
 * Why: preview iframes use `sandbox="allow-scripts"` (without `allow-same-origin`).
 * If a student clicks `<a href="https://learnity.sn">`, `<a href="/a-propos">`,
 * `<a href="missing.html">`, or submits a form, allowing default browser navigation
 * loads Learnity inside the opaque-origin sandbox, which immediately throws a
 * `SecurityError` on `localStorage`/history access and renders `app/global-error.tsx`.
 */
export function buildPreviewNavigationGuardBody(options?: {
  hasWorkspaceRouter?: boolean;
  hasConsoleRelay?: boolean;
}): string {
  const hasWorkspaceRouter = Boolean(options?.hasWorkspaceRouter);
  const hasConsoleRelay = Boolean(options?.hasConsoleRelay);

  return `
    function showPreviewNotice(message) {
      try {
        var existing = document.getElementById('__learnity_preview_notice');
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        var box = document.createElement('div');
        box.id = '__learnity_preview_notice';
        box.setAttribute('role', 'status');
        box.style.cssText =
          'position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;' +
          'background:#141413;color:#FAF8F5;border:1px solid #2F2D28;border-radius:10px;' +
          'padding:8px 12px;font:500 12px/1.4 system-ui,-apple-system,sans-serif;' +
          'box-shadow:0 8px 24px rgba(0,0,0,0.22);max-width:420px;margin:0 auto;' +
          'word-break:break-word;';
        box.textContent = message;
        if (document.body) document.body.appendChild(box);
        window.clearTimeout(window.__learnityNoticeTimer);
        window.__learnityNoticeTimer = window.setTimeout(function () {
          if (box.parentNode) box.parentNode.removeChild(box);
        }, 3200);
      } catch (e) {}
    }

    function safeDecodeHash(rawId) {
      try { return decodeURIComponent(rawId); } catch (e) { return rawId; }
    }

    document.addEventListener('click', function (ev) {
      if (ev.defaultPrevented) return;
      var el = ev.target && ev.target.closest ? ev.target.closest('a[href], area[href]') : null;
      if (!el) return;
      var rawHref = (el.getAttribute('href') || '').trim();
      if (!rawHref) {
        ev.preventDefault();
        return;
      }

      // 1. In-page hash anchors (#section or #)
      if (rawHref.charAt(0) === '#') {
        ev.preventDefault();
        var hashId = rawHref.slice(1);
        if (!hashId) {
          if (typeof window.scrollTo === 'function') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
          return;
        }
        var decoded = safeDecodeHash(hashId);
        var targetEl =
          document.getElementById(decoded) ||
          document.querySelector('[name="' + decoded.replace(/"/g, '\\\\"') + '"]');
        if (targetEl && typeof targetEl.scrollIntoView === 'function') {
          targetEl.scrollIntoView({ behavior: 'smooth' });
        } else {
          showPreviewNotice('Ancre introuvable dans cette page : ' + rawHref);
        }
        return;
      }
${
  hasWorkspaceRouter
    ? `
      // 2. Multi-page HTML navigation within the student workspace
      var targetHtml = resolveHtmlLink(rawHref);
      if (targetHtml) {
        ev.preventDefault();
        window.parent.postMessage({ channel: channel, type: 'navigate', path: targetHtml }, '*');
        return;
      }
`
    : ''
}
      // 3. Block all other navigations so the sandboxed iframe never leaves the preview
      ev.preventDefault();
      if (/^javascript:/i.test(rawHref)) {
        return;
      }
      if (/^(https?:|\\/\\/)/i.test(rawHref)) {
        var displayUrl = rawHref.indexOf('//') === 0 ? 'https:' + rawHref : rawHref;
        showPreviewNotice('Lien externe bloqué dans l’aperçu : ' + displayUrl);
        ${hasConsoleRelay ? "send('log', ['[Aperçu] Lien externe intercepté : ' + displayUrl]);" : ''}
        return;
      }
      if (/^(mailto:|tel:)/i.test(rawHref)) {
        showPreviewNotice('Lien intercepté dans l’aperçu : ' + rawHref);
        return;
      }
      showPreviewNotice(
        ${
          hasWorkspaceRouter
            ? "'Page introuvable dans le projet : ' + rawHref"
            : "'Navigation bloquée dans l’aperçu : ' + rawHref"
        }
      );
      ${
        hasConsoleRelay
          ? "send('warn', ['[Aperçu] Navigation bloquée vers « ' + rawHref + ' » (fichier absent du projet).']);"
          : ''
      }
    });

    document.addEventListener('submit', function (ev) {
      if (ev.defaultPrevented) return;
      ev.preventDefault();
      showPreviewNotice('Soumission de formulaire interceptée dans l’aperçu.');
      ${
        hasConsoleRelay
          ? "send('log', ['[Aperçu] Soumission de formulaire interceptée (ajoute event.preventDefault() en JS pour la gérer).']);"
          : ''
      }
    });
  `;
}

/**
 * Builds a single-file sandboxed HTML `srcDoc` for PracticeStudio, LabAuthoringStudio,
 * and Portfolio live previews with CSP + navigation/form guard.
 */
export function buildSandboxedSrcDoc(
  files: WorkspaceFiles,
  transpiledJs?: string
): string {
  const safeJs = (transpiledJs ?? files.js ?? '').replace(
    /<\/script>/gi,
    '<\\/script>'
  );
  const safeCss = (files.css ?? '').replace(/<\/style>/gi, '<\\/style>');
  const safeHtml = files.html ?? '';
  const navGuard = buildPreviewNavigationGuardBody({
    hasWorkspaceRouter: false,
    hasConsoleRelay: false,
  });

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;" />
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #141413; }
    ${safeCss}
  </style>
</head>
<body>
  ${safeHtml}
  <script>
    (function () {
      ${navGuard}
      try {
        ${safeJs}
      } catch (err) {
        var box = document.createElement('pre');
        box.style.color = '#B91C1C';
        box.style.background = '#FEF2F2';
        box.style.padding = '8px 12px';
        box.style.borderRadius = '8px';
        box.style.fontSize = '12px';
        box.textContent = 'Erreur aperçu : ' + (err && err.message ? err.message : String(err));
        document.body.appendChild(box);
      }
    })();
  </script>
</body>
</html>`;
}
