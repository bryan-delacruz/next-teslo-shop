'use server'

import { auth } from "@/auth.config"
import prisma from "@/lib/prisma"

export const getPaginatedUsers = async () => {
  const session = await auth()

  if (session?.user.role !== 'admin') {
    return {
      ok: false,
      message: 'Debe ser un un usuario administrador'
    }
  }

  const users = await prisma.user.findMany({
    orderBy: {
      name: 'desc'
    },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      role: true,
      image: true,
    }
  })

  return {
    ok: true,
    users: users
  }
}