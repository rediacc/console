/**
 * Cloudflare DNS API client for managing DNS records.
 *
 * Used by push-infra to auto-create machine subdomain records.
 * Uses native https module, no external dependencies.
 */

import { request as httpsRequest } from 'node:https';
import { WK_CF_API_BASE } from '@rediacc/shared/config/well-known.generated';

const CF_API_BASE = WK_CF_API_BASE;

interface DnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  ttl: number;
  proxied: boolean;
}

interface CloudflareResponse<T> {
  /** Absent in the answer to a delete. */
  success?: boolean;
  result?: T | null;
  errors?: { code?: number; message?: string }[];
  result_info?: { total_pages?: number };
}

/** Cloudflare answered and said no: a token it does not accept, a permission it lacks, a record it does not take. */
export class CloudflareRefusedError extends Error {
  override name = 'CloudflareRefusedError';
}

/**
 * A "no" (HTTP 401 or 403) in a form that is not Cloudflare's. The way to Cloudflare may answer like that too (a proxy, a
 * sign-in page of the network), so it proves nothing about the token, and what was asked for was not done either.
 */
export class CloudflareUnreadableRefusalError extends Error {
  override name = 'CloudflareUnreadableRefusalError';
}

/** Whether asking again changes nothing until somebody does something about it. */
export function isRefusal(error: unknown): boolean {
  return (
    error instanceof CloudflareRefusedError || error instanceof CloudflareUnreadableRefusalError
  );
}

/** An answer without what the Cloudflare API gives. The text of such an answer is not Cloudflare's and is not shown. */
function unreadable(status: number, missing: string): Error {
  if (status === 401 || status === 403) {
    return new CloudflareUnreadableRefusalError(
      `HTTP ${status} and no answer from Cloudflare that can be read`
    );
  }
  return new Error(`HTTP ${status} and no ${missing} from the Cloudflare API`);
}

