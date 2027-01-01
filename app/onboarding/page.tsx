import type { Metadata } from 'next';
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';

export const metadata: Metadata = {
  title: 'Personnalise ton parcours — Learnity',
  description:
    'Choisis tes technologies, ton niveau et ton objectif pour générer ton Parcours IA Learnity.',
  robots: { index: false, follow: false },
};

export default function OnboardingPage() {
  return <OnboardingWizard />;
}
