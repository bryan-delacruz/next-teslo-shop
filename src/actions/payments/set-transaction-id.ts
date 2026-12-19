'use server'
import { auth } from "@/auth.config"
import prisma from "@/lib/prisma"

export const setTransactionId = async (orderId: string, transactionId: string) => {
  const session = await auth()
  if (!session?.user) {
    return {
      ok: false,
      message: "Debe de estar autenticado"
    }
  }

  try {
    const where = session.user.role === "admin"
      ? { id: orderId, isPaid: false }
      : { id: orderId, userId: session.user.id, isPaid: false }

    const { count } = await prisma.order.updateMany({
      where,
      data: { transactionId }
    })

    if (count === 0) {
      return {
        ok: false,
        message: `No se encontró una orden pendiente con el ${orderId}`
      }
    }

    return { ok: true }

  } catch (error) {

    return {
      ok: false,
      message: "No se pudo actualizar el id de la transacción"
    }

  }
}