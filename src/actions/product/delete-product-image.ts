'use server'

import { v2 as cloudinary } from 'cloudinary';

import { auth } from '@/auth.config';
import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';

cloudinary.config(process.env.CLOUDINARY_URL ?? '')

export const deleteProductImage = async (imageId: number, _imageUrl?: string) => {
  const session = await auth();
  if (session?.user.role !== 'admin') {
    return {
      ok: false,
      message: 'Debe ser un usuario administrador'
    }
  }

  try {
    const storedImage = await prisma.productImage.findUnique({
      where: { id: imageId },
      select: {
        url: true,
        product: {
          select: { slug: true }
        }
      }
    });

    if (!storedImage) {
      return {
        ok: false,
        message: 'Imagen no encontrada'
      }
    }

    if (!storedImage.url.startsWith('http')) {
      return {
        ok: false,
        error: 'No se pueden borrar imágenes de FS'
      }
    }

    const imageName = storedImage.url
      .split('/')
      .pop()
      ?.split('.')[0] ?? ''

    if (imageName) {
      await cloudinary.uploader.destroy(imageName)
    }

    await prisma.productImage.delete({
      where: { id: imageId }
    })

    revalidatePath(`/admin/products`)
    revalidatePath(`/admin/product/${storedImage.product.slug}`)
    revalidatePath(`/product/${storedImage.product.slug}`)

    return { ok: true }

  } catch (error) {
    console.error(error);

    return {
      ok: false,
      message: 'No se pudo eliminar la imagen'
    }
  }

}