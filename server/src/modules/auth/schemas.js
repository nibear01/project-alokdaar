import { z } from 'zod';






// ============================================================================
// RULES FOR EVERY AUTH FORM
// CODE SEGMENT 376 - a new sign-up field: add it here, in insertUser() (repository.js), in a new migration and in
//          client/src/common/pages/Register.jsx.
// ============================================================================
// toLowerCase() on the email makes "A@x.com" and "a@x.com" the same account.
// Must be sent: name, email, password, role. May be left out: phone, locale.
export const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  role: z.enum(['student', 'provider', 'donor'], {
    errorMap: () => ({ message: 'Role must be student, provider or donor' }),
  }),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s\-()]{7,20}$/, 'Invalid phone number')
    .optional()
    .or(z.literal('')),
  locale: z.enum(['en', 'bn']).optional().default('en'),
});




// Must be sent: email, otp, password.
export const verifyOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  password: z.string().min(1, 'Password is required').max(128),
});

// Must be sent: email.
export const resendOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

// Must be sent: email.
export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

// Must be sent: email, otp, password.
export const resetPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  otp: z.string().trim().regex(/^\d{6}$/, 'Code must be 6 digits'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

// Must be sent: email, password.
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});






// ============================================================================
// RUN A SCHEMA
// ============================================================================
/** Parse body or throw a 400 with the standard error envelope. */
export function validate(schema, data) {
  const result = schema.safeParse(data);

  if (!result.success) {
    const err = new Error('Validation failed');
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    err.details = result.error.flatten().fieldErrors;
    throw err;
  }

  return result.data;
}
