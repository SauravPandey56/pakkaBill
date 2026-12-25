import { z } from "zod";
import {
  accountNumberField, emailField, gstinField, ifscField, phoneField, stateCodeField, text, upiField,
} from "@/modules/documents/schema";

export const businessSchema = z.object({
  name: text(120).refine((value) => value.length > 0, "Enter your business name"),
  // Lines as in a document, which these are copied into.
  address: text(400, 8).default(""),
  stateCode: stateCodeField,
  gstin: gstinField,
  email: emailField,
  phone: phoneField,
  bankName: text(80).default(""),
  accountName: text(120).default(""),
  accountNumber: accountNumberField,
  ifsc: ifscField,
  upiId: upiField,
  signatoryName: text(80).default(""),
  invoicePrefix: z.string().trim().regex(/^[A-Za-z0-9/-]{0,10}$/, "Up to 10 letters, digits, - or /").default("INV-"),
  defaultTerms: text(300, 4).default(""),
  defaultNotes: text(1000, 25).default(""),
  brandColor: z.string().trim().toLowerCase().regex(/^$|^#[0-9a-f]{6}$/, "Use a colour like #1a4f8b").default(""),
}).superRefine((value, ctx) => {
  if (value.gstin && value.gstin.slice(0, 2) !== value.stateCode) {
    ctx.addIssue({ code: "custom", path: ["stateCode"], message: "This state does not match the first two digits of your GSTIN" });
  }
});

export type BusinessInput = z.infer<typeof businessSchema>;
