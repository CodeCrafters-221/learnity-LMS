/**
 * Transactional email helper powered by Brevo REST API v3.
 * Uses only standard `fetch` so it runs cleanly in both the Convex runtime
 * (Better Auth HTTP actions) and Next.js server routes.
 */

const BREVO_SMTP_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export interface BrevoEmailPayload {
  toEmail: string;
  toName?: string;
  replyTo?: { email: string; name?: string };
  subject: string;
  htmlContent: string;
  textContent: string;
}

export interface BrevoSendResult {
  ok: boolean;
  messageId?: string;
  skipped?: boolean;
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBaseSiteUrl(): string {
  // NEXT_PUBLIC_SITE_URL first: it is the public origin actually serving the
  // site (and its /email assets). SITE_URL may point to localhost in dev
  // deployments, which would produce broken links/logos in received e-mails.
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.SITE_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    'https://learnity-lms.vercel.app';
  return raw.replace(/\/+$/, '');
}

/** Public URL of the Learnity symbol used in e-mail headers (PNG: e-mail clients do not render SVG reliably). */
function getEmailLogoUrl(): string {
  return `${getBaseSiteUrl()}/email/learnity-logo.png`;
}

function renderLearnityEmailLayout(params: {
  subject: string;
  heading: string;
  greetingName?: string;
  paragraphsHtml: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  highlightHtml?: string;
  footerNote?: string;
  preheader?: string;
}): string {
  const safeName = escapeHtml(params.greetingName?.trim() || 'Apprenant');
  const safeHeading = escapeHtml(params.heading);
  const safeSubject = escapeHtml(params.subject);
  const paragraphs = params.paragraphsHtml
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B4843;">${p}</p>`
    )
    .join('\n                ');

  const highlightBlock = params.highlightHtml
    ? `<div style="margin:0 0 24px;padding:16px 18px;border-radius:14px;background-color:#FAF8F5;border:1px solid #E8E5DE;">${params.highlightHtml}</div>`
    : '';

  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                  <tr>
                    <td style="border-radius:12px;background-color:#FF5218;">
                      <a href="${escapeHtml(params.ctaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 24px;font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px;">
                        ${escapeHtml(params.ctaLabel)}
                      </a>
                    </td>
                  </tr>
                </table>`
      : '';

  const footerBlock = params.footerNote
    ? `<div style="border-top:1px solid #E8E5DE;padding-top:16px;">
                  <p style="margin:0;font-size:12px;line-height:1.5;color:#6E6B65;">${params.footerNote}</p>
                </div>`
    : '';

  const baseUrl = getBaseSiteUrl();
  const preheaderText = escapeHtml(params.preheader?.trim() || params.subject);
  const baseLabel = baseUrl.replace(/^https?:\/\//, '');
  const footerLinksBlock = `<p style="margin:12px 0 0;font-size:11px;line-height:1.5;">
                  <a href="${baseUrl}" target="_blank" rel="noopener noreferrer" style="color:#D94312;text-decoration:underline;">${escapeHtml(baseLabel)}</a>
                  <span style="color:#BDB8AF;"> &middot; </span>
                  <a href="${baseUrl}/formations" target="_blank" rel="noopener noreferrer" style="color:#D94312;text-decoration:underline;">Voir les formations</a>
                  <span style="color:#BDB8AF;"> &middot; </span>
                  <a href="${baseUrl}/contact" target="_blank" rel="noopener noreferrer" style="color:#D94312;text-decoration:underline;">Nous contacter</a>
                </p>`;

  return `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeSubject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#FAF8F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141413;">
    <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${preheaderText}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF8F5;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E8E5DE;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="background-color:#141413;padding:18px 28px;">
                <!--[if mso]><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="padding-right:12px;" valign="middle"><![endif]-->
                <a href="${baseUrl}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
                  <img src="${getEmailLogoUrl()}" width="40" height="40" alt="Learnity" style="display:inline-block;vertical-align:middle;border:0;width:40px;height:40px;" />
                </a>
                <!--[if mso]></td><td valign="middle"><![endif]-->
                <span style="display:inline-block;vertical-align:middle;margin-left:12px;font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#FFFFFF;">
                  learnity
                </span>
                <!--[if mso]></td></tr></table><![endif]-->
              </td>
            </tr>
            <tr>
              <td style="padding:32px 28px;">
                <h1 style="margin:0 0 12px;font-size:22px;font-weight:800;line-height:1.25;color:#141413;">
                  ${safeHeading}
                </h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B4843;">
                  Bonjour <strong>${safeName}</strong>,
                </p>
                ${paragraphs}
                ${highlightBlock}
                ${ctaBlock}
                ${footerBlock}
              </td>
            </tr>
            <tr>
              <td style="background-color:#F5F2EC;padding:16px 28px;text-align:center;">
                <p style="margin:0;font-size:11px;color:#6E6B65;">
                  &copy; ${new Date().getFullYear()} Learnity &mdash; Apprendre le développement web &amp; mobile
                </p>
                ${footerLinksBlock}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendBrevoEmail(payload: BrevoEmailPayload): Promise<BrevoSendResult> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim() || 'noreply@learnity.sn';
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || 'Learnity';

