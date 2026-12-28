/** The roles listed under /<lang>/work-with-us. The build switch that opens the area is careers-switch.ts. */
import { CAREERS_SEGMENT } from './careers-switch';

/** The page of the design partners, /<lang>/design-partners. */
export const DESIGN_PARTNERS_SEGMENT = 'design-partners';

/** The person who answers, as they chose to appear on both pages. */
export const FOUNDER = {
  name: 'Muhammed Fatih Bayraktar',
  photo: '/assets/images/founder.webp',
  profile: 'https://www.linkedin.com/in/muhammed-fatih-bayraktar/',
} as const;

export interface CareersRole {
  /** The role's branch in the catalog: `pages.workWithUs.roles.<id>`. */
  id: 'referral' | 'agent';
  /** The last part of the address. */
  slug: string;
}

export const CAREERS_ROLES: readonly CareersRole[] = [
  { id: 'referral', slug: 'referral-partner' },
  { id: 'agent', slug: 'sales-agent' },
];

export const CAREERS_ROLE_SLUGS: readonly string[] = CAREERS_ROLES.map((role) => role.slug);

export function careersRole(slug: string): CareersRole {
  const role = CAREERS_ROLES.find((entry) => entry.slug === slug);
  if (!role) throw new Error(`Unknown careers role "${slug}"`);
  return role;
}

export function careersHref(lang: string, id?: CareersRole['id']): string {
  const base = `/${lang}/${CAREERS_SEGMENT}`;
  if (id === undefined) return base;
  const role = CAREERS_ROLES.find((entry) => entry.id === id);
  if (!role) throw new Error(`Unknown careers role "${id}"`);
  return `${base}/${role.slug}`;
}

/** The shape of a titled entry in the catalog's careers lists. */
export interface CareersItem {
  title: string;
  body: string;
}
