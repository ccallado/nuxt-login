import type { H3Event } from 'h3'
import nodemailer from 'nodemailer'

export interface MailInput {
  to: string
  subject: string
  html?: string
  text?: string
}

/**
 * Envía un correo con la configuración SMTP de `runtimeConfig.nodemailer`.
 * Se llama directamente desde el servidor: antes se hacía un $fetch a
 * /api/send-mail-ethereal, que obligaba a dejar ese endpoint abierto a cualquiera.
 */
export async function sendMail(event: H3Event, { to, subject, html, text }: MailInput) {
  const mailConfig = useRuntimeConfig(event).nodemailer
  const auth = mailConfig?.auth

  if (!mailConfig || !auth?.user || !auth?.pass) {
    throw createError({ statusCode: 500, message: 'La configuración de nodemailer no está disponible.' })
  }

  const transporter = nodemailer.createTransport({
    host: mailConfig.host,
    port: Number(mailConfig.port),
    secure: Number(mailConfig.port) === 465,
    auth: { user: auth.user, pass: auth.pass }
  })

  return transporter.sendMail({
    from: 'Tu Aplicación <onboarding@resend.dev>', // Modificar tras verificar dominio
    to: [to],
    subject,
    text: text || '',
    html: html || `<p>${text ?? ''}</p>`
  })
}

/**
 * URL base para los enlaces de los correos. Usa APP_URL si está configurada; si no,
 * el origen de la petición (que el cliente puede falsear con la cabecera Host:
 * configura APP_URL en producción).
 */
export function appBaseUrl(event: H3Event) {
  const configured = useRuntimeConfig(event).public.appUrl
  return (configured || getRequestURL(event).origin).replace(/\/+$/, '')
}
