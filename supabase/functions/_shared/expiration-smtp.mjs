export function expirationSmtpOptions(user, pass) {
  return {
    host: "smtp-relay.brevo.com",
    port: 465,
    secure: true,
    auth: { user, pass },
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 7000,
    logger: false,
    debug: false,
  };
}

export async function deliverExpirationSmtp(transport, payload) {
  try {
    const result = await transport.sendMail({
      from: {name:payload.sender.name,address:payload.sender.email},
      to: payload.to.map(recipient=>({address:recipient.email})),
      subject: payload.subject,
      text: payload.textContent,
      html: payload.htmlContent,
      messageId: "<cedar-mail-" + payload.headers.IdempotencyKey + "@chess.klyvex-studios.tech>",
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    if (result.accepted?.length === 1 && result.messageId) {
      return { messageId: result.messageId };
    }
  } catch (error) {
    const code = error?.responseCode;
    // Retry explicit temporary SMTP rejections. A disconnected socket after
    // DATA may have been accepted upstream, so hold it for reconciliation.
    if (Number.isInteger(code) && code >= 400 && code < 600) {
      return { failure: "smtp_response_" + code, retryable: code < 500 };
    }
  }
  return { failure: "provider_result_unknown" };
}
