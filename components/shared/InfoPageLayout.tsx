import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';

const INFO_TABS = [
  { href: '/a-propos', label: 'À propos', key: 'apropos' },
  { href: '/contact', label: 'Contact', key: 'contact' },
  { href: '/cgu', label: 'CGU', key: 'cgu' },
  { href: '/confidentialite', label: 'Confidentialité', key: 'confidentialite' },
];

export function InfoPageLayout({
  activeKey,
  children,
}: {
  activeKey: 'apropos' | 'contact' | 'cgu' | 'confidentialite';
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 max-w-[920px] w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-muted">
          {INFO_TABS.map((t) => {
            const active = activeKey === t.key;
            return (
              <Button
                key={t.key}
                nativeButton={false}
                variant={active ? 'secondary' : 'ghost'}
                size="sm"
                render={<Link href={t.href} />}
                className={`h-8 px-4 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  active
                    ? 'bg-white text-foreground shadow-xs hover:bg-white'
                    : 'text-muted-foreground hover:text-foreground hover:bg-transparent'
                }`}
              >
                {t.label}
              </Button>
            );
          })}
        </div>
        {children}
      </main>
      <Footer />
    </div>
  );
}
