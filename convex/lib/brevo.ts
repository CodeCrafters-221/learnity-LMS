/**
 * Transactional email helper powered by Brevo REST API v3.
 * Uses only standard `fetch` so it runs cleanly in both the Convex runtime
 * (Better Auth HTTP actions) and Next.js server routes.
 */

const BREVO_SMTP_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export interface BrevoEmailPayload {
  toEmail: string;
  toName?: string;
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
  const safeName = escapeHtml(params.toName?.trim() || 'Apprenant');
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

  const htmlContent = `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#FAF8F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141413;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF8F5;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E8E5DE;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="background-color:#141413;padding:20px 28px;">
                <span style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#FFFFFF;">
                  Learnity<span style="color:#FF5218;">.</span>
                </span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px 28px;">
                <h1 style="margin:0 0 12px;font-size:22px;font-weight:800;line-height:1.25;color:#141413;">
                  Réinitialise ton mot de passe
                </h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B4843;">
                  Bonjour <strong>${safeName}</strong>,
                </p>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#4B4843;">
                  Nous avons reçu une demande pour réinitialiser le mot de passe de ton compte Learnity. Clique sur le bouton ci-dessous pour en choisir un nouveau. Ce lien est valable <strong>${minutes} minutes</strong>.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                  <tr>
                    <td style="border-radius:12px;background-color:#FF5218;">
                      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 24px;font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px;">
                        Choisir un nouveau mot de passe
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#6E6B65;">
                  Si le bouton ne fonctionne pas, copie et colle ce lien dans ton navigateur :
                </p>
                <p style="margin:0 0 24px;font-size:12px;line-height:1.5;word-break:break-all;color:#D94312;">
                  <a href="${safeUrl}" style="color:#D94312;text-decoration:underline;">${safeUrl}</a>
                </p>
                <div style="border-top:1px solid #E8E5DE;padding-top:16px;">
                  <p style="margin:0;font-size:12px;line-height:1.5;color:#6E6B65;">
                    Si tu n&rsquo;as pas demandé cette réinitialisation, ignore simplement cet e-mail. Ton mot de passe actuel reste inchangé.
                  </p>
                </div>
              </td>
            </tr>
            <tr>
              <td style="background-color:#F5F2EC;padding:16px 28px;text-align:center;">
                <p style="margin:0;font-size:11px;color:#6E6B65;">
                  &copy; ${new Date().getFullYear()} Learnity &mdash; Apprendre le développement web &amp; mobile
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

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
  const safeName = escapeHtml(params.toName?.trim() || 'Apprenant');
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

  const htmlContent = `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#FAF8F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141413;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF8F5;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E8E5DE;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="background-color:#141413;padding:20px 28px;">
                <span style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#FFFFFF;">
                  Learnity<span style="color:#FF5218;">.</span>
                </span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px 28px;">
                <h1 style="margin:0 0 12px;font-size:22px;font-weight:800;line-height:1.25;color:#141413;">
                  Confirme ton adresse e-mail
                </h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B4843;">
                  Bonjour <strong>${safeName}</strong>,
                </p>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#4B4843;">
                  Clique sur le bouton ci-dessous pour vérifier ton adresse e-mail et sécuriser ton compte Learnity.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                  <tr>
                    <td style="border-radius:12px;background-color:#FF5218;">
                      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 24px;font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px;">
                        Confirmer mon e-mail
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#6E6B65;">
                  Si le bouton ne fonctionne pas, copie et colle ce lien dans ton navigateur :
                </p>
                <p style="margin:0 0 24px;font-size:12px;line-height:1.5;word-break:break-all;color:#D94312;">
                  <a href="${safeUrl}" style="color:#D94312;text-decoration:underline;">${safeUrl}</a>
                </p>
                <div style="border-top:1px solid #E8E5DE;padding-top:16px;">
                  <p style="margin:0;font-size:12px;line-height:1.5;color:#6E6B65;">
                    Si tu n&rsquo;as pas créé de compte sur Learnity, ignore simplement cet e-mail.
                  </p>
                </div>
              </td>
            </tr>
            <tr>
              <td style="background-color:#F5F2EC;padding:16px 28px;text-align:center;">
                <p style="margin:0;font-size:11px;color:#6E6B65;">
                  &copy; ${new Date().getFullYear()} Learnity &mdash; Apprendre le développement web &amp; mobile
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: params.toName,
    subject,
    htmlContent,
    textContent,
  });
}
