import "server-only";
import createClient from "openapi-fetch";
import { env } from "@/lib/env";
import { toApiError } from "./errors";
import type { paths } from "./schema";

/**
 * Next.js serveridan backend'ga so'rov yuboruvchi klient.
 *
 * `paths` turi backend'ning OpenAPI sxemasidan yaratilgan (`npm run api:pull && npm run api:types`),
 * shuning uchun yo'l, query parametrlar va javob turlari backend bilan bir xil:
 * backend'da maydon nomi o'zgarsa, frontend build'i xato beradi.
 */
export const api = createClient<paths>({ baseUrl: env.API_ORIGIN });

type Result<T> = { data?: T; error?: unknown; response: Response };

/** openapi-fetch natijasini "ma'lumot yoki ApiError" ga aylantiradi. */
export async function unwrap<T>(request: Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await request;
  if (!response.ok) throw toApiError(response.status, error);
  return data as T;
}
