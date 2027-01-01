'use client';

import Link from 'next/link';
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface AuthFieldErrors {
  name?: string;
  email?: string;
  password?: string;
  terms?: string;
}

interface PasswordMetrics {
  score: 0 | 1 | 2 | 3;
  label: string;
}

interface AuthCredentialsStepProps {
  mode: 'register' | 'login';
  name: string;
  email: string;
  password: string;
  showPassword: boolean;
  detectedUnchk?: boolean;
  acceptTerms?: boolean;
  fieldErrors: AuthFieldErrors;
  passwordMetrics: PasswordMetrics;
  onNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onToggleShowPassword: () => void;
  onAcceptTermsChange?: (checked: boolean) => void;
}

export function AuthCredentialsStep({
  mode,
  name,
  email,
  password,
  showPassword,
  detectedUnchk = false,
  acceptTerms = false,
  fieldErrors,
  passwordMetrics,
  onNameChange,
  onEmailChange,
  onPasswordChange,
  onToggleShowPassword,
  onAcceptTermsChange,
}: AuthCredentialsStepProps) {
  return (
    <div className="space-y-4">
      {mode === 'register' && (
        <div className="space-y-1.5">
          <Label htmlFor="auth-name" className="text-xs font-semibold text-foreground">
            Prénom et nom
          </Label>
          <div className="relative">
            <UserIcon
              className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <Input
              id="auth-name"
              type="text"
              required
              autoComplete="name"
              value={name}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'auth-name-error' : undefined}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Aminata Diallo"
              className="h-11 pl-10 pr-3.5 rounded-xl bg-white border-input text-sm"
            />
          </div>
          {fieldErrors.name && (
            <p
              id="auth-name-error"
              className="flex items-center gap-1.5 text-xs font-medium text-[#D9383A]"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{fieldErrors.name}</span>
            </p>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="auth-email" className="text-xs font-semibold text-foreground">
          Adresse e-mail
        </Label>
        <div className="relative">
          <Mail
            className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <Input
            id="auth-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={
              fieldErrors.email
                ? 'auth-email-error'
                : mode === 'register' && detectedUnchk
                  ? 'auth-email-unchk-badge'
                  : undefined
            }
            onChange={(e) => onEmailChange(e.target.value)}
            placeholder="aminata@exemple.com"
            className="h-11 pl-10 pr-3.5 rounded-xl bg-white border-input text-sm"
          />
        </div>
        {fieldErrors.email && (
          <p
            id="auth-email-error"
            className="flex items-center gap-1.5 text-xs font-medium text-[#D9383A]"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{fieldErrors.email}</span>
          </p>
        )}
        {mode === 'register' && detectedUnchk && (
          <div
            id="auth-email-unchk-badge"
            role="status"
            className="flex items-start gap-2.5 rounded-xl bg-[#EAF7EF] border border-[#C9EBD5] px-3 py-2.5 text-xs text-[#15803D]"
          >
            <GraduationCap className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-bold leading-snug">Compte étudiant UNCHK détecté</p>
              <p className="text-[11px] leading-snug opacity-90">
                Confirme ton e-mail @unchk.edu.sn après l&apos;inscription pour activer ton
                espace Renforcement UNCHK.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="auth-password" className="text-xs font-semibold text-foreground">
            Mot de passe
          </Label>
          {mode === 'login' && (
            <Link
              href="/mot-de-passe"
              className="text-xs font-semibold text-[#D94312] hover:underline whitespace-nowrap"
            >
              Mot de passe oublié ?
            </Link>
          )}
        </div>
        <div className="relative">
          <Lock
            className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <Input
            id="auth-password"
            type={showPassword ? 'text' : 'password'}
            required
            minLength={mode === 'register' ? 8 : 4}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            value={password}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={
              fieldErrors.password
                ? 'auth-password-error'
                : mode === 'register'
                  ? 'auth-password-strength'
                  : undefined
            }
            onChange={(e) => onPasswordChange(e.target.value)}
            placeholder={mode === 'register' ? '8 caractères minimum' : 'Ton mot de passe'}
            className="h-11 pl-10 pr-11 rounded-xl bg-white border-input text-sm"
          />
          <button
            type="button"
            onClick={onToggleShowPassword}
            aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218]"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>

        {fieldErrors.password && (
          <p
            id="auth-password-error"
            className="flex items-center gap-1.5 text-xs font-medium text-[#D9383A]"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{fieldErrors.password}</span>
          </p>
        )}

        {mode === 'register' && (
          <div id="auth-password-strength" className="pt-1 space-y-2">
            <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
              <div
                className={`h-1 rounded-full transition-colors ${
                  passwordMetrics.score === 0
                    ? 'bg-secondary'
                    : passwordMetrics.score === 1
                      ? 'bg-[#D9383A]'
                      : passwordMetrics.score === 2
                        ? 'bg-[#FF5218]'
                        : 'bg-[#1D9A56]'
                }`}
              />
              <div
                className={`h-1 rounded-full transition-colors ${
                  passwordMetrics.score >= 2
                    ? passwordMetrics.score === 3
                      ? 'bg-[#1D9A56]'
                      : 'bg-[#FF5218]'
                    : 'bg-secondary'
                }`}
              />
              <div
                className={`h-1 rounded-full transition-colors ${
                  passwordMetrics.score === 3 ? 'bg-[#1D9A56]' : 'bg-secondary'
                }`}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  passwordMetrics.score === 3
                    ? 'text-[#1D9A56]'
                    : passwordMetrics.score === 1
                      ? 'text-[#D9383A]'
                      : 'text-[#5C5953]'
                }`}
              >
                {passwordMetrics.score === 3 ? (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                ) : passwordMetrics.score === 2 ? (
                  <Check className="w-3.5 h-3.5 shrink-0 text-[#1D9A56]" />
                ) : passwordMetrics.score === 1 ? (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                ) : null}
                <span>{passwordMetrics.label}</span>
              </span>

              <span className="text-muted-foreground tabular-nums">
                {password.length}/8+ caractères
              </span>
            </div>
          </div>
        )}
      </div>

      {mode === 'register' && onAcceptTermsChange && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-start gap-2.5 text-xs text-[#5C5953]">
            <Checkbox
              id="auth-terms"
              checked={acceptTerms}
              aria-invalid={Boolean(fieldErrors.terms)}
              onCheckedChange={(checked) => onAcceptTermsChange(Boolean(checked))}
              className="mt-0.5 cursor-pointer"
            />
            <Label
              htmlFor="auth-terms"
              className="text-xs font-normal text-[#5C5953] leading-relaxed cursor-pointer block"
            >
              J&apos;accepte les{' '}
              <Link
                href="/cgu"
                className="text-[#D94312] font-medium underline underline-offset-2"
              >
                conditions d&apos;utilisation
              </Link>{' '}
              et la{' '}
              <Link
                href="/confidentialite"
                className="text-[#D94312] font-medium underline underline-offset-2"
              >
                politique de confidentialité
              </Link>
              .
            </Label>
          </div>
          {fieldErrors.terms && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-[#D9383A]">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{fieldErrors.terms}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
