'use client';

import Link from 'next/link';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { Separator } from '@/components/ui/separator';

const FALLBACK_DOMAINS = [
  'Développement web',
  'Développement mobile',
  'IA',
];

export function Footer() {
  const liveCategories = useQuery(api.categories.list, {});
  const domainLinks =
    liveCategories && liveCategories.length > 0
      ? liveCategories.slice(0, 5).map((cat) => cat.domain)
      : FALLBACK_DOMAINS;

  return (
    <footer className="bg-[#141413] text-white mt-16">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-14 pb-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12">
          <div className="md:col-span-5 space-y-4">
            <BrandLogo theme="dark" />
            <p className="text-sm text-[#9C978F] max-w-xs">
              Apprendre ensemble. Grandir pour toujours.
            </p>
          </div>

          <div className="md:col-span-2 space-y-3">
            <h3 className="text-xs font-bold text-white tracking-wide">Apprendre</h3>
            <ul className="space-y-2.5 text-sm text-[#9C978F]">
              {domainLinks.map((domain) => (
                <li key={domain}>
                  <Link
                    href={`/formations?domaine=${encodeURIComponent(domain)}`}
                    className="hover:text-white transition-colors"
                  >
                    {domain}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/renforcement" className="hover:text-white transition-colors">
                  Renforcement UNCHK
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2 space-y-3">
            <h3 className="text-xs font-bold text-white tracking-wide">Learnity</h3>
            <ul className="space-y-2.5 text-sm text-[#9C978F]">
              <li>
                <Link href="/a-propos" className="hover:text-white transition-colors">
                  À propos
                </Link>
              </li>
              <li>
                <Link href="/blog" className="hover:text-white transition-colors">
                  Blog
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-white transition-colors">
                  Contact
                </Link>
              </li>
              {/* <li>
                <Link href="/admin" className="hover:text-white transition-colors">
                  Espace équipe
                </Link>
              </li> */}
            </ul>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-bold text-white tracking-wide">Légal</h3>
            <ul className="space-y-2.5 text-sm text-[#9C978F]">
              <li>
                <Link href="/cgu" className="hover:text-white transition-colors">
                  CGU
                </Link>
              </li>
              <li>
                <Link href="/confidentialite" className="hover:text-white transition-colors">
                  Confidentialité
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <Separator className="bg-[#262522]" />

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#9C978F]">
          <p>© 2026 Learnity · Dakar, Sénégal</p>
          <p>Paiement : Wave · Orange Money · Visa</p>
        </div>
      </div>
    </footer>
  );
}
