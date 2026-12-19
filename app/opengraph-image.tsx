import { ImageResponse } from 'next/og';
import {
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
  DEFAULT_SITE_TITLE,
} from '@/lib/seo/config';

export const alt = DEFAULT_SITE_TITLE;
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#141413',
          color: '#FAF8F5',
          padding: '64px 72px',
          position: 'relative',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              backgroundColor: '#FF5218',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '28px',
              fontWeight: 800,
              color: '#141413',
            }}
          >
            L
          </div>
          <span
            style={{
              fontSize: '30px',
              fontWeight: 800,
              letterSpacing: '-0.02em',
            }}
          >
            {DEFAULT_SITE_NAME}
          </span>
          <div
            style={{
              marginLeft: '16px',
              padding: '6px 14px',
              borderRadius: '999px',
              backgroundColor: '#262522',
              color: '#FCE068',
              fontSize: '16px',
              fontWeight: 700,
            }}
          >
            Formations Tech & Renforcement UNCHK
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            maxWidth: '980px',
          }}
        >
          <div
            style={{
              fontSize: '60px',
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
            }}
          >
            Le déclic qui lance ta carrière tech.
          </div>
          <div
            style={{
              fontSize: '24px',
              lineHeight: 1.45,
              color: '#B8B3AA',
            }}
          >
            {DEFAULT_SITE_DESCRIPTION}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid #2E2C28',
            paddingTop: '24px',
            fontSize: '20px',
            color: '#D8D4CC',
          }}
        >
          <div style={{ display: 'flex', gap: '28px' }}>
            <span>3 leçons gratuites par cours</span>
            <span>•</span>
            <span>Quiz & Projets guidés</span>
            <span>•</span>
            <span>Wave · Orange Money · Visa</span>
          </div>
          <div
            style={{
              width: '96px',
              height: '12px',
              borderRadius: '999px',
              backgroundColor: '#FF5218',
            }}
          />
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
