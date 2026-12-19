"use server"

import { auth } from "@/auth.config"
import { Address, Size } from "@/interfaces"
import prisma from "@/lib/prisma"
import { objVariables } from "@/utils"
import { z } from "zod"

const VALID_SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const

const placeOrderSchema = z.object({
  productIds: z.array(
    z.object({
      productId: z.string().min(1),
      quantity: z.number().int().min(1).max(100),
      size: z.enum(VALID_SIZES),
    })
  ).min(1),
  address: z.object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    address: z.string().trim().min(1).max(200),
    address2: z.string().trim().max(200).optional(),
    postalCode: z.string().trim().min(1).max(20),
    city: z.string().trim().min(1).max(100),
    country: z.string().trim().min(1).max(10),
    phone: z.string().trim().min(1).max(30),
  }),
})

interface ProductToOrder {
  productId: string
  quantity: number
  size: Size
}

export const placeOrder = async (productIds: ProductToOrder[], address: Address) => {
  const session = await auth()
  const userId = session?.user.id

  // Verificar sesión de usuario
  if (!userId) {
    return {
      ok: false,
      message: "No hay sesión de usuario"
    }
  }

  const parsed = placeOrderSchema.safeParse({ productIds, address })
  if (!parsed.success) {
    return {
      ok: false,
      message: "Datos de orden o dirección inválidos"
    }
  }

  const validatedItems = parsed.data.productIds
  const validatedAddress = parsed.data.address

  // Obtener la información de los productos
  // Nota: Recordar que podemos llevar +2 productos con el mismo ID
  const products = await prisma.product.findMany({
    where: {
      id: {
        in: validatedItems.map(p => p.productId)
      }
    }
  })

  // Verificar existencia y tallas disponibles antes de calcular totales
  for (const item of validatedItems) {
    const product = products.find(p => p.id === item.productId)
    if (!product) {
      return { ok: false, message: `${item.productId} no existe` }
    }
    if (!product.sizes.includes(item.size)) {
      return { ok: false, message: `La talla ${item.size} no está disponible para ${product.title}` }
    }
  }

  // Calcular los montos
  const itemsInOrder = validatedItems.reduce((count, p) => count + p.quantity, 0)

  // Los totales de tax, subtotal y total
  const { subtotal, tax, total } = validatedItems.reduce((totals, item) => {
    const productQuantity = item.quantity
    const product = products.find(p => p.id === item.productId)!

    const subTotal = product.price * productQuantity
    totals.subtotal += subTotal
    totals.tax += subTotal * objVariables.tax
    totals.total += subTotal * (1 + objVariables.tax)

    return totals
  }, { subtotal: 0, tax: 0, total: 0 })

  try {

    const prismaTx = await prisma.$transaction(async (tx) => {
      // 1. Actualizar el stock de los productos
      const updatedProductsPromises = products.map((product) => {

        const productQuantity = validatedItems.filter(
          p => p.productId === product.id
        ).reduce((acc, item) => item.quantity + acc, 0)

        if (productQuantity <= 0) {
          throw new Error(`${product.id} no tiene cantidad definida`)
        }

        return tx.product.update({
          where: { id: product.id },
          data: {
            inStock: {
              decrement: productQuantity
            }
          }
        })
      })

      const updatedProducts = await Promise.all(updatedProductsPromises)

      // Verificar valores negativos en las existencias 

      updatedProducts.forEach(product => {
        if (product.inStock < 0) {
          throw new Error(`${product.title} no tiene inventario suficiente`)
        }
      })

      // 2. Crear la orden - Encabezado - Detalle
      const order = await tx.order.create({
        data: {
          userId: userId,
          itemsInOrder: itemsInOrder,
          subTotal: subtotal,
          tax: tax,
          total: total,

          OrderItem: {
            createMany: {
              data: validatedItems.map(p => ({
                quantity: p.quantity,
                size: p.size,
                productId: p.productId,
                price: products.find(product => product.id === p.productId)!.price
              }))
            }
          }
        }
      })

      // 3. Crear la dirección de la orden (solo campos permitidos)
      const orderAddress = await tx.orderAddress.create({
        data: {
          firstName: validatedAddress.firstName,
          lastName: validatedAddress.lastName,
          address: validatedAddress.address,
          address2: validatedAddress.address2,
          postalCode: validatedAddress.postalCode,
          city: validatedAddress.city,
          phone: validatedAddress.phone,
          countryId: validatedAddress.country,
          orderId: order.id
        }
      })


      return {
        updatedProducts: updatedProducts,
        order: order,
        orderAddress: orderAddress
      }
    })

    return {
      ok: true,
      order: prismaTx.order,
      prismaTx: prismaTx
    }

  } catch (error: any) {
    return {
      ok: false,
      message: error?.message
    }
  }
}