  if (!apiKey) {
    console.error(
      '[brevo] BREVO_API_KEY manquant : impossible d’envoyer l’e-mail transactionnel à',
      payload.toEmail
    );
    return {
      ok: false,
      skipped: true,
      error: 'BREVO_API_KEY non configuré.',
    };
  }

  try {
    const response = await fetch(BREVO_SMTP_ENDPOINT, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: senderName,
          email: senderEmail,
        },
        to: [
          {
            email: payload.toEmail,
            ...(payload.toName ? { name: payload.toName } : {}),
          },
        ],
        ...(payload.replyTo
          ? {
              replyTo: {
                email: payload.replyTo.email,
                ...(payload.replyTo.name ? { name: payload.replyTo.name } : {}),
              },
            }
          : {}),
        subject: payload.subject,
        htmlContent: payload.htmlContent,
        textContent: payload.textContent,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      messageId?: string;
      message?: string;
      code?: string;
    };

    if (!response.ok) {
      const details = data.message || data.code || `HTTP ${response.status}`;
      console.error('[brevo] Échec envoi e-mail:', response.status, details);
      return { ok: false, error: details };
    }

    return { ok: true, messageId: data.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[brevo] Erreur réseau lors de l’envoi:', message);
    return { ok: false, error: message };
  }
}

export async function sendPasswordResetEmail(params: {
  toEmail: string;
  toName?: string;
  resetUrl: string;
  expiresInMinutes?: number;
}): Promise<BrevoSendResult> {
  const safeUrl = escapeHtml(params.resetUrl);
  const minutes = params.expiresInMinutes ?? 60;
  const subject = 'Réinitialise ton mot de passe Learnity';

  const textContent = [
    `Bonjour ${params.toName?.trim() || 'Apprenant'},`,
    '',
    'Nous avons reçu une demande de réinitialisation de ton mot de passe sur Learnity.',
    `Pour choisir un nouveau mot de passe (lien valable ${minutes} minutes), ouvre ce lien :`,
    params.resetUrl,
    '',
    "Si tu n'es pas à l'origine de cette demande, tu peux ignorer cet e-mail en toute sécurité : ton mot de passe actuel reste inchangé.",
    '',
    "L'équipe Learnity",
  ].join('\n');

  const htmlContent = renderLearnityEmailLayout({
    subject,
    heading: 'Réinitialise ton mot de passe',
    greetingName: params.toName,
    paragraphsHtml: [
      `Nous avons reçu une demande pour réinitialiser le mot de passe de ton compte Learnity. Clique sur le bouton ci-dessous pour en choisir un nouveau. Ce lien est valable <strong>${minutes} minutes</strong>.`,
    ],
    ctaLabel: 'Choisir un nouveau mot de passe',
    ctaUrl: params.resetUrl,
    footerNote: `Si le bouton ne fonctionne pas, copie ce lien dans ton navigateur : <a href="${safeUrl}" style="color:#D94312;text-decoration:underline;word-break:break-all;">${safeUrl}</a>.<br /><br />Si tu n&rsquo;as pas demandé cette réinitialisation, ignore simplement cet e-mail.`,
  });

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: params.toName,
    subject,
    htmlContent,
    textContent,
  });
}

