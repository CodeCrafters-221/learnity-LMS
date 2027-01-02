import { ImageResponse } from 'next/og';
import { getCourseSeoData } from '@/lib/seo/server';

export const alt = 'Formation Learnity';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function CourseOpenGraphImage({ params }: Props) {
  const { slug } = await params;
  const rawCourse = await getCourseSeoData(slug);
  const course =
    rawCourse && rawCourse.kind !== 'reinforcement' ? rawCourse : null;

  const title = course?.title ?? 'Formation Tech sur Learnity';
  const subtitle =
    course?.subtitle ??
    'Des cours clairs en vidéo et en texte, des quiz corrigés et des projets concrets.';
  const tech = course?.technology ?? 'Formation';
  const level = course?.level ?? 'Tous niveaux';
  const metaLine = course
    ? `${course.lessonCount} leçons · ${course.quizCount} quiz · ${course.totalDuration}`
    : '3 leçons gratuites · Learnity';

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
          padding: '60px 68px',
          fontFamily: 'sans-serif',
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
                backgroundColor: '#FF5218',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '24px',
                fontWeight: 800,
                color: '#141413',
              }}
            >
              L
            </div>
            <span style={{ fontSize: '26px', fontWeight: 800 }}>Learnity</span>
          </div>

          <div style={{ display: 'flex', gap: '12px' }}>
            <div
              style={{
                padding: '8px 16px',
                borderRadius: '10px',
                backgroundColor: '#FF5218',
                color: '#FFFFFF',
                fontSize: '18px',
                fontWeight: 800,
                textTransform: 'uppercase',
              }}
            >
              {tech}
            </div>
            <div
              style={{
                padding: '8px 16px',
                borderRadius: '10px',
                backgroundColor: '#262522',
                color: '#D8D4CC',
                fontSize: '18px',
                fontWeight: 700,
              }}
            >
              {level}
            </div>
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
              fontSize: title.length > 48 ? '46px' : '56px',
              fontWeight: 800,
              lineHeight: 1.1,
              letterSpacing: '-0.03em',
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: '23px',
              lineHeight: 1.45,
              color: '#B8B3AA',
            }}
          >
            {subtitle.length > 140 ? `${subtitle.slice(0, 139)}…` : subtitle}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid #2E2C28',
            paddingTop: '22px',
            fontSize: '20px',
            color: '#FCE068',
            fontWeight: 700,
          }}
        >
          <span>{metaLine}</span>
          <span style={{ color: '#D8D4CC', fontWeight: 600 }}>
            3 leçons gratuites
          </span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
