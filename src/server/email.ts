import { env } from 'cloudflare:workers'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function getFromAddress(): string {
  return (
    env.EMAIL_FROM?.trim() ||
    'PocketCloud <noreply@pocketcloud.builtbyvets.app>'
  )
}

export async function sendTransactionalEmail(input: {
  to: string
  subject: string
  html: string
  text: string
}): Promise<{ sent: boolean; error?: string }> {
  const binding = env.EMAIL
  if (!binding) {
    console.warn(
      `[PocketCloud Email] EMAIL binding is not configured. Skipped sending "${input.subject}" to ${input.to}.`
    )
    return { sent: false, error: 'Cloudflare EMAIL binding is not configured' }
  }

  try {
    await binding.send({
      from: getFromAddress(),
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    })
    return { sent: true }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to send email'
    console.error(
      `[PocketCloud Email] Failed to send "${input.subject}" to ${input.to}: ${message}`
    )
    return { sent: false, error: message }
  }
}

export async function sendTeamInvitationEmail(input: {
  to: string
  teamName: string
  inviterName: string
  acceptUrl: string
}): Promise<{ sent: boolean; error?: string }> {
  const safeTeam = escapeHtml(input.teamName)
  const safeInviter = escapeHtml(input.inviterName)
  const safeUrl = escapeHtml(input.acceptUrl)

  const subject = `You're invited to join "${input.teamName}" on PocketCloud`
  const html = `
<!DOCTYPE html>
<html lang="en">
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f8fafc; color:#0f172a; padding:24px;">
  <div style="max-width:560px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:28px;">
    <p style="margin:0 0 8px; font-size:12px; font-weight:700; letter-spacing:0.06em; color:#0284c7; text-transform:uppercase;">PocketCloud · Built by Vets</p>
    <h1 style="margin:0 0 12px; font-size:20px; color:#0f172a;">Team Invitation</h1>
    <p style="margin:0 0 16px; font-size:14px; line-height:1.6; color:#334155;">
      <strong>${safeInviter}</strong> invited you to join the <strong>${safeTeam}</strong> team on PocketCloud so you can collaborate on shared cloud inventory snapshots and cost reports.
    </p>
    <p style="margin:24px 0;">
      <a href="${safeUrl}" style="display:inline-block; background:#0284c7; color:#ffffff; text-decoration:none; font-weight:600; font-size:14px; padding:11px 20px; border-radius:8px;">Accept Team Invitation</a>
    </p>
    <p style="margin:0 0 8px; font-size:12px; color:#64748b;">
      Or copy this link into your browser:<br />
      <a href="${safeUrl}" style="color:#0284c7; word-break:break-all;">${safeUrl}</a>
    </p>
    <p style="margin:16px 0 0; font-size:12px; color:#94a3b8;">
      You can also accept or decline this invitation directly inside PocketCloud under Teams after signing in with ${escapeHtml(input.to)}.
    </p>
  </div>
</body>
</html>`.trim()

  const text = [
    `PocketCloud — Team Invitation`,
    ``,
    `${input.inviterName} invited you to join the "${input.teamName}" team on PocketCloud.`,
    ``,
    `Accept invitation: ${input.acceptUrl}`,
    ``,
    `You can also accept or decline this invitation inside PocketCloud under Teams after signing in with ${input.to}.`,
  ].join('\n')

  return sendTransactionalEmail({
    to: input.to,
    subject,
    html,
    text,
  })
}

export async function sendPasswordResetEmail(input: {
  to: string
  userName: string
  resetUrl: string
}): Promise<{ sent: boolean; error?: string }> {
  const safeName = escapeHtml(input.userName || 'there')
  const safeUrl = escapeHtml(input.resetUrl)

  const subject = 'Reset your PocketCloud password'
  const html = `
<!DOCTYPE html>
<html lang="en">
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f8fafc; color:#0f172a; padding:24px;">
  <div style="max-width:560px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:28px;">
    <p style="margin:0 0 8px; font-size:12px; font-weight:700; letter-spacing:0.06em; color:#0284c7; text-transform:uppercase;">PocketCloud · Built by Vets</p>
    <h1 style="margin:0 0 12px; font-size:20px; color:#0f172a;">Reset Your Password</h1>
    <p style="margin:0 0 16px; font-size:14px; line-height:1.6; color:#334155;">
      Hi ${safeName}, we received a request to reset the password for your PocketCloud account.
    </p>
    <p style="margin:24px 0;">
      <a href="${safeUrl}" style="display:inline-block; background:#0f172a; color:#ffffff; text-decoration:none; font-weight:600; font-size:14px; padding:11px 20px; border-radius:8px;">Reset Password</a>
    </p>
    <p style="margin:0 0 8px; font-size:12px; color:#64748b;">
      If the button does not work, copy this link into your browser:<br />
      <a href="${safeUrl}" style="color:#0284c7; word-break:break-all;">${safeUrl}</a>
    </p>
    <p style="margin:16px 0 0; font-size:12px; color:#94a3b8;">
      If you did not request a password reset, you can safely ignore this email.
    </p>
  </div>
</body>
</html>`.trim()

  const text = [
    `PocketCloud — Password Reset`,
    ``,
    `Hi ${input.userName || 'there'},`,
    `We received a request to reset your PocketCloud password.`,
    ``,
    `Reset your password: ${input.resetUrl}`,
    ``,
    `If you did not request this, you can safely ignore this email.`,
  ].join('\n')

  const result = await sendTransactionalEmail({
    to: input.to,
    subject,
    html,
    text,
  })
  if (!result.sent) {
    console.warn(`[PocketCloud Password Reset URL] ${input.to}: ${input.resetUrl}`)
  }
  return result
}
