'use node';

import { v } from 'convex/values';
import { internalAction } from '../_generated/server';
import {
  sendCertificateIssuedEmail,
  sendContactAdminNotificationEmail,
  sendContactConfirmationEmail,
  sendNewsletterWelcomeEmail,
  sendPaymentConfirmedEmail,
  sendSubscriptionReminderEmail,
  sendSubscriptionStatusEmail,
  sendWelcomeEmail,
} from '../lib/brevo';

export const sendWelcome = internalAction({
  args: {
    toEmail: v.string(),
    toName: v.optional(v.string()),
  },
  handler: async (_ctx, args) => {
    return await sendWelcomeEmail({
      toEmail: args.toEmail,
      toName: args.toName,
    });
  },
});

export const sendPaymentConfirmed = internalAction({
  args: {
    toEmail: v.string(),
    toName: v.optional(v.string()),
    label: v.string(),
    amountFcfa: v.number(),
    reference: v.optional(v.string()),
  },
  handler: async (_ctx, args) => {
    return await sendPaymentConfirmedEmail({
      toEmail: args.toEmail,
      toName: args.toName,
      label: args.label,
      amountFcfa: args.amountFcfa,
      reference: args.reference,
    });
  },
});

export const sendCertificateIssued = internalAction({
  args: {
    toEmail: v.string(),
    toName: v.optional(v.string()),
    courseTitle: v.string(),
    certificateNumber: v.string(),
    finalScorePercent: v.number(),
  },
  handler: async (_ctx, args) => {
    return await sendCertificateIssuedEmail({
      toEmail: args.toEmail,
      toName: args.toName,
      courseTitle: args.courseTitle,
      certificateNumber: args.certificateNumber,
      finalScorePercent: args.finalScorePercent,
    });
  },
});

export const sendSubscriptionReminder = internalAction({
  args: {
    toEmail: v.string(),
    toName: v.optional(v.string()),
    daysRemaining: v.number(),
  },
  handler: async (_ctx, args) => {
    return await sendSubscriptionReminderEmail({
      toEmail: args.toEmail,
      toName: args.toName,
      daysRemaining: args.daysRemaining,
    });
  },
});

export const sendSubscriptionStatus = internalAction({
  args: {
    toEmail: v.string(),
    toName: v.optional(v.string()),
    status: v.union(v.literal('grace'), v.literal('expired')),
    message: v.string(),
  },
  handler: async (_ctx, args) => {
    return await sendSubscriptionStatusEmail({
      toEmail: args.toEmail,
      toName: args.toName,
      status: args.status,
      message: args.message,
    });
  },
});

export const sendNewsletterWelcome = internalAction({
  args: {
    toEmail: v.string(),
    unsubscribeToken: v.string(),
  },
  handler: async (_ctx, args) => {
    return await sendNewsletterWelcomeEmail({
      toEmail: args.toEmail,
      unsubscribeToken: args.unsubscribeToken,
    });
  },
});

export const sendContactEmails = internalAction({
  args: {
    name: v.string(),
    email: v.string(),
    subject: v.string(),
    message: v.string(),
  },
  handler: async (_ctx, args) => {
    const adminEmail =
      process.env.CONTACT_NOTIFY_EMAIL?.trim() ||
      process.env.BREVO_SENDER_EMAIL?.trim() ||
      'code.crafters221@gmail.com';

    const confirmation = await sendContactConfirmationEmail({
      toEmail: args.email,
      toName: args.name,
      subject: args.subject,
      message: args.message,
    });

    const notification =
      adminEmail.toLowerCase() !== args.email.toLowerCase()
        ? await sendContactAdminNotificationEmail({
            toEmail: adminEmail,
            senderName: args.name,
            senderEmail: args.email,
            subject: args.subject,
            message: args.message,
          })
        : { ok: true, skipped: true };

    return { confirmation, notification };
  },
});
