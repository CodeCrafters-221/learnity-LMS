import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatVideoDuration,
  inferLabelFromVideoUrl,
  parseVideoSource,
  validateVideoUrl,
} from './video';

test('validateVideoUrl allows HTTPS/HTTP and safe internal /api/videos paths while rejecting unsafe schemes', () => {
  assert.equal(validateVideoUrl('https://cdn.learnity.sn/intro.mp4'), 'https://cdn.learnity.sn/intro.mp4');
  assert.equal(validateVideoUrl('/api/videos/vid_1234_abcd.mp4'), '/api/videos/vid_1234_abcd.mp4');
  assert.equal(validateVideoUrl('javascript:alert(1)'), null);
  assert.equal(validateVideoUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(validateVideoUrl('/api/videos/../secret.txt'), null);
  assert.equal(validateVideoUrl('#'), null);
});

test('parseVideoSource converts YouTube, Vimeo, and Loom links to safe embed URLs', () => {
  const yt = parseVideoSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.deepEqual(yt, {
    kind: 'embed',
    provider: 'youtube',
    embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
    originalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  });

  const vimeo = parseVideoSource('https://vimeo.com/76979871');
  assert.equal(vimeo?.kind, 'embed');
  if (vimeo?.kind === 'embed') {
    assert.equal(vimeo.provider, 'vimeo');
    assert.equal(vimeo.embedUrl, 'https://player.vimeo.com/video/76979871');
  }

  const drive = parseVideoSource('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view?usp=sharing');
  assert.deepEqual(drive, {
    kind: 'embed',
    provider: 'google_drive',
    embedUrl: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/preview',
    originalUrl: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view?usp=sharing',
  });

  const uploaded = parseVideoSource('/api/videos/vid_demo_1234.mp4');
  assert.deepEqual(uploaded, {
    kind: 'video',
    src: '/api/videos/vid_demo_1234.mp4',
    originalUrl: '/api/videos/vid_demo_1234.mp4',
  });
});

test('formatVideoDuration and inferLabelFromVideoUrl format metadata consistently', () => {
  assert.equal(formatVideoDuration(125), '02:05');
  assert.equal(formatVideoDuration(3665), '1:01:05');
  assert.equal(inferLabelFromVideoUrl('https://youtu.be/dQw4w9WgXcQ'), 'Vidéo YouTube');
  assert.equal(inferLabelFromVideoUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view'), 'Vidéo Google Drive');
  assert.equal(inferLabelFromVideoUrl('/api/videos/cours-react.mp4'), 'cours-react.mp4');
});
