import type { SAPAuthorization } from '#shared/utils/sap-schema'

declare module '#auth-utils' {
  interface User {
    id: number
    sessionId: string
    name: string
    email: string
    avatar: string | null
    nombre: string
    bio: string
    authorizations: SAPAuthorization[]
    sessionCreatedAt: Date
  }

  interface UserSession {
    user: User
    loggedInAt: number
  }
}

export {}