export async function sendVerificationEmail(params: {
  toEmail: string;
  toName?: string;
  verifyUrl: string;
}): Promise<BrevoSendResult> {
  const safeUrl = escapeHtml(params.verifyUrl);
  const subject = 'Confirme ton adresse e-mail Learnity';

  const textContent = [
    `Bonjour ${params.toName?.trim() || 'Apprenant'},`,
    '',
    'Merci de nous rejoindre sur Learnity !',
    'Pour confirmer ton adresse e-mail et débloquer toutes les fonctionnalités (paiements, certificats), ouvre ce lien :',
    params.verifyUrl,
    '',
    "Si tu n'es pas à l'origine de cette inscription, tu peux ignorer cet e-mail.",
    '',
    "L'équipe Learnity",
  ].join('\n');

  const htmlContent = renderLearnityEmailLayout({
    subject,
    heading: 'Confirme ton adresse e-mail',
    greetingName: params.toName,
    paragraphsHtml: [
      'Clique sur le bouton ci-dessous pour vérifier ton adresse e-mail et sécuriser ton compte Learnity.',
    ],
    ctaLabel: 'Confirmer mon e-mail',
    ctaUrl: params.verifyUrl,
    footerNote: `Si le bouton ne fonctionne pas, copie ce lien dans ton navigateur : <a href="${safeUrl}" style="color:#D94312;text-decoration:underline;word-break:break-all;">${safeUrl}</a>.<br /><br />Si tu n&rsquo;as pas créé de compte sur Learnity, ignore simplement cet e-mail.`,
  });

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: params.toName,
    subject,
    htmlContent,
    textContent,
  });
}

export async function sendWelcomeEmail(params: {
  toEmail: string;
  toName?: string;
}): Promise<BrevoSendResult> {
  const coursesUrl = `${getBaseSiteUrl()}/formations`;
  const subject = 'Bienvenue sur Learnity !';
  const name = params.toName?.trim() || 'Apprenant';

  const textContent = [
    `Bonjour ${name},`,
    '',
    'Bienvenue sur Learnity ! Ton compte est maintenant prêt.',
    'Tu peux dès à présent explorer les leçons gratuites ou passer Premium pour débloquer l’ensemble des formations.',
    'Bon départ : les 3 premières leçons de chaque cours sont gratuites, sans carte bancaire.',
    '',
    `Découvrir les formations : ${coursesUrl}`,
    '',
    'À très vite,',
    "L'équipe Learnity",
  ].join('\n');

  const htmlContent = renderLearnityEmailLayout({
    subject,
    heading: 'Bienvenue sur Learnity',
    greetingName: name,
    preheader: 'Ton compte est prêt — explore tes 3 premières leçons gratuites sur chaque cours.',
    paragraphsHtml: [
      'Ton compte est prêt. Tu peux dès maintenant explorer nos leçons gratuites, pratiquer dans les exercices interactifs et suivre ta progression pas à pas.',
      'Envie d’aller plus vite ? Passe Premium pour débloquer tous les parcours et obtenir tes certificats officiels.',
    ],
    highlightHtml:
      '<p style="margin:0;font-size:14px;line-height:1.6;color:#141413;"><strong>Bon départ :</strong> les 3 premières leçons de chaque cours sont gratuites, sans carte bancaire.</p>',
    ctaLabel: 'Explorer les formations',
    ctaUrl: coursesUrl,
    footerNote: 'Tu reçois cet e-mail suite à la création de ton compte sur Learnity.',
  });

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: params.toName,
    subject,
    htmlContent,
    textContent,
  });
}

