'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}) {
  useEffect(() => {
    console.error('[Learnity GlobalError]', error);
  }, [error]);

  const handleRecover = () => {
    if (typeof retry === 'function') {
      retry();
    } else if (typeof reset === 'function') {
      reset();
    } else {
      window.location.reload();
    }
  };

  return (
    <html lang="fr">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#F2EFE9',
          color: '#141413',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          padding: '24px',
        }}
      >
        <div
          style={{
            maxWidth: '440px',
            width: '100%',
            backgroundColor: '#FAF8F4',
            border: '1px solid #DFDACE',
            borderRadius: '24px',
            padding: '32px',
            textAlign: 'center',
            boxShadow: '0 4px 24px rgba(20, 20, 19, 0.06)',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              backgroundColor: '#FBE9E0',
              color: '#C93B10',
              fontWeight: 800,
              fontSize: '20px',
              marginBottom: '16px',
            }}
          >
            !
          </div>
          <h1 style={{ fontSize: '20px', fontWeight: 800, margin: '0 0 8px' }}>
            Erreur critique de l&apos;application
          </h1>
          <p
            style={{
              fontSize: '14px',
              color: '#66625B',
              lineHeight: 1.6,
              margin: '0 0 20px',
            }}
          >
            Learnity a rencontré un problème inattendu. Clique ci-dessous pour recharger la page.
          </p>
          {error?.digest ? (
            <p
              style={{
                fontSize: '11px',
                fontFamily: 'monospace',
                color: '#66625B',
                margin: '0 0 20px',
              }}
            >
              Réf. : {error.digest}
            </p>
          ) : null}
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleRecover}
              style={{
                backgroundColor: '#FF5218',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '12px',
                padding: '10px 18px',
                fontSize: '14px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Réessayer
            </button>
            <a
              href="/"
              style={{
                backgroundColor: '#FAF8F4',
                color: '#141413',
                border: '1px solid #DFDACE',
                borderRadius: '12px',
                padding: '10px 18px',
                fontSize: '14px',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Retour à l&apos;accueil
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
