"use server"

import { auth } from "@/auth.config"
import prisma from "@/lib/prisma"

export const getUserAddress = async (_userId?: string) => {
  try {
    const session = await auth()
    const userId = session?.user.id
    if (!userId) return null

    const address = await prisma.userAddress.findUnique({
      where:
        { userId }
    })

    if (!address) return null

    const { countryId, address2, ...rest } = address

    return {
      ...rest,
      country: countryId,
      address2: address2 ? address2 : ""
    }

  } catch (error) {
    return null
  }
}