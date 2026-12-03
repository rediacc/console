#!/usr/bin/env npx tsx
/**
 * Subscription Schema Generator
 *
 * Generates a JSON schema snapshot from TypeScript subscription types.
 * This snapshot is used by Go tests to validate schema consistency.
 *
 * Usage:
 *   npx tsx packages/shared/scripts/generate-subscription-schema.ts
 *   npm run generate:subscription-schema
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

// Get directory paths
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const subscriptionDir = path.join(__dirname, '../src/subscription');

// Default is the tracked file, so a developer regenerating the schema by hand keeps the behaviour the error messages tell them to expect.
//
// SUBSCRIPTION_SCHEMA_OUT redirects the write, which exists for CI: the up-to-date check only needs something to DIFF against, and regenerating in place made a quality gate write a tracked file while the gate pool read the same tree in parallel. Writing somewhere else is the fix that removes the race rather than scheduling around it.
const outputPath = process.env.SUBSCRIPTION_SCHEMA_OUT
  ? path.resolve(process.env.SUBSCRIPTION_SCHEMA_OUT)
  : path.join(subscriptionDir, 'schema.generated.json');

// Import subscription constants dynamically to get actual values
import {
  PLAN_FEATURES,
  PLAN_LIMITS,
  PLAN_ORDER,
  SUBSCRIPTION_CONFIG,
} from '../src/subscription/constants.js';

/**
 * Schema definition types
 */
interface FieldDef {
  type: 'string' | 'number' | 'boolean' | 'object';
  jsonKey: string;
  optional?: boolean;
  nestedType?: string;
}

interface TypeDef {
  kind: 'enum' | 'struct';
  values?: string[];
  fields?: Record<string, FieldDef>;
}

interface SchemaConstants {
  gracePeriodDays: number;
  degradedPlan: string;
  schemaVersion: number;
  checkInIntervalHours: number;
  planResources: Record<string, Record<string, number>>;
  planFeatures: Record<string, Record<string, boolean>>;
}

interface SubscriptionSchema {
  version: number;
  generatedAt: string;
  types: Record<string, TypeDef>;
  constants: SchemaConstants;
}

/**
 * Define the schema based on TypeScript types
 */
