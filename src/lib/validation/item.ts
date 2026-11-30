import { z } from "zod";

export const rateTierInputSchema = z
  .object({
    id: z.number().int().positive().optional(),
    minDays: z.number().int().min(1, "Số ngày tối thiểu phải từ 1 trở lên"),
    maxDays: z.number().int().min(1, "Số ngày tối đa phải từ 1 trở lên").nullable().optional(),
    pricePerDayVnd: z.number().int().min(0, "Giá thuê mỗi ngày không được âm"),
  })
  .refine((tier) => tier.maxDays == null || tier.maxDays >= tier.minDays, {
    message: "Số ngày tối đa phải lớn hơn hoặc bằng số ngày tối thiểu",
    path: ["maxDays"],
  });

export const itemPhotoInputSchema = z.object({
  id: z.number().int().positive().optional(),
  url: z.string().min(1, "URL ảnh không được để trống"),
  isBaseline: z.boolean().optional(),
});

export const updateItemSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Tiêu đề phải có tối thiểu 3 ký tự")
    .max(200, "Tiêu đề không được vượt quá 200 ký tự")
    .optional(),
  description: z
    .string()
    .trim()
    .max(5000, "Mô tả không được vượt quá 5000 ký tự")
    .nullable()
    .optional(),
  replacementValueVnd: z
    .number()
    .int()
    .positive("Giá trị thay thế phải là số nguyên dương")
    .optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  rateTiers: z.array(rateTierInputSchema).optional(),
  photos: z.array(itemPhotoInputSchema).min(1, "Tin đăng phải có tối thiểu 1 ảnh").optional(),
});

export const itemIdParamSchema = z.object({
  id: z.coerce.number().int().positive("Mã thiết bị không hợp lệ"),
});

export type RateTierInput = z.infer<typeof rateTierInputSchema>;
export type ItemPhotoInput = z.infer<typeof itemPhotoInputSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
