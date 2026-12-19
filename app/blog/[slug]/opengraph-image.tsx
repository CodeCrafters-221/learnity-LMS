import { ImageResponse } from 'next/og';
import { getBlogSeoData } from '@/lib/seo/server';

export const alt = 'Article Blog Learnity';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function BlogOpenGraphImage({ params }: Props) {
  const { slug } = await params;
  const post = await getBlogSeoData(slug);

  const title = post?.title ?? 'Blog Learnity — Guides tech & code';
  const excerpt =
    post?.excerpt ??
    'Articles pratiques, astuces de code et conseils pour progresser en développement.';
  const category = post?.category ?? 'Blog';
  const readTime = post?.readTime ?? 'Lecture rapide';
  const author = post?.authorName ?? 'Équipe Learnity';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#FAF8F5',
          color: '#141413',
          padding: '60px 68px',
          fontFamily: 'sans-serif',
          borderTop: '14px solid #FF5218',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '12px',
                backgroundColor: '#141413',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '24px',
                fontWeight: 800,
                color: '#FAF8F5',
              }}
            >
              L
            </div>
            <span style={{ fontSize: '26px', fontWeight: 800 }}>
              Learnity · Blog
            </span>
          </div>

          <div
            style={{
              padding: '8px 18px',
              borderRadius: '999px',
              backgroundColor: '#FCE068',
              color: '#141413',
              fontSize: '18px',
              fontWeight: 800,
            }}
          >
            {category}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
            maxWidth: '1020px',
          }}
        >
          <div
            style={{
              fontSize: title.length > 52 ? '44px' : '54px',
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: '-0.03em',
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: '23px',
              lineHeight: 1.45,
              color: '#5C5953',
            }}
          >
            {excerpt.length > 145 ? `${excerpt.slice(0, 144)}…` : excerpt}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid #E8E5DE',
            paddingTop: '22px',
            fontSize: '20px',
            color: '#6E6B65',
            fontWeight: 600,
          }}
        >
          <span>Par {author}</span>
          <span style={{ color: '#FF5218', fontWeight: 800 }}>{readTime}</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
