"use server"

import prisma from "@/lib/prisma";
import bcryptjs from 'bcryptjs';
import { z } from "zod";

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(128),
});

export const registerUser = async (name: string, email: string, password: string) => {
  const parsed = registerSchema.safeParse({ name, email, password });
  if (!parsed.success) {
    return {
      ok: false,
      message: "Datos de registro inválidos"
    }
  }

  try {
    const hashedPassword = await bcryptjs.hash(parsed.data.password, 10);

    const user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email.toLowerCase(),
        password: hashedPassword
      },
      select: {
        id: true,
        name: true,
        email: true
      }
    })

    return {
      ok: true,
      user: user,
      message: "Usuario creado"
    }

  } catch (error) {
    return {
      ok: false,
      message: "No se pudo crear el usuario"
    }

  }

}