export async function sendPaymentConfirmedEmail(params: {
  toEmail: string;
  toName?: string;
  label: string;
  amountFcfa: number;
  reference?: string;
}): Promise<BrevoSendResult> {
  const dashboardUrl = `${getBaseSiteUrl()}/tableau-de-bord`;
  const amountLabel = `${params.amountFcfa.toLocaleString('fr-FR')} FCFA`;
  const name = params.toName?.trim() || 'Apprenant';
  const subject = `Paiement confirmé : ${params.label}`;

  const textContent = [
    `Bonjour ${name},`,
    '',
    'Ton paiement a bien été confirmé sur Learnity.',
    `Objet : ${params.label}`,
    `Montant : ${amountLabel}`,
    ...(params.reference ? [`Référence : ${params.reference}`] : []),
    '',
    `Accéder à mon tableau de bord : ${dashboardUrl}`,
    '',
    'Merci pour ta confiance,',
    "L'équipe Learnity",
  ].join('\n');

  const highlightLines = [
    `<p style="margin:0 0 6px;font-size:13px;color:#6E6B65;"><strong>Objet :</strong> ${escapeHtml(params.label)}</p>`,
    `<p style="margin:0${params.reference ? ' 0 6px' : ''};font-size:13px;color:#141413;"><strong>Montant :</strong> ${escapeHtml(amountLabel)}</p>`,
    ...(params.reference
      ? [
          `<p style="margin:0;font-size:12px;color:#6E6B65;"><strong>Référence :</strong> ${escapeHtml(params.reference)}</p>`,
        ]
      : []),
  ].join('');

  const htmlContent = renderLearnityEmailLayout({
    subject,
    heading: 'Paiement confirmé',
    greetingName: name,
    paragraphsHtml: [
      'Nous confirmons la réception et la validation de ton paiement. Ton accès est actif immédiatement.',
    ],
    highlightHtml: highlightLines,
    ctaLabel: 'Accéder à mes cours',
    ctaUrl: dashboardUrl,
    footerNote:
      'Conserve cet e-mail comme justificatif de paiement. Tu peux aussi retrouver ton historique dans ton espace Learnity.',
  });

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: params.toName,
    subject,
    htmlContent,
    textContent,
  });
}

export async function sendCertificateIssuedEmail(params: {
  toEmail: string;
  toName?: string;
  courseTitle: string;
  certificateNumber: string;
  finalScorePercent: number;
}): Promise<BrevoSendResult> {
  const certificatesUrl = `${getBaseSiteUrl()}/certificats`;
  const name = params.toName?.trim() || 'Apprenant';
  const subject = `Certificat obtenu : ${params.courseTitle}`;

  const textContent = [
    `Bonjour ${name},`,
    '',
    `Félicitations ! Tu as obtenu ton certificat officiel pour la formation « ${params.courseTitle} ».`,
    `Numéro de certificat : ${params.certificateNumber}`,
    `Score final : ${params.finalScorePercent}%`,
    '',
    `Voir et télécharger mon certificat : ${certificatesUrl}`,
    '',
    'Bravo pour ta persévérance,',
    "L'équipe Learnity",
  ].join('\n');

  const htmlContent = renderLearnityEmailLayout({
    subject,
    heading: 'Félicitations, certificat obtenu !',
    greetingName: name,
    paragraphsHtml: [
      `Tu viens de terminer la formation <strong>« ${escapeHtml(params.courseTitle)} »</strong> avec succès. Ton certificat officiel est prêt à être consulté, téléchargé et partagé.`,
    ],
    highlightHtml: [
      `<p style="margin:0 0 6px;font-size:13px;color:#141413;"><strong>Numéro :</strong> ${escapeHtml(params.certificateNumber)}</p>`,
      `<p style="margin:0;font-size:13px;color:#6E6B65;"><strong>Score final :</strong> ${params.finalScorePercent}%</p>`,
    ].join(''),
    ctaLabel: 'Voir mon certificat',
    ctaUrl: certificatesUrl,
  });

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: params.toName,
    subject,
    htmlContent,
    textContent,
  });
}

export async function sendSubscriptionReminderEmail(params: {
  toEmail: string;
  toName?: string;
  daysRemaining: number;
}): Promise<BrevoSendResult> {
  const renewUrl = `${getBaseSiteUrl()}/abonnement`;
  const name = params.toName?.trim() || 'Apprenant';
  const dayLabel = `jour${params.daysRemaining > 1 ? 's' : ''}`;
  const subject = `Ton abonnement Learnity expire dans ${params.daysRemaining} ${dayLabel}`;

  const textContent = [
    `Bonjour ${name},`,
    '',
    `Ton abonnement Learnity arrive à échéance dans ${params.daysRemaining} ${dayLabel}.`,
    'Pense à le renouveler pour conserver ton accès à toutes tes formations sans interruption.',
    '',
    `Renouveler mon abonnement : ${renewUrl}`,
    '',
    "L'équipe Learnity",
  ].join('\n');

  const htmlContent = renderLearnityEmailLayout({
    subject,
    heading: 'Échéance d’abonnement proche',
    greetingName: name,
    paragraphsHtml: [
      `Ton abonnement Learnity arrive à échéance dans <strong>${params.daysRemaining} ${dayLabel}</strong>.`,
      'Renouvelle-le dès maintenant pour continuer ta progression sans interruption.',
    ],
    ctaLabel: 'Renouveler mon accès',
    ctaUrl: renewUrl,
    footerNote:
      'Tu peux gérer tes préférences de rappels e-mail depuis ton profil Learnity.',
  });

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: params.toName,
    subject,
    htmlContent,
    textContent,
  });
}

