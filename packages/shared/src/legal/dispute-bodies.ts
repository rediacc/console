/**
 * The body that settles a consumer's dispute with the seller out of court, by the country of the seller. Estonia asks for
 * its name, contact, website and the place of its rules, on the website and in the terms (Consumer Protection Act § 26(2)
 * and (3)), and again when a complaint is refused (§ 26(4)). Read on 2026-12-23: https://www.ttja.ee/en/consumer-disputes-committee
 */
export interface DisputeBody {
  name: string;
  /** The name in English, where the body has one. */
  englishName?: string;
  address: string;
  email?: string;
  phone?: string;
  website: string;
  /** Where the rules of its procedure can be read. */
  rules?: string;
  /** A consumer can turn to it without asking the seller first; else the terms say that the seller does not take part. */
  open: boolean;
}

export const DISPUTE_BODIES: Readonly<Record<string, DisputeBody>> = {
  EE: {
    name: 'Tarbijavaidluste komisjon',
    englishName: 'Consumer Disputes Committee',
    address: 'Endla 10a, 10122 Tallinn, Estonia',
    email: 'avaldus@komisjon.ee',
    phone: '+372 620 1707',
    website: 'https://www.ttja.ee/en/consumer-disputes-committee',
    rules: 'https://www.ttja.ee/en/about-consumer-disputes-committee',
    open: true,
  },
};