function generateSchema(): SubscriptionSchema {
  const schema: SubscriptionSchema = {
    version: 1,
    generatedAt: new Date().toISOString(),
    types: {
      PlanCode: {
        kind: 'enum',
        values: [...PLAN_ORDER],
      },
      SubscriptionStatus: {
        kind: 'enum',
        values: ['ACTIVE', 'INACTIVE', 'EXPIRED', 'SUSPENDED', 'GRACE'],
      },
      FeatureFlags: {
        kind: 'struct',
        fields: {
          permissionGroups: { type: 'boolean', jsonKey: 'permissionGroups' },
          ceph: { type: 'boolean', jsonKey: 'ceph' },
          queuePriority: { type: 'boolean', jsonKey: 'queuePriority' },
          advancedAnalytics: { type: 'boolean', jsonKey: 'advancedAnalytics' },
          prioritySupport: { type: 'boolean', jsonKey: 'prioritySupport' },
          auditLog: { type: 'boolean', jsonKey: 'auditLog' },
          advancedQueue: { type: 'boolean', jsonKey: 'advancedQueue' },
          customBranding: { type: 'boolean', jsonKey: 'customBranding' },
          dedicatedAccount: { type: 'boolean', jsonKey: 'dedicatedAccount' },
          socialSignIn: { type: 'boolean', jsonKey: 'socialSignIn' },
          orgSso: { type: 'boolean', jsonKey: 'orgSso' },
          verifiedDomains: { type: 'boolean', jsonKey: 'verifiedDomains' },
          jitProvisioning: { type: 'boolean', jsonKey: 'jitProvisioning' },
          ssoEnforcement: { type: 'boolean', jsonKey: 'ssoEnforcement' },
          scim: { type: 'boolean', jsonKey: 'scim' },
          groupMapping: { type: 'boolean', jsonKey: 'groupMapping' },
        },
      },
      SubscriptionData: {
        kind: 'struct',
        fields: {
          version: { type: 'number', jsonKey: 'version' },
          subscriptionId: { type: 'string', jsonKey: 'subscriptionId' },
          organizationId: { type: 'number', jsonKey: 'organizationId' },
          customerId: { type: 'string', jsonKey: 'customerId' },
          planCode: { type: 'string', jsonKey: 'planCode', nestedType: 'PlanCode' },
          status: { type: 'string', jsonKey: 'status', nestedType: 'SubscriptionStatus' },
          issuedAt: { type: 'string', jsonKey: 'issuedAt' },
          expiresAt: { type: 'string', jsonKey: 'expiresAt' },
          lastCheckIn: { type: 'string', jsonKey: 'lastCheckIn' },
          gracePeriodEnds: { type: 'string', jsonKey: 'gracePeriodEnds' },
          maxRepositorySizeGb: { type: 'number', jsonKey: 'maxRepositorySizeGb' },
          maxRepoLicenseIssuancesPerMonth: {
            type: 'number',
            jsonKey: 'maxRepoLicenseIssuancesPerMonth',
          },
          maxCpusPerMachine: { type: 'number', jsonKey: 'maxCpusPerMachine', optional: true },
          features: { type: 'object', jsonKey: 'features', nestedType: 'FeatureFlags' },
          maxActivations: { type: 'number', jsonKey: 'maxActivations' },
          activationCount: { type: 'number', jsonKey: 'activationCount' },
          sequence: { type: 'number', jsonKey: 'sequence' },
          prevChainHash: { type: 'string', jsonKey: 'prevChainHash' },
          issuedByEmail: { type: 'string', jsonKey: 'issuedByEmail', optional: true },
          companyName: { type: 'string', jsonKey: 'companyName', optional: true },
        },
      },
      SignedSubscriptionBlob: {
        kind: 'struct',
        fields: {
          payload: { type: 'string', jsonKey: 'payload' },
          signature: { type: 'string', jsonKey: 'signature' },
          publicKeyId: { type: 'string', jsonKey: 'publicKeyId' },
          chainHash: { type: 'string', jsonKey: 'chainHash', optional: true },
        },
      },
      CachedSubscriptionData: {
        kind: 'struct',
        fields: {
          planCode: { type: 'string', jsonKey: 'planCode', nestedType: 'PlanCode' },
          status: { type: 'string', jsonKey: 'status', nestedType: 'SubscriptionStatus' },
          maxRepositorySizeGb: { type: 'number', jsonKey: 'maxRepositorySizeGb' },
          maxRepoLicenseIssuancesPerMonth: {
            type: 'number',
            jsonKey: 'maxRepoLicenseIssuancesPerMonth',
          },
          features: { type: 'object', jsonKey: 'features', nestedType: 'FeatureFlags' },
          expiresAt: { type: 'string', jsonKey: 'expiresAt' },
          gracePeriodEnds: { type: 'string', jsonKey: 'gracePeriodEnds' },
        },
      },
      OrganizationSubscription: {
        kind: 'struct',
        fields: {
          signedBlob: {
            type: 'object',
            jsonKey: 'signedBlob',
            nestedType: 'SignedSubscriptionBlob',
            optional: true,
          },
          cachedData: {
            type: 'object',
            jsonKey: 'cachedData',
            nestedType: 'CachedSubscriptionData',
            optional: true,
          },
        },
      },
    },
    constants: {
      gracePeriodDays: SUBSCRIPTION_CONFIG.gracePeriodDays,
      degradedPlan: SUBSCRIPTION_CONFIG.degradedPlan,
      schemaVersion: SUBSCRIPTION_CONFIG.schemaVersion,
      checkInIntervalHours: SUBSCRIPTION_CONFIG.checkInIntervalHours,
      planResources: PLAN_LIMITS,
      planFeatures: PLAN_FEATURES as unknown as Record<string, Record<string, boolean>>,
    },
  };

  return schema;
}

/**
 * Main entry point
 */
function main(): void {
  const schema = generateSchema();

  // Remove generatedAt for deterministic output (avoids unnecessary diffs)
  const outputSchema = { ...schema };
  delete (outputSchema as Record<string, unknown>).generatedAt;

  const json = JSON.stringify(outputSchema, null, 2);
  // tree-write: safe outputPath is $SUBSCRIPTION_SCHEMA_OUT when set; subscription_schema.py always sets it to a TemporaryDirectory
  fs.writeFileSync(outputPath, json + '\n');

  console.log(`✓ Generated subscription schema: ${outputPath}`);
  console.log(`  Types: ${Object.keys(schema.types).join(', ')}`);
  console.log(
    `  Constants: gracePeriodDays=${schema.constants.gracePeriodDays}, degradedPlan=${schema.constants.degradedPlan}`
  );
}

main();
