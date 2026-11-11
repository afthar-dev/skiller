/** Every address the e2e stack uses. Override with E2E_* variables if a port is taken. */
const num = (name: string, fallback: number) => Number(process.env[name] ?? fallback);

export const ports = {
  web: num("E2E_WEB_PORT", 3000),
  api: num("E2E_API_PORT", 4300),
  resend: num("E2E_RESEND_PORT", 4310),
  razorpay: num("E2E_RAZORPAY_PORT", 4320),
  pg: num("E2E_PG_PORT", 55432),
  redis: num("E2E_REDIS_PORT", 56379),
  minio: num("E2E_MINIO_PORT", 59000),
};

export const urls = {
  web: `http://localhost:${ports.web}`,
  api: `http://localhost:${ports.api}`,
  resend: `http://127.0.0.1:${ports.resend}`,
  razorpay: `http://127.0.0.1:${ports.razorpay}`,
};

/** The seeded super admin. */
export const SUPER_ADMIN_EMAIL = "admin@skiller.test";
