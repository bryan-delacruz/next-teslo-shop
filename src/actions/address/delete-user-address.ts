"use server"

import { auth } from "@/auth.config";
import prisma from "@/lib/prisma";

export const deleteUserAddress = async (_userId?: string) => {

  try {
    const session = await auth();
    const userId = session?.user.id;
    if (!userId) {
      return {
        ok: false,
        message: "Debe estar autenticado"
      }
    }

    await prisma.userAddress.delete({
      where: {
        userId
      }
    })

    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      message: "No se pudo eliminar la dirección"
    }
  }

}