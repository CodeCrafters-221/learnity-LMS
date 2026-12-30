export interface UploadedResourceMeta {
  storedFileName: string;
  fileUrl: string;
  fileName: string;
  sizeLabel: string;
  sizeBytes: number;
}

export interface StoredPdfEntry {
  fileUrl: string;
  title: string;
  fileName: string;
  size: string;
  courseTitle: string;
  courseId: string;
  isConvex: boolean;
}

export interface ManualChapterDraft {
  id: string;
  code: string;
  title: string;
  description: string;
  duration: string;
  contentMarkdown: string;
  illustrationUrl: string;
  illustrationCaption: string;
  hasAtelier: boolean;
  atelierTitle: string;
  atelierContent: string;
  hasAuditIa: boolean;
  auditPrompt: string;
  auditHint: string;
  auditSolution: string;
}

export function createEmptyChapter(index: number): ManualChapterDraft {
  return {
    id: `mch_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    code: `CH${index}`,
    title: '',
    description: '',
    duration: '12 min',
    contentMarkdown: '',
    illustrationUrl: '',
    illustrationCaption: '',
    hasAtelier: false,
    atelierTitle: '',
    atelierContent: '',
    hasAuditIa: false,
    auditPrompt: '',
    auditHint: '',
    auditSolution: '',
  };
}

export function compressImageToDataUrl(
  file: File,
  maxWidth = 1280,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Impossible de lire l'image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format image non supporté.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