/** Answers that say nothing about the token or the record: a limit, a timeout, a fault on the other side. */
function isPassing(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/** The largest page the record list gives. */
const RECORDS_PER_PAGE = 100;

export type DnsAction = 'created' | 'updated' | 'unchanged';

export class CloudflareDnsClient {
  constructor(private readonly token: string) {}

  /** The id of the zone `domain` lies in. */
  async getZoneId(domain: string): Promise<string> {
    const zoneId = await this.findZoneOf(domain);
    if (!zoneId) throw new Error(`Cloudflare zone not found for "${domain}"`);
    return zoneId;
  }

  /**
   * Whether this token may read the zone `domain` lies in: the domain itself or one above it. A token Cloudflare does
   * not accept at all is refused with an error. That a token may read a zone does not prove that it may edit its records.
   */
  async mayReadZoneOf(domain: string): Promise<boolean> {
    return (await this.findZoneOf(domain)) !== undefined;
  }

  /** How many zones the token sees: none, one, or more than one. A token for one domain can do no harm to another. */
  async zonesSeen(): Promise<'none' | 'one' | 'several'> {
    const res = await this.request<{ id: string }[]>(
      'GET',
      '/zones?per_page=5',
      'the list of zones'
    );
    const seen = res.result?.length ?? 0;
    if (seen === 0) return 'none';
    return seen === 1 ? 'one' : 'several';
  }

  /** The closest zone that is `domain` or lies above it, down to names of two labels. */
  private async findZoneOf(domain: string): Promise<string | undefined> {
    const labels = domain.split('.');
    for (let i = 0; i === 0 || i <= labels.length - 2; i++) {
      const zoneId = await this.findZone(labels.slice(i).join('.'));
      if (zoneId) return zoneId;
    }
    return undefined;
  }

  private async findZone(name: string): Promise<string | undefined> {
    const res = await this.request<{ id: string }[]>(
      'GET',
      `/zones?name=${encodeURIComponent(name)}`,
      `the search for zone ${name}`
    );
    return res.result?.[0]?.id;
  }

  async ensureRecord(
    zoneId: string,
    type: string,
    name: string,
    content: string
  ): Promise<DnsAction> {
    const existing = await this.listRecords(zoneId, type, name);

    if (existing.length > 0) {
      const record = existing[0];
      if (record.content === content) {
        return 'unchanged';
      }
      await this.updateRecord(zoneId, record.id, type, name, content);
      return 'updated';
    }

    await this.createRecord(zoneId, type, name, content);
    return 'created';
  }

  /**
   * Search for DNS records matching a name suffix (e.g., all records under "machine.example.com").
   * Uses Cloudflare's .contains search to find records, reads every page of it, then filters by exact suffix match.
   */
  async searchRecordsBySuffix(zoneId: string, nameSuffix: string): Promise<DnsRecord[]> {
    const all: DnsRecord[] = [];
    for (let page = 1; ; page++) {
      const res = await this.request<DnsRecord[]>(
        'GET',
        `/zones/${zoneId}/dns_records?name.contains=${encodeURIComponent(nameSuffix)}&per_page=${RECORDS_PER_PAGE}&page=${page}`,
        `the search for records under ${nameSuffix}`
      );
      const found = res.result ?? [];
      all.push(...found);
      const pages = res.result_info?.total_pages;
      const last = pages === undefined ? found.length < RECORDS_PER_PAGE : page >= pages;
      if (last || found.length === 0) break;
    }
    // Filter to exact suffix match (Cloudflare .contains is substring, not suffix)
    return all.filter((r) => r.name === nameSuffix || r.name.endsWith(`.${nameSuffix}`));
  }

  async deleteRecord(zoneId: string, recordId: string): Promise<void> {
    await this.request<{ id: string }>(
      'DELETE',
      `/zones/${zoneId}/dns_records/${recordId}`,
      'the delete'
    );
  }

  /** The records of exactly this type and name. */
  async listRecords(zoneId: string, type: string, name: string): Promise<DnsRecord[]> {
    const res = await this.request<DnsRecord[]>(
      'GET',
      `/zones/${zoneId}/dns_records?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}`,
      `the search for record ${type} ${name}`
    );
    return res.result ?? [];
  }

  private async createRecord(
    zoneId: string,
    type: string,
    name: string,
    content: string
  ): Promise<void> {
    await this.request<DnsRecord>(
      'POST',
      `/zones/${zoneId}/dns_records`,
      `the new record ${type} ${name}`,
      {
        type,
        name,
        content,
        ttl: 1,
        proxied: false,
      }
    );
  }

  private async updateRecord(
    zoneId: string,
    recordId: string,
    type: string,
    name: string,
    content: string
  ): Promise<void> {
    await this.request<DnsRecord>(
      'PUT',
      `/zones/${zoneId}/dns_records/${recordId}`,
      `the change of record ${type} ${name}`,
      {
        type,
        name,
        content,
        ttl: 1,
        proxied: false,
      }
    );
  }

  /** The one place an answer is judged, so no caller can take a refusal for an empty result. */
  private judge<T>(status: number, text: string, subject: string): CloudflareResponse<T> {
    let answer: CloudflareResponse<T> | null;
    try {
      answer = JSON.parse(text) as CloudflareResponse<T> | null;
    } catch {
      throw unreadable(status, 'JSON');
    }
    if (answer?.success === false) {
      const reasons = (answer.errors ?? []).map((e) => `${e.message} (code ${e.code})`);
      const reason = (reasons.join(', ') || `HTTP ${status}`).replaceAll(this.token, '***');
      if (isPassing(status)) throw new Error(`Cloudflare could not answer: ${reason}`);
      throw new CloudflareRefusedError(`Cloudflare refused ${subject}: ${reason}`);
    }
    if (status >= 400 || answer?.result === undefined) {
      throw unreadable(status, 'result');
    }
    return answer;
  }

  private request<T>(
    method: string,
    path: string,
    subject: string,
    body?: unknown
  ): Promise<CloudflareResponse<T>> {
    return new Promise((resolve, reject) => {
      const url = new URL(CF_API_BASE + path);
      const postData = body ? JSON.stringify(body) : undefined;

      const req = httpsRequest(
        {
          hostname: url.hostname,
          path: url.pathname + url.search,
          method,
          headers: {
            Authorization: `Bearer ${this.token}`,
            'Content-Type': 'application/json',
            ...(postData ? { 'Content-Length': Buffer.byteLength(postData) } : {}),
          },
          timeout: 15_000,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            try {
              resolve(
                this.judge<T>(res.statusCode ?? 0, Buffer.concat(chunks).toString(), subject)
              );
            } catch (error) {
              reject(error);
            }
          });
          res.on('error', reject);
        }
      );

      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Cloudflare API request timeout'));
      });

      if (postData) req.write(postData);
      req.end();
    });
  }
}
