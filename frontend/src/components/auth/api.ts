import type { components } from "@/lib/api/schema";
import { request } from "@/lib/api/browser";

type S = components["schemas"];
export type OtpPurpose = S["OtpPurpose"];
export type SendOtpOut = S["SendOtpOut"];
export type UserOut = S["UserOut"];

/** Auth so'rovlari Next.js'ning `/api/auth/*` route'lariga ketadi (tokenlar cookie'ga yoziladi). */
export const authApi = {
  sendOtp: (phone: string, purpose: OtpPurpose) =>
    request<SendOtpOut>("/api/auth/send-otp", { method: "POST", json: { phone, purpose } }),
  verifyOtp: (phone: string, code: string) =>
    request<{ user: UserOut }>("/api/auth/verify-otp", { method: "POST", json: { phone, code } }),
  login: (phone: string, password: string) =>
    request<{ user: UserOut }>("/api/auth/login", { method: "POST", json: { phone, password } }),
  register: (data: S["RegisterIn"]) =>
    request<{ user: UserOut }>("/api/auth/register", { method: "POST", json: data }),
  resetPassword: (data: S["ResetPasswordIn"]) =>
    request<void>("/api/auth/reset-password", { method: "POST", json: data }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
};
