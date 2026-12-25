import { z } from "zod";
import { text } from "@/modules/documents/schema";
import { adminUsername } from "./admin-username";

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address").max(254));
const newPassword = z.string().min(10, "Use at least 10 characters").max(128, "Use at most 128 characters");
const code = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code");
const name = text(80).refine((value) => value.length > 0, "Enter your name");

export const registerSchema = z.object({ name, email, password: newPassword });
export const verifySchema = z.object({ code });
const password = z.string().min(1, "Enter your password").max(128);
export const loginSchema = z.object({ email, password });
export const adminLoginSchema = z.object({ key: z.string().max(128), username: adminUsername, password });
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ code, password: newPassword });
export const accountSchema = z.object({ name });
export const changePasswordSchema = z.object({ currentPassword: z.string().max(128).default(""), newPassword });
