"use server"

import { auth } from "@/auth.config"
import type { Address } from "@/interfaces"
import prisma from "@/lib/prisma"

export const setUserAddress = async (address: Address, _userId?: string) => {
  try {
    const session = await auth()
    const userId = session?.user.id
    if (!userId) {
      return {
        ok: false,
        message: "Debe estar autenticado"
      }
    }

    const newAddress = await createOrReplaceAddress(address, userId)

    return {
      ok: true,
      address: newAddress
    }

  } catch (error) {
    return {
      ok: false,
      message: "No se pudo grabar la dirección"
    }
  }
}

const createOrReplaceAddress = async (address: Address, userId: string) => {
  try {


    const storedAddress = await prisma.userAddress.findUnique({
      where: {
        userId: userId
      }
    })

    const addressToSave = {
      userId: userId,
      address: address.address,
      address2: address.address2,
      countryId: address.country,
      firstName: address.firstName,
      lastName: address.lastName,
      phone: address.phone,
      postalCode: address.postalCode,
      city: address.city
    }

    if (!storedAddress) {
      const newAddress = await prisma.userAddress.create({
        data: addressToSave
      })

      return newAddress
    }

    const updatedAddress = await prisma.userAddress.update({
      where: { userId },
      data: addressToSave
    })

    return updatedAddress

  } catch (error) {
    throw new Error("No se pudo grabar la dirección")
  }
}