export async function sendSubscriptionStatusEmail(params: {
  toEmail: string;
  toName?: string;
  status: 'grace' | 'expired';
  message: string;
}): Promise<BrevoSendResult> {
  const renewUrl = `${getBaseSiteUrl()}/abonnement`;
  const name = params.toName?.trim() || 'Apprenant';
  const isGrace = params.status === 'grace';
  const subject = isGrace
    ? 'Période de grâce activée sur ton abonnement Learnity'
    : 'Ton abonnement Learnity a expiré';

  const textContent = [
    `Bonjour ${name},`,
    '',
    params.message,
    '',
    `Gérer mon abonnement : ${renewUrl}`,
    '',
    "L'équipe Learnity",
  ].join('\n');

  const htmlContent = renderLearnityEmailLayout({
    subject,
    heading: isGrace ? 'Période de grâce activée' : 'Abonnement expiré',
    greetingName: name,
    paragraphsHtml: [escapeHtml(params.message)],
    ctaLabel: 'Renouveler mon abonnement',
    ctaUrl: renewUrl,
  });

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: params.toName,
    subject,
    htmlContent,
    textContent,
  });
}

export async function sendNewsletterWelcomeEmail(params: {
  toEmail: string;
  unsubscribeToken: string;
}): Promise<BrevoSendResult> {
  const baseUrl = getBaseSiteUrl();
  const blogUrl = `${baseUrl}/blog`;
  const unsubscribeUrl = `${baseUrl}/newsletter/desinscription?token=${encodeURIComponent(params.unsubscribeToken)}`;
  const safeUnsubscribeUrl = escapeHtml(unsubscribeUrl);
  const subject = 'Bienvenue dans la newsletter Learnity !';

  const textContent = [
    'Bonjour,',
    '',
    'Ton inscription à la newsletter Learnity est bien confirmée !',
    'Chaque dimanche soir, tu recevras dans ta boîte mail un tutoriel tech court et concret (web, mobile, IA, carrière) rédigé par les développeurs de l’équipe Learnity.',
    '',
    `Découvrir les derniers articles : ${blogUrl}`,
    '',
    `Tu peux te désinscrire en un clic à tout moment : ${unsubscribeUrl}`,
    '',
    'À dimanche soir,',
    "L'équipe Learnity",
  ].join('\n');

  const htmlContent = renderLearnityEmailLayout({
    subject,
    heading: 'Tu es inscrit à la newsletter',
    greetingName: 'Apprenant',
    preheader: 'Un tutoriel tech chaque dimanche soir dans ta boîte mail. Désinscription en un clic.',
    paragraphsHtml: [
      'Ton inscription à la newsletter <strong>Learnity</strong> est bien confirmée.',
      'Chaque <strong>dimanche soir</strong>, tu recevras un tutoriel tech clair et actionnable — développement web, mobile, IA et conseils de carrière — écrit par les développeurs de l&rsquo;équipe.',
    ],
    highlightHtml:
      '<p style="margin:0;font-size:14px;line-height:1.6;color:#141413;"><strong>Au programme :</strong> du code concret, des plans d&rsquo;apprentissage pas à pas et les nouveaux cours dès leur sortie.</p>',
    ctaLabel: 'Lire les derniers articles',
    ctaUrl: blogUrl,
    footerNote: `Tu reçois cet e-mail car tu viens de t&rsquo;inscrire à la newsletter Learnity. Tu souhaites ne plus recevoir nos e-mails ? <a href="${safeUnsubscribeUrl}" target="_blank" rel="noopener noreferrer" style="color:#D94312;text-decoration:underline;">Se désinscrire en un clic</a>.`,
  });

  return sendBrevoEmail({
    toEmail: params.toEmail,
    subject,
    htmlContent,
    textContent,
  });
}

