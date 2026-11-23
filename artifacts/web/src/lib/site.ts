// Public-site constants. Change these in one place.

/** Replace with the live App Store listing URL once it is public. */
export const APP_STORE_URL = "#app-store-coming-soon";
export const APP_STORE_ID = "6791305774";

export const PRODUCTION_URL = "https://333lives.app/";
export const COMPANY_NAME = "333 Lives Enterprises LLC";
export const COPYRIGHT_YEAR = 2027;
export const SUPPORT_EMAIL = "support@333lives.app";
/** Replaced at publish time. */
export const PUBLISH_DATE = "{{PUBLISH_DATE}}";

/** Founder portrait slot. Set to a public asset path (e.g. "/assets/founder.jpg") when ready. */
export const FOUNDER_IMAGE_URL: string | null = null;

export const asset = (path: string) =>
  `${import.meta.env.BASE_URL.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
