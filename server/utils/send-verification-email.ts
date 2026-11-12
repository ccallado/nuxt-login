import type { H3Event } from 'h3'
import jwt from 'jsonwebtoken'

export async function sendVerificationEmail(event: H3Event, email: string) {
  const config = useRuntimeConfig(event)
  const token = jwt.sign(
    { email },
    config.secretJwtKey,
    { expiresIn: '15m' }
  )
  const verificationUrl = `${getRequestURL(event).origin}/auth/verifica-email?token=${token}`

  await $fetch('/api/send-mail-ethereal', {
    method: 'POST',
    body: {
      to: email,
      subject: 'Verificación de correo',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Verifica tu correo</h2>
          <p>Confirma que esta dirección de correo te pertenece:</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${verificationUrl}" style="background-color: #007bff; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; display: inline-block;">
              Verificar correo
            </a>
          </div>
          <p><strong>Este enlace caduca en 15 minutos.</strong></p>
          <p>Si no lo has solicitado, puedes ignorar este mensaje.</p>
        </div>`
    }
  })
}
