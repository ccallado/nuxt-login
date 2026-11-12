import jwt from "jsonwebtoken"

export default function (userId: number, secretKey: string, expiresIn: number): string {
  return jwt.sign({ userId }, secretKey, { expiresIn })
}
