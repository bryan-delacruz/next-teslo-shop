'use server'

import { auth } from '@/auth.config';
import prisma from '@/lib/prisma';
import { Gender, Product, Size } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod'

import { v2 as cloudinary } from 'cloudinary';

cloudinary.config(process.env.CLOUDINARY_URL ?? '')

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif']);

const productSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  title: z.string().min(3).max(255),
  slug: z.string().min(3).max(255),
  description: z.string(),
  price: z.coerce
    .number()
    .min(0)
    .transform(val => Number(val.toFixed(2))),
  inStock: z.coerce
    .number()
    .int()
    .min(0),
  categoryId: z.string().uuid(),
  sizes: z.coerce.string().transform(val => val.split(',')),
  tags: z.string(),
  gender: z.nativeEnum(Gender)
})

export const createUpdateProduct = async (formData: FormData) => {
  const session = await auth();
  if (session?.user.role !== 'admin') {
    return {
      ok: false,
      message: 'Debe ser un usuario administrador'
    };
  }

  const data = Object.fromEntries(formData)

  const productParsed = productSchema.safeParse(data)

  if (!productParsed.success) {
    return { ok: false }
  }

  const product = productParsed.data

  product.slug = product.slug.toLowerCase().replace(/ /g, '-').trim()

  const { id, ...rest } = product

  try {

    const prismaTx = await prisma.$transaction(async (tx) => {

      let savedProduct: Product
      const tagsArray = rest.tags.split(',').map(tag => tag.trim().toLowerCase()).filter(Boolean)

      if (id) {
        savedProduct = await tx.product.update({
          where: { id },
          data: {
            ...rest,
            sizes: {
              set: rest.sizes as Size[]
            },
            tags: {
              set: tagsArray
            }
          }
        })

      } else {
        savedProduct = await tx.product.create({
          data: {
            ...rest,
            sizes: {
              set: rest.sizes as Size[]
            },
            tags: {
              set: tagsArray
            }
          }
        })
      }

      const rawFiles = formData.getAll('images').filter(
        (entry): entry is File => entry instanceof File && entry.size > 0
      );

      if (rawFiles.length > 0) {
        const images = await uploadImages(rawFiles)

        if (!images || images.some(img => img === null)) {
          throw new Error('No se pudo cargar las imágenes, rolling back')
        }

        await tx.productImage.createMany({
          data: (images as string[]).map(image => ({
            url: image,
            productId: savedProduct.id
          }))
        })

      }

      return {
        product: savedProduct
      }
    })

    revalidatePath('/admin/products')
    revalidatePath(`/admin/product/${product.slug}`)
    revalidatePath(`/product/${product.slug}`)

    return {
      ok: true,
      product: prismaTx.product
    }
  } catch (error) {
    return {
      ok: false,
      message: 'Revisar los logs, no se pudo actualizar'
    }
  }
}

const uploadImages = async (images: File[]) => {

  try {
    const uploadPromises = images.map(async (image) => {

      try {
        if (!ALLOWED_IMAGE_TYPES.has(image.type) || image.size > MAX_IMAGE_BYTES) {
          return null
        }

        const buffer = await image.arrayBuffer()
        const base64Image = Buffer.from(buffer).toString('base64')

        return cloudinary.uploader.upload(`data:${image.type};base64,${base64Image}`)
          .then(r => r.secure_url)

      } catch (error) {

        console.error(error)
        return null

      }
    })

    const uploadedImages = await Promise.all(uploadPromises)

    return uploadedImages

  } catch (error) {

    console.error(error)
    return null

  }
}