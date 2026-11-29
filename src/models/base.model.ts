import { z } from 'zod'

export const BaseSchema = z.object({
  PK: z.string(),
  SK: z.string(),
  isDeleted: z.boolean().optional(),
  createdAt: z.string().datetime(), // ISO strings are standard in DynamoDB
  createdBy: z.string().optional(),
  updatedAt: z.string().datetime().optional(),
  updatedBy: z.string().optional(),
})

export type Base = z.infer<typeof BaseSchema>