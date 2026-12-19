'use server'

import { auth } from "@/auth.config";
import { PaypalOrderStatusResponse } from "@/interfaces";
import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";

const PAYPAL_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export const paypalCheckPayment = async (paypalTransactionId: string) => {
  const session = await auth();
  if (!session?.user) {
    return {
      ok: false,
      message: "Debe de estar autenticado"
    }
  }

  if (!PAYPAL_ID_RE.test(paypalTransactionId)) {
    return {
      ok: false,
      message: "ID de transacción inválido"
    }
  }

  const authToken = await getPaypalBearerToken()

  if (!authToken) {
    return {
      ok: false,
      message: "No se pudo obtener token de verificación"
    }
  }

  const resp = await vertifyPaypalPayment(paypalTransactionId, authToken)

  if (!resp || !resp.purchase_units?.length) {
    return {
      ok: false,
      message: 'Error al verificar el pago'
    }
  }

  const { status, purchase_units } = resp

  const { invoice_id: orderId, amount } = purchase_units[0]

  if (status !== 'COMPLETED') {
    return {
      ok: false,
      message: 'Aún no se ha pagado en PayPal'
    }
  }

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, userId: true, total: true, isPaid: true, transactionId: true }
    });

    if (!order) {
      return {
        ok: false,
        message: 'Orden no encontrada'
      }
    }

    if (session.user.role !== 'admin' && order.userId !== session.user.id) {
      return {
        ok: false,
        message: 'No autorizado para verificar esta orden'
      }
    }

    if (order.isPaid) {
      return { ok: true }
    }

    if (order.transactionId && order.transactionId !== paypalTransactionId) {
      return {
        ok: false,
        message: 'La transacción de PayPal no coincide con la orden'
      }
    }

    const paidAmount = Number(amount?.value);
    const expectedTotal = Number(order.total.toFixed(2));
    if (
      amount?.currency_code !== 'USD' ||
      !Number.isFinite(paidAmount) ||
      Math.abs(paidAmount - expectedTotal) > 0.01
    ) {
      return {
        ok: false,
        message: 'El monto o moneda pagada en PayPal no coincide con la orden'
      }
    }

    await prisma.order.update({
      where: { id: orderId },
      data: {
        isPaid: true,
        paidAt: new Date(),
        transactionId: paypalTransactionId
      }
    })

  } catch (error) {
    return {
      ok: false,
      message: '500 - El pago no se pudo realizar'
    }
  }

  revalidatePath(`/orders/${orderId}`)

  return {
    ok: true
  }

}

const getPaypalBearerToken = async (): Promise<string | null> => {

  const PAYPAL_CLIENT_ID = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID
  const PAYPAL_SECRET = process.env.PAYPAL_SECRET
  const oauth2Url = process.env.PAYPAL_OAUTH_URL ?? ""

  const base64Token = Buffer.from(
    `${PAYPAL_CLIENT_ID}:${PAYPAL_SECRET}`,
    'utf-8'
  ).toString('base64')

  const myHeaders = new Headers();
  myHeaders.append("Content-Type", "application/x-www-form-urlencoded");
  myHeaders.append("Authorization", `Basic ${base64Token}`);

  const urlencoded = new URLSearchParams();
  urlencoded.append("grant_type", "client_credentials");

  const requestOptions = {
    method: "POST",
    headers: myHeaders,
    body: urlencoded
  };

  try {
    const result = await fetch(oauth2Url, {
      ...requestOptions,
      cache: 'no-store'
    }).then(r => r.json())
    return result.access_token

  } catch (error) {
    console.log(error);
    return null
  }

}

const vertifyPaypalPayment = async (paypalTransactionId: string, bearerToken: string): Promise<PaypalOrderStatusResponse | null> => {
  const paypalOrderUrl = `${process.env.PAYPAL_ORDERS_URL}/${encodeURIComponent(paypalTransactionId)}`
  const myHeaders = new Headers();
  myHeaders.append("Authorization", `Bearer ${bearerToken}`);

  const requestOptions = {
    method: "GET",
    headers: myHeaders,
  };

  try {
    const resp = await fetch(paypalOrderUrl, {
      ...requestOptions,
      cache: 'no-store'
    })
    if (!resp.ok) return null
    return await resp.json()
  } catch (error) {
    console.error(error);
    return null
  }

}