export async function sendContactConfirmationEmail(params: {
  toEmail: string;
  toName: string;
  subject: string;
  message: string;
}): Promise<BrevoSendResult> {
  const baseUrl = getBaseSiteUrl();
  let siteHost = 'Learnity';
  try {
    siteHost = new URL(baseUrl).hostname;
  } catch {
    siteHost = 'Learnity';
  }
  const safeSubject = escapeHtml(params.subject);
  const excerpt =
    params.message.length > 400
      ? `${params.message.slice(0, 400).trim()}…`
      : params.message;
  const safeExcerpt = escapeHtml(excerpt).replace(/\n/g, '<br />');
  const emailSubject = `Message bien reçu : ${params.subject}`;

  const textContent = [
    `Bonjour ${params.toName},`,
    '',
    "Nous avons bien reçu ton message via le formulaire de contact Learnity. Notre équipe te répondra sous 24 heures depuis Dakar.",
    '',
    `Sujet : ${params.subject}`,
    'Ton message :',
    excerpt,
    '',
    `Retourner sur Learnity : ${baseUrl}`,
    '',
    "L'équipe Learnity",
  ].join('\n');

  const htmlContent = renderLearnityEmailLayout({
    subject: emailSubject,
    heading: 'Nous avons bien reçu ton message',
    greetingName: params.toName,
    preheader: 'Merci pour ton message. Notre équipe te répond sous 24 heures.',
    paragraphsHtml: [
      'Merci de nous avoir écrit ! Ton message a bien été transmis à l&rsquo;équipe <strong>Learnity</strong>. Nous te répondrons sous <strong>24 heures</strong> depuis Dakar.',
    ],
    highlightHtml: [
      `<p style="margin:0 0 8px;font-size:13px;color:#141413;"><strong>Sujet :</strong> ${safeSubject}</p>`,
      `<p style="margin:0;font-size:13px;line-height:1.6;color:#4B4843;">${safeExcerpt}</p>`,
    ].join(''),
    ctaLabel: 'Retourner sur Learnity',
    ctaUrl: baseUrl,
    footerNote: `Cet e-mail confirme la réception de ta demande sur ${siteHost}. Tu peux répondre directement à cet e-mail si tu souhaites ajouter un complément.`,
  });

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: params.toName,
    subject: emailSubject,
    htmlContent,
    textContent,
  });
}

export async function sendContactAdminNotificationEmail(params: {
  toEmail: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  message: string;
}): Promise<BrevoSendResult> {
  const adminUrl = `${getBaseSiteUrl()}/admin/gestion?tab=moderation`;
  const safeSenderName = escapeHtml(params.senderName);
  const safeSenderEmail = escapeHtml(params.senderEmail);
  const safeSubject = escapeHtml(params.subject);
  const safeMessage = escapeHtml(params.message).replace(/\n/g, '<br />');
  const emailSubject = `[Contact Learnity] ${params.subject} — ${params.senderName}`;

  const textContent = [
    'Nouveau message depuis le formulaire de contact Learnity.',
    '',
    `Nom : ${params.senderName}`,
    `E-mail : ${params.senderEmail}`,
    `Sujet : ${params.subject}`,
    '',
    'Message :',
    params.message,
    '',
    `Gérer dans l'admin : ${adminUrl}`,
  ].join('\n');

  const htmlContent = renderLearnityEmailLayout({
    subject: emailSubject,
    heading: 'Nouveau message de contact',
    greetingName: 'Équipe Learnity',
    preheader: `${params.senderName} (${params.subject}) vient d'envoyer un message.`,
    paragraphsHtml: [
      `<strong>${safeSenderName}</strong> (<a href="mailto:${safeSenderEmail}" style="color:#D94312;text-decoration:underline;">${safeSenderEmail}</a>) vient d&rsquo;envoyer un message depuis la page Contact.`,
    ],
    highlightHtml: [
      `<p style="margin:0 0 8px;font-size:13px;color:#141413;"><strong>Sujet :</strong> ${safeSubject}</p>`,
      `<p style="margin:0;font-size:13px;line-height:1.6;color:#4B4843;">${safeMessage}</p>`,
    ].join(''),
    ctaLabel: 'Ouvrir dans la modération',
    ctaUrl: adminUrl,
    footerNote: `Tu peux répondre directement à cet e-mail pour écrire à ${safeSenderName} (${safeSenderEmail}).`,
  });

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: 'Équipe Learnity',
    replyTo: { email: params.senderEmail, name: params.senderName },
    subject: emailSubject,
    htmlContent,
    textContent,
  });
}
