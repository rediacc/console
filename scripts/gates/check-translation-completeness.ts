#!/usr/bin/env node
/**
 * Translation Completeness Check
 *
 * Validates that translations are actually translated (not just English placeholders).
 * This complements check-translation-hashes.ts which only checks hash freshness.
 *
 * Checks:
 * 1. All languages have all keys (sync check)
 * 2. Non-English files don't have English values (untranslated placeholders)
 * 3. What a language leaves to English is one of the parts of scripts/lib/english-for-now.ts, and left out as a whole
 * 4. No page of a customer or a partner takes a text from a file that only the operator reads
 *
 * Usage:
 *   npx tsx scripts/gates/check-translation-completeness.ts
 *   npm run check:i18n:completeness
 *   npx tsx scripts/gates/check-translation-completeness.ts --locale pl
 *
 * Without `--locale` it judges the open languages: a hidden one may be half written, and two writers never wait for
 * each other. With `--locale` it judges that one language alone, hidden or open, and a tree without it is red.
 *
 * Exit codes:
 *   0 - All translations are complete
 *   1 - Some translations are missing or untranslated
 *
 * ---- gate ----
 * step: Translation completeness
 * needs: node, submodules
 * id: check:ci-i18n-completeness
 * lane: quality-i18n
 * ---- end gate ----
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LOCALE, isKnownLocale, isSiteLocale, SITE_LOCALES } from '@rediacc/locales';
import {
  halfLeftToEnglish,
  type LocaleSet,
  leftToEnglish,
  operatorTextsElsewhere,
} from '../lib/english-for-now.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { truncatedLines } from '../lib/findings-report.js';
import { type Glossary, readGlossary, sameWordsInBoth } from '../lib/glossary.js';
import { readLocaleList } from '../lib/locale-list.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { requireSubmodule, submodulePath, submoduleRoot } from '../lib/submodule-presence.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Configuration
const MAX_UNTRANSLATED_PERCENT = 0; // Error if ANY strings are untranslated - all must be translated
const MIN_STRING_LENGTH = 4; // Only check strings longer than this (skip "OK", "No", etc.)

// Strings that are intentionally the same across languages (brand names, technical terms)
const ALLOWED_IDENTICAL = new Set([
  // Category names (kept in English across all locales for sidebar grouping)
  'Reference',
  'Concepts',
  'Guides',
  'Tutorials',
  'Volume',
  'Downloads',
  'Professional',
  // Common loanwords used identically in many languages
  'Newsletter',
  // 'Compliance' is the established term in this catalog's own German, and the count is not close: 45 de values already use the loanword against 1 using 'Konformität'. It is also the ordinary word in German regulatory writing. Added on 2026-08-19 because the gate was pushing a translator AWAY from the site's own convention: unable to edit this file, they reached for 'Konformität'
  // purely to avoid an identical-value finding, which would have left one tag label disagreeing with 45 sibling strings. A gate that makes correct copy fail is a gate that gets written around.
  'Compliance',
  // 'Migration' for the same reason and on its own count: 23 German values already use the EN-identical singular against 3 using 'Migrationen'. Deliberately NOT added for French, where the same count is 4 against 2: six data points is a split, not a convention, and an allowlist entry added on a coin-flip is how an allowlist stops meaning anything. The French tag keeps its plural
  // until there is evidence either way.
  'Migration',
  // Partner-program tier badge names. Several locales (it/ja/pt/ru/zh/tr) keep these in English because their existing cross-reference copy
  // embeds the English names ("livello Registered", "Silver ortağın...");
  // 'Gold' is already exempt via MIN_STRING_LENGTH. Locales that fully localized the tier vocabulary (ar/de/es/et/fr/ko) translate them and are unaffected by this allowlist.
  'Registered',
  'Silver',
  'Platinum',
  // Pure-formatting strings (bullet prefix + JSON-Pointer placeholder) — the rendered pointer is the meaningful content, not the bullet glyph.
  '  • {{pointer}}',
  // Generated command title banner — brand name + untranslated program name.
  'rdc config edit — {{name}} (v{{version}})',
  // Brand names
  'Rediacc',
  'Rediaccfile',
  'Renet',
  'Node.js',
  'GitHub',
  'Docker',
  'Kubernetes',
  'VS Code',
  'Visual Studio Code',
  'Stripe',
  'rediacc',
  'Intel',
  'Oracle',
  'Azure',
  // Tool names shown as doctor check labels (`rdc doctor` Tools section); proper nouns like Docker above.
  'OpenTofu',
  'rsync',
  // OS / platform names — kept identical across all locales (proper nouns)
  'Linux',
  'macOS',
  'Windows',
  'docker',
  'Enterprise',
  // IT anglicisms commonly retained across locales (especially in DE/FR/IT/PT IT industry)
  'Multi-Cloud',
  'MULTI-CLOUD',
  'Failover',
  'Backup',
  'Clustering',
  'Standard',
  'Priority',
  'General',
  'Legal',
  'Brew',
  'brew',
  'apt',
  'Backblaze',
  'Cloudflare',
  'Ceph',
  // WebAuthn/FIDO2 term kept untranslated by locales that follow the same convention as Apple/Google/Microsoft account UIs in that language (e.g. German). "Password" is likewise an established loanword in some locales (e.g. Italian, where "password" is standard tech vocabulary with no dedicated native translation in common use — confirmed consistent throughout it/settings.json).
  'Passkey',
  'Password',
  // Storage provider brand names (keep as-is globally)
  'Dropbox',
  '1Fichier',
  'FileFabric',
  'HiDrive',
  'Jottacloud',
  'Koofr',
  'Linkbox',
  'Mail.ru Cloud',
  'OpenDrive',
  'pCloud',
  'PikPak',
  'Pixeldrain',
  'QingStor',
  'Quatrix',
  'Storj',
  'Uloz.to',
  'Uptobox',
  'Wasabi',
  'GoFile',
  'Seafile',
  'SugarSync',
  'WebDAV',
  // Operating systems
  'Linux',
  'macOS',
  'Windows',
  'Ubuntu',
  'Debian',
  // CLI command strings (not translatable)
  'rdc subscription login',
  // Status line format strings (placeholder-only)
  '  - {{repositoryGuid}}: {{freshness}}{{hardExpirySuffix}}',
  // Technical acronyms
  'SSH',
  'API',
  'URL',
  'JSON',
  'YAML',
  'CSV',
  'UUID',
  'ID',
  'IP',
  'TCP',
  'UDP',
  'HTTP',
  'HTTPS',
  'WebSocket',
  'OAuth',
  'JWT',
  'TOTP',
  'QR',
  'PDF',
  'CLI',
  'GUI',
  'ARM',
  'AMD64',
  'x64',
  'x86',
  'RBD',
  'OSD',
  'MON',
  'MDS',
  'RADOS',
  'CRUSH',
  // Technical terms often kept in English
  'Terminal',
  'Cluster',
  'Clone',
  'Snapshot',
  'Image',
  'Pool',
  'Pools',
  'Token',
  'Datastore',
  'Disk',
  'Memory',
  'Status',
  // Console table column headers (columnLabel_*) kept as loanwords/cognates by several locales for the same reasons documented alongside the mirror
  // entries in eslint.config.js's account-web extraUntranslatedPatterns:
  // "Commit" has no established local translation in any of the first 12 locales (every CLI translation keeps it untranslated); "Backend"/"Provider" are
  // loanwords in de/es/fr/it/pt matching packages/cli's own translations;
  // "Repository" is Italian's own established word for the concept (navRepos/reposEmpty in this same console.json use it identically).
  'Commit',
  'Backend',
  'Provider',
  'Repository',
  // International words (same or very similar across languages)
  'Online',
  'Failover',
  // Found 2026-08-31 wiring packages/shared/src/i18n/locales into this gate for the first time: 'Information' is the correct spelling in German and French too (not a leftover English placeholder), and 'Total' is the correct word in Spanish, French and Portuguese (all three use it identically, unlike German's 'Gesamt').
  'Information',
  'Total',
  'Rollback',
  'Installation',
  'Description',
  'Error',
  'VS Code Integration',
  'System',
  'Region',
  'Version',
  'Global',
  'Local',
  'Hostname',
  'Kernel',
  'Machine',
  'Machines',
  'machines',
  'Important',
  'Actions',
  'Action',
  'Simple',
  'Message',
  'Configuration',
  'Ports',
  'Interface',
  'Model',
  'Services',
  'services',
  // French cognate (destination/destinations spelled identically in both languages); French CLI translations of the same backup-destination concept already keep it identical ("Destinations :").
  'Destinations',
  'Accessible',
  'Grand',
  'plugin',
  'plugins',
  'image',
  'clone',
  // Package manager / installer names (kept in English globally)
  'APT',
  'DNF',
  'Homebrew',
  'AppImage',
  'Downloads',
  'Contact',
  'Solutions',
  'Legal',
  'General',
  'Professional',
  'Repositories',
  'docker',
  'section',
  // International words identical across many languages
  'Infrastructure',
  'Standard',
  'Binary',
  'Documentation',
  'Platform',
  'Cookies',
  'Priority',
  'Premium',
  'Enterprise',
  // Universal short UI labels (with and without trailing colon)
  'Plan:',
  'Plan: {{planCode}}',
  'Status:',
  'Tier default:',
  '(tier default)',
  // Cryptography / on-premise technical labels (kept English globally)
  'Genesis hash:',
  'Genesis sequence:',
  // Format strings with placeholder + unit suffix - language-neutral
  '{{days}}d',
  '(max {{days}}d).',
  // File extension labels (kept English)
  'Download .json',
  'Multi-Cloud',
  'MULTI-CLOUD',
  // Solution page technical terms
  'BTRFS COW',
  'AES-256-GCM',
  'SHA-256',
  'AES-256',
  'Live',
  'Down',
  // Release channel names (kept in English globally — "Stable" is a loanword in many languages)
  'Stable',
  // ROI calculator
  'SMB',
  'ROI Calculator',
  'Mid-Market',
  'Large Enterprise',
  // Persona page identifiers
  'CTO',
  'ARCHITECTURE',
  // Architecture / download labels (technical, not translated)
  'Intel (x64)',
  'ARM64',
  'ARMv7',
  'Apple Silicon (ARM64)',
  'Rediacc Desktop & CLI',
  // Package manager labels (brand names + OS names)
  'Debian/Ubuntu (.deb)',
  'APT (Debian / Ubuntu)',
  'DNF (Fedora / RHEL)',
  'Homebrew (macOS / Linux)',
  // Platform/OS names (universally recognized, not translated)
  'Linux',
  'macOS',
  'Windows',
  'Binary',
  'Enterprise',
  'docker',
  // Pricing plan names kept as proper nouns in every locale (Professional and Enterprise are listed above).
  // 'Community' is retired as a public name (operator 2026-12-16): the Free plan's name is translated.
  'Business',
  'Emergency',
  // The account portal's name in the site header (operator 2026-12-16): Latin-script locales keep "Dashboard" as the
  // UI term; ja/ko/zh/ar/ru use their standard native word, kept distinct from the in-portal "Console".
  'Dashboard',
  // The pricing page's vendor comparison (market.items): the vendors' own plan and product names, a citation, and
  // "Snapshots" with a region, the established loanword in de, es and pt.
  'Community Edition',
  'Coolify Cloud',
  'Hobby',
  'Growth',
  'Basic',
  'Unlimited',
  'Amazon S3 Pricing 2024',
  'Snapshots',
  'Snapshots, Frankfurt',
  'Snapshots, N. Virginia',
  // Slider end values and counts on the pricing page: a symbol and a number, or the loanword "app" (es, it, pt)
  '>{{n}}',
  '{{n}}+',
  '{{n}} apps',
  '{{n}} GB per app',
  '1 app',
  '1 machine',
  '{{n}} machines',
  // Brand tagline and sign-off (must remain identical across all locales)
  'Rediacc — Clone Production. Break Nothing⚡',
  '— Rediacc',
  // Security email format strings (technical label + placeholder, language-neutral)
  'IP: {{value}}',
  // AI security product name (brand, not translated)
  'AI Pentesting',
  // Container/repo count labels in visual diagrams (technical measurement)
  '4 repos',
  '380 GB total',
  // Always-on labels (technical availability term)
  'ALWAYS-ON',
  'Always-On',
  // Self-hosted deployment label (technical term used globally)
  'Self-hosted / on-premises',
  // Website label (identical in European Portuguese)
  'Website',
  // SSH alias messages (contain fixed path ~/.ssh/config_rediacc and brand alias rediacc-- — kept English)
  'Wrote SSH alias rediacc--{{name}} to ~/.ssh/config_rediacc',
  'Failed to write SSH alias (non-fatal): {{error}}',
  'Removed SSH alias rediacc--{{name}}',
  // License recovery error messages — contain CLI commands and technical terms kept in English
  'Your subscription token is not ready. Run: rdc subscription login, then retry.',
  'Repositories were found on {{machine}} but none are tracked in your local config. Run: rdc config repository list and ensure the repo entries exist, then retry.',
  'The account server rejected license issuance for the repository. First error: {{error}}. Run: rdc subscription refresh repo --name <repo> -m {{machine}} for details.',
  'Subscription token is not ready. Run: rdc subscription login. Deploy to {{machine}} skipped.',
  // "Sandbox" is already an established loanword in es/fr/tr: each of those locales keeps it untranslated in admin.json's sandboxModeLabel/ sandboxModeSubtitle ("Modo sandbox" / "Mode sandbox" / "Sandbox Modu"). common.json's sandboxLabel is the same word, same locales, same choice.
  'Sandbox',
  // RPO / RTO is a disaster-recovery industry acronym pair. Most locales that translate this key keep the acronym itself untranslated (de/ja/zh/pt/ru/it all use "RPO/RTO" verbatim, only adding a translated descriptor for ko/et/ar). es/fr/tr keep the acronym pair exactly as written in English, spaces included.
  'RPO / RTO',
  // Plural forms of "Cluster"/"Datastore" (singular forms are already allowlisted above). fr/console.json's own body strings already treat both as untranslated loanwords in the singular (clustersEmpty: "Aucun cluster...", datastoresEmpty: "Aucun datastore...", columnLabel_cluster: "Cluster"), so the plural sidebar titles/nav labels follow the same established French convention.
  'Clusters',
  'Datastores',
  // French cognate: "communication"/"communications" is spelled identically in French and English; settings.json's notificationsPageTitle uses the correct native French word, which happens to match.
  'Communications',
  // tr/admin.json already keeps "Lead Magnet" as an English loanword elsewhere in the same leadMagnets block (pageTitle: "Lead Magnet İndirmeleri", failedError: "Lead magnet indirmeleri yüklenemedi."), so the short magnetLabel column header ("Magnet") follows the same established convention rather than introducing a different Turkish term.
  'Magnet',
]);

/**
 * Values that may stay English-identical in ONE locale only. "1. Introduction" is correct French
 * (the numbered legal-page section title of privacyPolicy/cookiePolicy/telemetryPolicy); in any
 * other locale the same value is an untranslated title. Matched by exact value, so
 * "1. Definitions" and every other numbered title is still reported.
 */
/**
 * Values that may stay English-identical under ONE key, in every locale. 'Custom' is never a plan name (the plan is Enterprise, operator 2026-12-16); the one key left is the Enterprise comparison cell, where 'Custom' is a quantity (a quoted licence count), kept identical since 2026-12-03 when ten locales still carried the retired '25+'/'50+' figure and check-locale-only-edits admitted no fix but a restore to the English value. Under any other key an identical 'Custom' is an untranslated label.
 */
const ALLOWED_IDENTICAL_BY_KEY: Readonly<Record<string, ReadonlySet<string>>> = {
  'pages.pricing.technicalSummary.values.enterprise.floatingLicenses': new Set(['Custom']),
  // Topics of blog posts whose word many languages share with English (German Monitoring, French Guide, Italian Scenario).
  'pages.blog.words.benchmarks': new Set(['Benchmarks']),
  'pages.blog.words.guide': new Set(['Guide']),
  'pages.blog.words.monitoring': new Set(['Monitoring']),
  'pages.blog.words.performance': new Set(['Performance']),
  'pages.blog.words.postmortem': new Set(['Postmortem']),
  'pages.blog.words.scenario': new Set(['Scenario']),
  'pages.blog.words.selfHosted': new Set(['Self-hosted']),
  'pages.blog.words.tutorial': new Set(['Tutorial']),
  // An id behind the letters ID, which are the word itself in most languages.
  'action.facts.appId': new Set(['ID {{id}}']),
};

const ALLOWED_IDENTICAL_BY_LOCALE: Readonly<Record<string, ReadonlySet<string>>> = {
  // 'Assistant' and 'Notifications' are the French words themselves (the settings dialog's Notifications tab and the sidebar's Assistant item, 2026-11-30); in any other locale the same value is an untranslated label. The partner program pages (2026-12-22) add the French words that English spells the same.
  // Names of cities, in the line on business hours. Each language is listed only where its own spelling is
  // the English one: "Tallinn" also in German, Estonian, French, Italian, Portuguese and Turkish, but Tallin in Spanish;
  // "Berlin" also in German, French and Turkish, but Berliin, Berlín, Berlino and Berlim.
  fr: new Set([
    'Tallinn',
    'Berlin',
    // French has the same word, "la source".
    'Source',
    '1. Introduction',
    'Assistant',
    'Notifications',
    'Actions',
    'Bonus',
    'Agents',
    'Conversation',
    'Correction',
    'Corrections',
    'Date',
    'Direct',
    'Document',
    'Europe',
    'Machines',
    'Note',
    'Sources',
    'Total',
    'Version',
    'Version {{version}}',
    '{{role}}, version {{version}}, {{status}}',
  ]),
  // German takes "Version" from the same root, and a bank code is "BIC (optional)" in both.
  de: new Set([
    'Tallinn',
    'Berlin',
    'BIC (optional)',
    // The word of the German help pages for backups, with the same plural.
    'Backups',
    'Bonus',
    // The usual German label of a button that opens more about one row.
    'Details',
    'Partner',
    'Version',
    'Version {{version}}',
  ]),
  // "Partner" is the word the Spanish pages already use for the program's partners.
  es: new Set(['Partner', 'Partners', '{{count}} partner', '{{count}} partners', 'Total', 'Asia']),
  // "Agent" and "partner" are Estonian words.
  et: new Set(['Tallinn', 'Agent', 'Partner', '{{count}} partner', 'Number']),
  tr: new Set(['Tallinn', 'Berlin', 'Bonus']),
  // "Backups" is the word of the Portuguese help pages.
  // "Freelancer" is the usual Portuguese word beside "trabalhador independente".
  pt: new Set(['Tallinn', 'Backups', 'Freelancer', 'Freelancers', 'Total']),
  // 'Account' is the established Italian UI word (the settings dialog's Account tab, 2026-11-30); Italian portal
  // copy already says "account" in running text.
  it: new Set([
    'Tallinn',
    // The continent has the same name in Italian.
    'Africa',
    'Account',
    'Bonus',
    'Partner',
    'Account: {{name}}',
    '{{count}} partner',
    'Asia',
    'Email',
  ]),
};

// Patterns for strings that should not be translated (placeholders, format strings)
const PLACEHOLDER_PATTERNS: RegExp[] = [
  /placeholder$/i, // Keys ending in "placeholder"
  /\.slug$/, // URL slugs — must remain identical across locales
  /\.slugs?\.\d+$/, // Slug arrays (e.g. companion guide slugs)
  /\.planId$/, // Plan identifier keys (slugs, not translated)
  /\.autoComplete$/, // HTML autocomplete attribute values (browser-standard strings)
  /^https?:\/\//, // URLs
  /^[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]+$/i, // Emails
  /^[a-z0-9.-]+\.(com|net|org|io|me|ru|cn)$/i, // Domains
  /^\d{4,}$/, // Numeric codes like 000000
  /^ocid1\./, // Oracle Cloud IDs
  /^\/[a-z]+\//, // Paths
  /\.(json|yaml|xml|txt|log|conf)$/i, // File extensions
  /^(docker|npm|git|ssh|curl|wget|sudo|rdc)\s/, // Commands
  /\.id$/, // Section anchor IDs (e.g. sections.introduction.id = "introduction")
  /\.cardClass$/, // CSS class names in solution pages
  /\.icon$/, // Icon identifiers
  /\.legend\.\d+\.(?:tone|mark|line|empty)$/, // Diagram legend lookup enums: tone (muted, progress, warning, done, fork, failed) indexes DiagramFigure's class table; mark (arrow, block, ...) goes to entrySwatchMark and line (solid, dashed, struck) / empty (nothing, no-access, not-run) to swatchOf, all against the kit's LEGEND_MARKS and swatch table, so a translated value draws a block or no swatch. Only the legend `text` is displayed, and stays checked
  /^~?[\d.,]+\s?(?:ms|s|%)$/, // A measured value is digits and a unit symbol ("64 ms", "99.96%"), the same in every locale that writes Latin digits
  /\.command$/, // CLI command strings in bottomCta/hero sections
  /\.ctaSlug$/, // CTA slug identifiers for persona pages
  /^~?\$[\d,.]+$/, // Dollar amounts ($0, $990, ~$200, $18,000)
  /^@\w+$/, // Social handles (@rediacc)
  /\.cloneVisual\.\w+\.title$/, // Visual diagram labels (dev-sarah, feature-auth-v2, etc.)
  /\.cloneVisual\.\w+\.status$/, // Visual diagram status labels
  /\.cloneVisual\.arrow\.(label|time)$/, // Visual arrow annotations
  /\.cloneVisual\.\w+\.patchInfo$/, // Patch info strings in visual diagrams
  /\.cloneVisual\.\w+\.size$/, // Size labels in visual diagrams
  /\.calculator\.withResults\.\w+$/, // Calculator result values
  /\.calculator\.withAnnual$/, // Annual calculator values
  /\.techDiff\.rediaccLabel$/, // Rediacc label with technical suffix (brand + tech term)
  /\.imageModal\.indicator$/, // Template format string {{current}} / {{total}}
  /^[\d,]+$/, // Comma-separated numbers (5,000 etc.)
  /\bRediacc\b.*\b(btrfs|CoW|Copy-on-Write|send\/receive)\b/, // Rediacc + technical term combos
  /^\{\{[^}]+\}\}$/, // Template-only strings
  /^[A-Z]\{\{/, // Format strings starting with letter + template
  /^(\{\{[^}]+\}\}[^{a-zA-Z]*)+$/, // Strings composed entirely of template placeholders and punctuation (e.g. "{{a}} / {{b}}", "{{x}}{{y}}")
  /^v\{\{version\}\}$/, // Version format
  /^P\{\{level\}\}/, // Priority format
  /^\s*(Token|Docker|Disk|Memory|Datastore|System):\s*\{\{/, // Status lines with template
  /^  [A-Z][a-z]+:\s*\{\{/, // Indented status lines
  /^  VS Code:\s*\{\{/, // VS Code status line
  /^(Token|Team|Machine|Repository|Platform|Installation|Error):$/, // Simple labels ending with colon
  /^\n?(System|Repositories):$/, // Section headers
  /^  Known Hosts:\s*\{\{/, // Known hosts line
  /^SSH test \{\{/, // SSH test result
  /^Action \(\{\{/, // Action format
  /^\{\{count\}\}\s+\w+$/, // Simple count templates like "{{count}} machines"
  /^\n?Error:\s*\{\{error\}\}$/, // Error templates
  /^minutes$/, // Time unit labels
  /^Cancelling\.\.\.$/i, // Progress indicator
  /^@\w+$/, // Social media handles (@rediacc)
  /^\{\{current\}\}\s*\/\s*\{\{total\}\}$/, // Pagination templates
  /\.id$/, // Keys ending in .id (HTML anchors, must stay English)
  /\.key$/, // Keys ending in .key (metric/data keys)
  /^(Intel|Apple Silicon|ARM)\b/, // Architecture labels
  /^ARM\w*$/, // ARM variants
  /\(x64\)|\(ARM64\)|\(\.deb\)|\(\.rpm\)/, // Architecture/file type suffixes
  /^(APT|APK|DNF|Homebrew|Pacman)\s*\(/, // Package manager labels with OS in parens
  /^Debian\/Ubuntu/, // Distro-specific labels
  /^Rediacc\s+(Desktop|CLI)/, // Product sub-names
  /^\$[\d,]+$/, // Price values like $19,999
  /^[\d,]+$/, // Numeric values like 5,000
  /^\d+\s*(GB|TB|MB|KB)\+?$/, // Storage sizes like 10 GB, 1 TB+
  /\.\w+\.(price|jobsPerMonth|repoSize)$/, // Pricing technical values (key pattern)
  /\.label$/, // Form labels (often identical: "Name *", "Email *")
  /\.autoComplete$/, // HTML autocomplete attribute values (technical standard: "name", "email", "organization", "organization-title")
  /^50\+$/, // Numeric values with plus suffix (plan tier limits)
  /\| Rediacc$/, // Page titles with brand suffix (e.g., "Downloads | Rediacc")
  /^\d+\.\d+\s/, // Numbered sections like "2.4 Cookies"
  /\(portable\)$/, // Technical descriptions like "AppImage (portable)"
  /\(64-bit\)$/, // Architecture labels like "x64 (64-bit)"
  /\.subsections\.\w+\.title$/, // Legal subsection titles (often kept in English)
  /\.badgeLabels\./, // Badge labels (often identical: "Standard", "Priority")
  /^(?=.*\d)[\d.\s]+$/, // Pure numbering like "1.", "2.4", "10.2.1" (no words to translate); at least one digit, so "..." or blanks are not skipped
  /^~?\d+\s+minutes?$/, // Time durations like "~15 minutes", "30 minutes"
  /\.(rpo|rto)$/, // Recovery point/time objective values (technical metrics)
  /\.cardClass$/, // CSS class identifiers (sealed, restored, verified, down, config, compliant)
  /\.icon$/, // Icon identifiers (lock-arrow, refresh-arrow, etc.)
  /\.command$/, // CLI command examples (rdc clone, rdc repo backup, etc.)
  /^\d+\s*GB\s*·/, // Storage with annotation like "380 GB · locked"
  /^~?\$[\d,]+$/, // Currency values like ~$200
  /^\$[\d,]+\/mo$/, // Monthly prices like $4,500/mo, $1,440/mo, $33K/mo, $4.2K/mo
  /^\$[\d,.]+K?\/mo$/, // Monthly prices with K suffix
  /^<\d+\s+min$/, // Time values like <5 min, <4 min
  /^\d+m\s+\d+s$/, // Duration values like 3m 47s, 4m 12s, 3m 12s
  /^\d+\s+min$/, // Duration like 38 min
  /^\d+x\/year$/, // Frequency like 1x/year, 52x/year
  /^(Primary|Secondary)\s*\([a-z]+-[a-z]+-\d+\)$/, // Cloud region labels
  /^(AWS|Hetzner)\s*\([a-z0-9-]+\)$/, // Cloud provider labels with region
  /^(AES-256|SHA-256|AES-256-GCM)$/, // Encryption algorithm names
  /^BTRFS\s+COW$/, // Technical label
  /^Zero-knowledge$/, // Technical concept kept in English
  /^daily-\d{4}-\d{2}-\d{2}$/, // Date-based snapshot names
  /^\d{2}:\d{2}\s+UTC$/, // UTC timestamps
  /\.cloneVisual\.arrow\.time$/, // Visual arrow timing values (technical)
  /^Live$/, // Status labels kept short
  /^Down$/, // Status labels kept short
  /^brew$/, // Package manager command
  /^apt$/, // Package manager command (same across languages)
  /^\d+\/\d+\s+healthy$/, // Health status like 8/8 healthy
  /^dev-sarah$/i, // Example dev environment name
  /^Dev-Sarah$/i, // Example dev environment name
  /^patch-test$/, // Example clone name
  /^(sealed|restored|verified|down|config|compliant)$/, // CSS class values
  /^24\/7$/, // Always-on indicator
  /\.rediaccLabel$/, // Rediacc technical labels (e.g., "Rediacc (btrfs CoW)")
  /^Rediacc\s+\(/, // Rediacc product labels with technical details
  /^Rediacc\s+\w+$/, // Rediacc product sub-labels (e.g., "Rediacc Retention", "Rediacc Verification")
  /\.patchInfo$/, // Patch info display strings (technical, kept in English)
  // ── Array-based keys (newly visible after flatten fix) ── Terminal simulation metadata (structural, not content)
  /\.terminal\.lines\.\d+\.type$/, // "command", "spacer", "check", "status"
  /\.terminal\.lines\.\d+\.prompt$/, // "$"
  /\.terminal\.lines\.\d+\.flag$/, // command flags
  // Explore section identifiers
  /\.explore\.solutions\.\d+\.slug$/, // URL slugs
  /\.explore\.solutions\.\d+\.category$/, // category identifiers
  /\.explore\.solutions\.\d+\.dataCategory$/, // data category identifiers
  // Comparison table symbols
  /\.comparison\.features\.\d+\.values\.\d+$/, // "check", "cross", "rediacc", "dash"
  // Clone visual service names and ports (technical)
  /\.cloneVisual\.\w+\.services\.\d+\.name$/, // "nginx", "api-server", "postgres"
  /\.cloneVisual\.\w+\.services\.\d+\.port$/, // ":8080", ":5432"
  // Provinces of Canada and parts of Ukraine: a name is translated where a language has its own (Neufundland), else kept.
  /^pages\.availability\.areas\.[a-z-]+$/,
  // Citation sources (kept in English)
  /\.statCallouts\.\d+\.source$/, // "Atlassian 2024"
  /\.references\.items?\.\d+\.text$/, // Academic citations and references
  // Testimonial person names
  /testimonials\.items\.\d+\.name$/, // "Marcus R.", "Sarah K."
  // Integration brand names
  /^integrations\.items\.\d+$/, // "PostgreSQL", "MySQL", "Docker"
  // Pipeline visual technical content (git commands, status codes)
  /\.pipelineVisual\.cards\.\d+\.items\.\d+$/, // "branch: feature/auth-v2", "commit: a3f7b2c"
  /\.pipelineVisual\.cards\.\d+\.footer$/, // "webhook → rdc", "285 passed"
  /\.pipelineVisual\.cards\.\d+\.title$/, // "Git Push", "CVE-2026-1234"
  /\.pipelineVisual\.cards\.\d+\.status$/, // "Trigger", "Passed", "Critical"
  // Cost visual environment names (example names)
  /\.costVisual\.\w+\.items\.\d+\.name$/, // "dev-alice", "dev-bob"
  /\.costVisual\.\w+\.items\.\d+\.detail$/, // "idle 16h/day"
  // Logo wall categories Stat/metric numeric values (currencies, percentages, measurements)
  /\.proof\.items\.\d+\.value$/, // "~46 s", measured figure
  /\.statCallouts\.\d+\.number$/, // "$6.9M/yr", "60-80%"
  /\.stats\.\d+\.number$/, // "<5min", "99.99%"
  /^metrics\.items\.\d+\.number$/, // "< 60s", "0 bytes"
  // Terminal technical output (log entries, timestamps, git refs, commands)
  /\.terminal\.lines\.\d+\.value$/, // "feature/auth-v2", "apt upgrade -y"
  /\.terminal\.lines\.\d+\.result$/, // "12/12 passed", "47/47"
  /\.terminal\.lines\.\d+\.pairs\.\d+\.value$/, // "$0.003/hr", "142ms"
  // Pricing comparison symbols and values (✓, —, numeric values — language-neutral)
  /\.comparison\.categories\.\w+\.rows\.\d+\.(community|professional|business|enterprise)$/, // "✓", "—", "100,000+"
  // Terminal log entries with timestamps (audit trail output)
  /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/, // "2026-02-27 02:00:14    system    backup.create..."
  /^── .+ ──$/, // "── Scan #147 (2026-02-27 02:00 UTC) ──"
  /^\{"[a-z]/, // JSON API output: {"success": true, ...}
  // Terminal table headers and data rows (monospaced/aligned output)
  /^[A-Z]{3,}\s{2,}[A-Z]{2,}/, // "POLICY      KEEP    BACKUPS..." table headers
  /^[a-z][a-z0-9]+\s{2,}\d+[ymd]\s{2,}/, // "hipaa       7y      2,555..." table data
  /^(Cipher|Time|Transfer|Period):\s/, // Terminal summary lines
  /Critical:\s*\d+\s*\|\s*High/, // Severity summary lines
  /^→\s+\w+\s+restarted/, // Service restart notifications
  // Timeline step labels (often identical across languages — short technical/UI labels)
  /\.timeline\.(oldSteps|newSteps)\.\d+\.day$/, // "Min 0", "Day 1", "Apr-Nov"
  /\.timeline\.(oldSteps|newSteps)\.\d+$/, // "Backup", "Online", "Spin up"
  // Account portal onboarding splash — step headings and action labels are intentionally
  // kept in English (they mirror the public tutorial headings); title/subtitle are translated.
  /^stepLabels\./,
  /^(goToDashboard|skipToDashboard|docsLink)$/,
];

interface TranslationObject {
  [key: string]: string | TranslationObject | TranslationValue[];
}
type TranslationValue = string | TranslationObject | TranslationValue[];

interface LanguageStats {
  total: number;
  untranslated: number;
  /**
   * The DISPLAY string, rounded to one decimal. Never compared against the threshold:
   * `Number.parseFloat(untranslatedPercent) > 0` was the bug this field caused. See
   * `untranslatedRatio` below.
   */
  untranslatedPercent: string;
  /**
   * The EXACT ratio, unrounded. The verdict is taken from this.
   *
   * THE BUG THIS FIELD FIXES. The threshold test used to read
   * `Number.parseFloat(((untranslated / total) * 100).toFixed(1)) > 0`. `toFixed(1)`
   * rounds, so any count small enough to land under 0.05% became the string "0.0" and
   * compared equal to the threshold -- a PASS. The blind window scales with catalog
   * size: at packages/www's 8,164 English leaves it swallowed up to 4 English-identical
   * values per locale, and at 20,000 leaves it would swallow 9. The gate reported "All
   * translations are complete" over them, and the `else if (untranslated > 0)` branch
   * below quietly downgraded them to a warning, so they were not even visible as a
   * number. A count is an integer; comparing a rounded percentage to zero converts an
   * exact fact into an approximate one for no reason.
   */
  untranslatedRatio: number;
  missing: number;
  missingPercent: string;
  untranslatedKeys: string[];
}

interface CheckResult {
  errors: string[];
  warnings: string[];
  stats?: Record<string, LanguageStats>;
}

function flatten(obj: TranslationObject, prefix = ''): Record<string, TranslationValue> {
  const result: Record<string, TranslationValue> = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const itemKey = `${fullKey}.${i}`;
        const item = value[i];
        if (typeof item === 'string') {
          result[itemKey] = item;
        } else if (typeof item === 'object' && item !== null) {
          Object.assign(result, flatten(item as TranslationObject, itemKey));
        }
      }
    } else if (typeof value === 'object' && value !== null) {
      Object.assign(result, flatten(value as TranslationObject, fullKey));
    } else {
      result[fullKey] = value;
    }
  }
  return result;
}

/** Whether a text is right in a language although it reads as in English. The tool that stamps translations asks here too. */
export function rightAsInEnglish(value: string, key = '', lang = ''): boolean {
  if (ALLOWED_IDENTICAL.has(value)) return true;
  if (ALLOWED_IDENTICAL_BY_LOCALE[lang]?.has(value)) return true;
  if (ALLOWED_IDENTICAL_BY_KEY[key]?.has(value)) return true;
  // Check placeholder patterns
  for (const pattern of PLACEHOLDER_PATTERNS) {
    if (pattern.test(key) || pattern.test(value)) return true;
  }
  return false;
}

const shouldSkipValue = (value: TranslationValue, key = '', lang = ''): boolean =>
  typeof value !== 'string' ||
  value.length <= MIN_STRING_LENGTH ||
  rightAsInEnglish(value, key, lang);

/** The CLDR plural categories `Intl.PluralRules` can select. */
const PLURAL_CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

/**
 * PLURAL GROUPS, in the two shapes the catalogs use. NESTED (the account emails' `tCount`, PLAN-account-notices E1): an English parent whose direct leaves are all CLDR categories, `other` among them, and which holds nothing else. SUFFIX (i18next v4, the account web console): an English `<k>_other` beside `<k>` and/or another `<k>_<cat>`, whose categories are `<k>_<cat>` siblings.
 * Each language holds the categories ITS plural rules select (en one/other, ru one/few/many/other, ja other), so a group's leaves are not mirrored key for key. Which categories a language must hold is check-account-email-templates.ts's job; this gate only stops calling a language-specific category an orphan, or a category the language never selects missing.
 */
interface PluralGroups {
  /** Nested group parents (`emails.notice.items`). */
  nested: Set<string>;
  /** Suffix group bases (`auditTeaserDayCount`, from `auditTeaserDayCount_other`). */
  suffix: Set<string>;
}

function pluralGroupsOf(keys: string[]): PluralGroups {
  const leaves = new Map<string, string[]>();
  const descendants = new Map<string, number>();
  for (const key of keys) {
    const cut = key.lastIndexOf('.');
    if (cut < 0) continue;
    const parent = key.slice(0, cut);
    leaves.set(parent, [...(leaves.get(parent) ?? []), key.slice(cut + 1)]);
    for (let i = key.indexOf('.'); i >= 0; i = key.indexOf('.', i + 1)) {
      const ancestor = key.slice(0, i);
      descendants.set(ancestor, (descendants.get(ancestor) ?? 0) + 1);
    }
  }
  const nested = new Set<string>();
  for (const [parent, names] of leaves) {
    if (
      names.includes('other') &&
      names.every((n) => PLURAL_CATEGORIES.has(n)) &&
      descendants.get(parent) === names.length
    ) {
      nested.add(parent);
    }
  }
  const keySet = new Set(keys);
  const suffix = new Set<string>();
  for (const key of keys) {
    if (!key.endsWith('_other')) continue;
    const base = key.slice(0, -'_other'.length);
    if (!base) continue;
    const hasSibling =
      keySet.has(base) ||
      [...PLURAL_CATEGORIES].some((c) => c !== 'other' && keySet.has(`${base}_${c}`));
    if (hasSibling) suffix.add(base);
  }
  return { nested, suffix };
}

/** The CLDR category `key` holds as a leaf of an English plural group, or null when it is no leaf. */
function pluralCategoryOf(key: string, groups: PluralGroups): string | null {
  const cut = key.lastIndexOf('.');
  if (cut > 0 && groups.nested.has(key.slice(0, cut))) {
    const leaf = key.slice(cut + 1);
    if (PLURAL_CATEGORIES.has(leaf)) return leaf;
  }
  const us = key.lastIndexOf('_');
  if (us > 0 && groups.suffix.has(key.slice(0, us))) {
    const category = key.slice(us + 1);
    if (PLURAL_CATEGORIES.has(category)) return category;
  }
  return null;
}

/** The categories `lang` selects, or null when `lang` is not a valid BCP 47 tag (`pt_BR`). */
function pluralCategoriesOf(lang: string): Set<string> | null {
  try {
    return new Set(new Intl.PluralRules(lang).resolvedOptions().pluralCategories);
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

/**
 * The languages to judge in one tree. `wanted` ones are judged even without a file, because a list read from the disk
 * alone lets a deleted file define its own absence away. A name outside the list of languages is still judged as found.
 */
function languagesToCheck(found: string[], wanted?: readonly string[], only = false): string[] {
  if (!wanted) return found;
  const stray = only ? [] : found.filter((lang) => !isKnownLocale(lang));
  return [...wanted.filter((lang) => lang !== DEFAULT_LOCALE), ...stray];
}

interface LanguageScope {
  wanted: readonly string[];
  /** Judge the wanted languages and nothing else. */
  only: boolean;
  /** The parts that a language leaves to English on purpose (scripts/lib/english-for-now.ts). */
  english?: (lang: string) => string[];
  /** The same parts in a generated tree, which holds the English text itself. */
  generated?: (lang: string) => string[];
  /** The word list of a language: where it gives an English word itself as the translation, the same text is right. */
  glossary?: (lang: string) => Glossary | null;
}

/** In a folder a key carries its file, so that `title` of one file never stands in for `title` of another. */
const inFile = (file: string, key: string): string => `${path.basename(file, '.json')}#${key}`;
const plainKey = (id: string): string => id.slice(id.indexOf('#') + 1);

function checkLocaleDir(
  name: string,
  localeDir: string,
  flatFiles = false,
  scope?: LanguageScope
): CheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Load English translations
  const enKeys: Record<string, TranslationValue> = {};
  let languages: string[];

  if (flatFiles) {
    // Flat layout: {dir}/en.json, {dir}/fr.json, etc.
    const enFile = path.join(localeDir, 'en.json');
    if (!fs.existsSync(enFile)) {
      errors.push(`[${name}] English file not found: ${enFile}`);
      return { errors, warnings };
    }
    const content = JSON.parse(fs.readFileSync(enFile, 'utf-8')) as TranslationObject;
    const flat = flatten(content);
    for (const [key, value] of Object.entries(flat)) {
      enKeys[key] = value;
    }
    languages = fs
      .readdirSync(localeDir)
      .filter((f) => f !== 'en.json' && !f.startsWith('.') && f.endsWith('.json'))
      .map((f) => f.replace('.json', ''));
  } else {
    // Directory layout: {dir}/en/*.json
    const enDir = path.join(localeDir, 'en');
    if (!fs.existsSync(enDir)) {
      errors.push(`[${name}] English locale directory not found: ${enDir}`);
      return { errors, warnings };
    }
    const enFiles = fs.readdirSync(enDir).filter((f) => f.endsWith('.json'));
    for (const file of enFiles) {
      const content = JSON.parse(
        fs.readFileSync(path.join(enDir, file), 'utf-8')
      ) as TranslationObject;
      const flat = flatten(content);
      for (const [key, value] of Object.entries(flat)) {
        enKeys[inFile(file, key)] = value;
      }
    }
    languages = fs
      .readdirSync(localeDir)
      .filter(
        (d) =>
          d !== 'en' && !d.startsWith('.') && fs.statSync(path.join(localeDir, d)).isDirectory()
      );
  }

  languages = languagesToCheck(languages, scope?.wanted, scope?.only);

  const totalEnKeys = Object.keys(enKeys).length;
  const enPluralGroups = pluralGroupsOf(Object.keys(enKeys));
  const stats: Record<string, LanguageStats> = {};

  for (const lang of languages) {
    const langKeys: Record<string, TranslationValue> = {};
    let untranslated = 0;
    let missing = 0;

    // Load language translations
    if (flatFiles) {
      const langFile = path.join(localeDir, `${lang}.json`);
      // Without the file every key is missing; the loop over the English keys below counts them.
      if (fs.existsSync(langFile)) {
        const content = JSON.parse(fs.readFileSync(langFile, 'utf-8')) as TranslationObject;
        const flat = flatten(content);
        Object.assign(langKeys, flat);
      }
    } else {
      const enDir = path.join(localeDir, 'en');
      const enFiles = fs.readdirSync(enDir).filter((f) => f.endsWith('.json'));
      const langDir = path.join(localeDir, lang);
      for (const file of enFiles) {
        const langFile = path.join(langDir, file);
        if (!fs.existsSync(langFile)) continue;
        const content = JSON.parse(fs.readFileSync(langFile, 'utf-8')) as TranslationObject;
        for (const [key, value] of Object.entries(flatten(content))) {
          langKeys[inFile(file, key)] = value;
        }
      }
    }

    const english = scope?.english?.(lang) ?? [];
    errors.push(
      ...halfLeftToEnglish(english, Object.keys(langKeys)).map((e) => `[${name}/${lang}] ${e}`)
    );
    // The browser's slices are generated and carry the English legal text; there it is neither missing nor untranslated.
    const generated = scope?.generated?.(lang) ?? [];
    const isEnglish = (key: string) =>
      [...english, ...generated].some((part) => key.startsWith(part));
    const glossary = scope?.glossary?.(lang) ?? null;

    // Check for untranslated strings
    const untranslatedKeys: string[] = [];
    const resolvedCategories = pluralCategoriesOf(lang);
    if (resolvedCategories === null) {
      errors.push(
        `[${name}/${lang}] locale name is not a valid BCP 47 tag, so its plural categories cannot be resolved (rename it, e.g. pt_BR -> pt-BR)`
      );
    }
    const langCategories = resolvedCategories ?? new Set(['other']);
    for (const [key, enValue] of Object.entries(enKeys)) {
      if (isEnglish(key)) continue;
      if (!(key in langKeys)) {
        // A plural category this language's rules never select is not owed (ja has no `one`).
        const category = pluralCategoryOf(key, enPluralGroups);
        if (category !== null && !langCategories.has(category)) continue;
        missing++;
      } else if (
        langKeys[key] === enValue &&
        !shouldSkipValue(enValue, plainKey(key), lang) &&
        !(glossary && typeof enValue === 'string' && sameWordsInBoth(glossary, enValue))
      ) {
        untranslated++;
        untranslatedKeys.push(key);
      }
    }

    // ORPHAN KEYS: present in this locale, absent from English.
    //
    // The loop above walks ENGLISH keys, so a key English does not have can
    // never be reached by it — the locale could carry any number of extra keys
    // and every gate would stay green. That is not hypothetical: the renet
    // catalogs accumulated 191 orphans through exactly this blind spot, and
    // they were CORRUPTED KEY NAMES, machine translation having rewritten the
    // identifiers themselves ("bridge.create_failed" -> "bridge.create_<ar>").
    // Nothing referenced them and nothing could see them.
    //
    // English is the source of truth and lookups resolve against its key set,
    // so a key absent from English is unreachable by definition. Deleting it is
    // always safe; keeping it is always dead weight.
    //
    // One exception, plural groups: a category English lacks but this language's rules select
    // (ru `few`, ar `two`), nested or suffixed, is reachable through tCount or i18next, so it is not an orphan.
    const orphanKeys = Object.keys(langKeys).filter((key) => {
      if (isEnglish(key)) return false;
      if (key in enKeys) return false;
      const category = pluralCategoryOf(key, enPluralGroups);
      return category === null || !langCategories.has(category);
    });

    const total = totalEnKeys;
    const untranslatedRatio = total > 0 ? (untranslated / total) * 100 : 0;
    const untranslatedPercent = untranslatedRatio.toFixed(1);
    const missingPercent = ((missing / total) * 100).toFixed(1);

    stats[lang] = {
      total,
      untranslated,
      untranslatedPercent,
      untranslatedRatio,
      missing,
      missingPercent,
      untranslatedKeys: untranslatedKeys.slice(0, 5), // First 5 for display
    };

    // Report issues
    if (missing > 0) {
      errors.push(`[${name}/${lang}] Missing ${missing} keys (${missingPercent}%)`);
    }

    if (orphanKeys.length > 0) {
      errors.push(
        `[${name}/${lang}] ${orphanKeys.length} orphan keys not present in English ` +
          `(${orphanKeys.slice(0, 5).join(', ')}${orphanKeys.length > 5 ? ', ...' : ''}) - ` +
          `remove them; English is the source of truth and these are unreachable`
      );
    }

    // The EXACT ratio, never the rounded display string. See LanguageStats above.
    if (untranslatedRatio > MAX_UNTRANSLATED_PERCENT) {
      errors.push(
        `[${name}/${lang}] ${untranslated} untranslated strings (${untranslatedRatio.toFixed(4)}%) - exceeds ${MAX_UNTRANSLATED_PERCENT}% threshold`
      );
      errors.push(...truncatedLines(untranslatedKeys, { limit: 3, format: (k) => `- ${k}` }));
    } else if (untranslated > 0) {
      warnings.push(
        `[${name}/${lang}] ${untranslated} untranslated strings (${untranslatedPercent}%)`
      );
    }
  }

  return { errors, warnings, stats };
}

/**
 * CONTROL for the untranslated-count threshold.
 *
 * WHY IT PLANTS EXACTLY FOUR. Four is the largest count `toFixed(1)` used to swallow at
 * packages/www's catalog size: 4 / 8,164 * 100 = 0.049%, which rounds to "0.0" and
 * compared equal to a threshold of 0. So four English-identical values per locale sat
 * under a green gate, and the run before this fix reported "All translations are
 * complete" over a synthetic catalog carrying them. The control asserts BOTH directions:
 * the four are reported, and a catalog with none is silent.
 *
 * IT ALSO RE-DERIVES THE OLD BEHAVIOUR rather than trusting the story. `roundedVerdict`
 * below is the exact expression that shipped; the control fails if that expression does
 * NOT pass on the same input, because then the plant is not reproducing the defect and
 * the green above it would be meaningless.
 *
 * Runs inline on every invocation. A fire-proof behind a flag nobody passes is how
 * check-i18n-cross-locale.ts spent its life untested, and how this repo shipped
 * check-docs-untranslated-text.ts dead.
 */
function controlUntranslatedThreshold(): void {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'completeness-control-'));
  const failures: string[] = [];

  // A catalog big enough for the rounding window to exist at all: 4 / 8200 rounds to 0.0.
  const TOTAL = 8200;
  const PLANTED = 4;
  const en: Record<string, string> = {};
  const de: Record<string, string> = {};
  for (let i = 0; i < TOTAL; i++) {
    en[`k${i}`] = `English source string number ${i} for the completeness control`;
    de[`k${i}`] =
      i < PLANTED
        ? en[`k${i}`] // planted: byte-identical to English, i.e. untranslated
        : `Deutsche Übersetzung Nummer ${i} für die Vollständigkeitskontrolle`;
  }
  fs.writeFileSync(path.join(tmp, 'en.json'), JSON.stringify(en));
  fs.writeFileSync(path.join(tmp, 'de.json'), JSON.stringify(de));

  const planted = checkLocaleDir('control', tmp, true);
  const stat = planted.stats?.de;
  if (!stat) {
    failures.push('the control catalog produced no stats at all');
  } else {
    if (stat.untranslated !== PLANTED) {
      failures.push(`expected ${PLANTED} untranslated, detector counted ${stat.untranslated}`);
    }
    // The defect, re-derived: the shipped expression must PASS on this input, or the
    // plant is not reproducing it and the assertion below proves nothing.
    const roundedVerdict =
      Number.parseFloat(((stat.untranslated / stat.total) * 100).toFixed(1)) >
      MAX_UNTRANSLATED_PERCENT;
    if (roundedVerdict) {
      failures.push(
        `the plant no longer reproduces the rounding defect (${stat.untranslated}/${stat.total} ` +
          `does not round to 0.0), so this control asserts nothing -- raise TOTAL`
      );
    }
    if (planted.errors.length === 0) {
      failures.push(
        `${PLANTED} untranslated value(s) in a ${TOTAL}-key catalog were NOT reported as an ` +
          `error. The threshold is being read from the rounded display string again.`
      );
    }
  }

  // The other direction: a fully translated catalog must stay silent, or the gate would
  // red on every locale and get suppressed rather than fixed.
  for (let i = 0; i < PLANTED; i++) de[`k${i}`] = `Deutsche Übersetzung Nummer ${i} sauber`;
  fs.writeFileSync(path.join(tmp, 'de.json'), JSON.stringify(de));
  const clean = checkLocaleDir('control', tmp, true);
  if (clean.errors.length > 0) {
    failures.push(`a fully translated catalog reported ${clean.errors.length} error(s)`);
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures.length > 0) {
    console.error('\x1b[31m✗\x1b[0m CONTROL FAILED: this gate cannot detect a small number of');
    console.error('  untranslated values, so its verdict on the real trees means nothing.');
    for (const f of failures) console.error(`    ${f}`);
    process.exit(1);
  }
}

/**
 * CONTROL for the missing-key and orphan-key detectors (checkLocaleDir lines ~716,
 * ~738). Neither had a planted-defect proof before this: the untranslated-value
 * threshold above was control-proven, but "every English key exists in the
 * locale" and "the locale carries no key absent from English" were only ever
 * exercised by the shape of real, already-clean catalogs, so a broken
 * `key in langKeys` / `key in enKeys` comparison (e.g. an unflattened nested
 * object comparing reference identity instead of the flattened key string)
 * could silently report zero missing/orphan keys forever and nothing would
 * catch it. Plants one of each and proves both are reported, then proves a
 * clean catalog with neither defect stays silent.
 */
function controlMissingAndOrphanKeys(): void {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'completeness-missing-control-'));
  const failures: string[] = [];

  const en: Record<string, string> = { present: 'Present', dropped: 'Dropped from locale' };
  const deMissing: Record<string, string> = { present: 'Anwesend' }; // 'dropped' absent
  fs.writeFileSync(path.join(tmp, 'en.json'), JSON.stringify(en));
  fs.writeFileSync(path.join(tmp, 'de.json'), JSON.stringify(deMissing));

  const missingRun = checkLocaleDir('control', tmp, true);
  const missingStat = missingRun.stats?.de;
  if (!missingStat || missingStat.missing !== 1) {
    failures.push(
      `planted 1 missing key (dropped from de), detector counted ${missingStat?.missing ?? 'no stats'}`
    );
  }
  if (!missingRun.errors.some((e) => e.includes('Missing 1 keys'))) {
    failures.push('a key present in English and absent from the locale was NOT reported');
  }

  const deOrphan: Record<string, string> = {
    present: 'Anwesend',
    dropped: 'Fehlend',
    stray: 'Kein englisches Gegenstück',
  };
  fs.writeFileSync(path.join(tmp, 'de.json'), JSON.stringify(deOrphan));
  const orphanRun = checkLocaleDir('control', tmp, true);
  if (!orphanRun.errors.some((e) => e.includes('orphan keys not present in English'))) {
    failures.push('a locale key absent from English (orphan) was NOT reported');
  }

  const deClean: Record<string, string> = { present: 'Anwesend', dropped: 'Fehlend' };
  fs.writeFileSync(path.join(tmp, 'de.json'), JSON.stringify(deClean));
  const clean = checkLocaleDir('control', tmp, true);
  if (clean.errors.length > 0) {
    failures.push(
      `a catalog with matching key sets on both sides reported ${clean.errors.length} error(s)`
    );
  }

  // Plural groups: a category the language never selects is not owed (ja has no `one`), one it
  // does select is (de needs `one`); a category English lacks but the language selects (ru `few`)
  // is not an orphan; a locale directory that is no BCP 47 tag is an error, not silently exempt.
  const plural = {
    items: { one: 'one item', other: 'many items' },
  };
  fs.writeFileSync(path.join(tmp, 'en.json'), JSON.stringify(plural));
  fs.writeFileSync(path.join(tmp, 'ja.json'), JSON.stringify({ items: { other: 'ja items' } }));
  fs.writeFileSync(path.join(tmp, 'de.json'), JSON.stringify({ items: { other: 'de items' } }));
  fs.writeFileSync(
    path.join(tmp, 'ru.json'),
    JSON.stringify({ items: { one: 'ru one', few: 'ru few', many: 'ru many', other: 'ru other' } })
  );
  fs.writeFileSync(path.join(tmp, 'pt_BR.json'), JSON.stringify({ items: { other: 'x items' } }));
  const pluralRun = checkLocaleDir('control', tmp, true);
  if (pluralRun.stats?.ja?.missing !== 0) {
    failures.push('ja lacks `one`, a category it never selects, but was counted missing');
  }
  if (pluralRun.stats?.de?.missing !== 1) {
    failures.push('de lacks `one`, a category it selects, and was not counted missing');
  }
  if (pluralRun.errors.some((e) => e.includes('[control/ru]'))) {
    failures.push('ru `few`/`many` (selected by ru, absent from English) were reported');
  }
  if (!pluralRun.errors.some((e) => e.includes('pt_BR') && e.includes('BCP 47'))) {
    failures.push('a locale directory name that is not a BCP 47 tag was not reported');
  }

  // SUFFIX plural groups (i18next v4, the account web console): English `<k>` + `<k>_other`, and a language's own categories as `<k>_<cat>` siblings. Must NOT fire: ru `_few`/`_many`, ar `_zero`/`_two`/`_few`/`_many`, ja without an English `_one`. Must fire: ru `_two` (a category ru never selects), and a `_few` key whose base has no English `_other` (not a plural group).
  for (const f of fs.readdirSync(tmp)) fs.rmSync(path.join(tmp, f));
  const suffix = {
    dayCount: '{{count}} record',
    dayCount_other: '{{count}} records',
    nested: { streak: '{{count}} day', streak_other: '{{count}} days' },
    sizes_one: 'one size',
    sizes_other: 'sizes',
    label: 'Label',
  };
  fs.writeFileSync(path.join(tmp, 'en.json'), JSON.stringify(suffix));
  fs.writeFileSync(
    path.join(tmp, 'ru.json'),
    JSON.stringify({
      dayCount: 'ru one',
      dayCount_few: 'ru few',
      dayCount_many: 'ru many',
      dayCount_other: 'ru other',
      nested: { streak: 'ru d', streak_few: 'ru df', streak_many: 'ru dm', streak_other: 'ru do' },
      sizes_one: 'ru s1',
      sizes_few: 'ru sf',
      sizes_many: 'ru sm',
      sizes_other: 'ru so',
      label: 'Metka',
    })
  );
  fs.writeFileSync(
    path.join(tmp, 'ar.json'),
    JSON.stringify({
      dayCount: 'ar one',
      dayCount_zero: 'ar zero',
      dayCount_two: 'ar two',
      dayCount_few: 'ar few',
      dayCount_many: 'ar many',
      dayCount_other: 'ar other',
      nested: { streak: 'ar d', streak_other: 'ar do' },
      sizes_one: 'ar s1',
      sizes_other: 'ar so',
      label: 'Wasm',
    })
  );
  fs.writeFileSync(
    path.join(tmp, 'ja.json'),
    JSON.stringify({
      dayCount: 'ja base',
      dayCount_other: 'ja other',
      nested: { streak: 'ja d', streak_other: 'ja do' },
      sizes_other: 'ja so',
      label: 'Raberu',
    })
  );
  const suffixClean = checkLocaleDir('control', tmp, true);
  for (const lang of ['ru', 'ar', 'ja']) {
    const hits = suffixClean.errors.filter((e) => e.includes(`[control/${lang}]`));
    if (hits.length > 0) {
      failures.push(`suffix plural categories selected by ${lang} were reported: ${hits[0]}`);
    }
  }
  fs.writeFileSync(
    path.join(tmp, 'ru.json'),
    JSON.stringify({
      dayCount: 'ru one',
      dayCount_two: 'ru two',
      dayCount_other: 'ru other',
      nested: { streak: 'ru d', streak_other: 'ru do' },
      sizes_one: 'ru s1',
      sizes_other: 'ru so',
      label: 'Metka',
      label_few: 'ru stray',
    })
  );
  const suffixDirty = checkLocaleDir('control', tmp, true);
  const ruOrphans = suffixDirty.errors.find(
    (e) => e.includes('[control/ru]') && e.includes('orphan')
  );
  if (!ruOrphans?.includes('dayCount_two')) {
    failures.push('ru `dayCount_two` (a category ru never selects) was not reported as an orphan');
  }
  if (!ruOrphans?.includes('label_few')) {
    failures.push('`label_few` (no English `label_other`, so no plural group) was not an orphan');
  }
  if (!ruOrphans?.includes('2 orphan keys')) {
    failures.push(`ru with exactly 2 planted orphans reported: ${ruOrphans ?? 'nothing'}`);
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures.length > 0) {
    console.error('\x1b[31m✗\x1b[0m CONTROL FAILED: this gate cannot detect a missing or');
    console.error('  orphaned key, so its verdict on the real trees means nothing.');
    for (const f of failures) console.error(`    ${f}`);
    process.exit(1);
  }
}

/**
 * CONTROL for numbered section titles. A blanket `/^\d+\.\s+\w+$/` skip once hid
 * "1. Definitions" in de/es/fr/ja/ar/ru/tr/zh. Asserts: the old pattern would have skipped
 * it (so the plant reproduces the defect), an English-identical numbered title is now
 * reported, a translated one and pure numbering stay silent.
 */
function controlNumberedTitles(): void {
  const failures: string[] = [];
  // The gate's own patterns must not skip a numbered title or a punctuation-only value.
  if (PLACEHOLDER_PATTERNS.some((p) => p.test('1. Definitions'))) {
    failures.push('a PLACEHOLDER_PATTERNS entry skips the numbered title "1. Definitions"');
  }
  if (PLACEHOLDER_PATTERNS.some((p) => p.test('...') || p.test('   '))) {
    failures.push('a PLACEHOLDER_PATTERNS entry skips a value with no digit or letter');
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'completeness-numbered-control-'));
  const en = { title: '1. Definitions', num: '2.4', sub: '10.2.1' };
  fs.writeFileSync(path.join(tmp, 'en.json'), JSON.stringify(en));
  fs.writeFileSync(path.join(tmp, 'de.json'), JSON.stringify(en));
  const planted = checkLocaleDir('control', tmp, true).stats?.de;
  if (planted?.untranslated !== 1 || planted.untranslatedKeys[0] !== 'title') {
    failures.push(
      `expected exactly "1. Definitions" reported (pure numbering skipped), got ${planted?.untranslated} (${planted?.untranslatedKeys.join(',')})`
    );
  }
  // "1. Introduction" is an allowed cognate in fr only.
  const intro = { intro: '1. Introduction' };
  fs.writeFileSync(path.join(tmp, 'en.json'), JSON.stringify(intro));
  fs.writeFileSync(path.join(tmp, 'de.json'), JSON.stringify(intro));
  fs.writeFileSync(path.join(tmp, 'fr.json'), JSON.stringify(intro));
  const introRun = checkLocaleDir('control', tmp, true).stats;
  if (introRun?.de?.untranslated !== 1) {
    failures.push('"1. Introduction" identical to English in de was not reported');
  }
  if (introRun?.fr?.untranslated !== 0) {
    failures.push('"1. Introduction" in fr was reported, but it is a French cognate');
  }
  fs.rmSync(path.join(tmp, 'fr.json'));
  fs.writeFileSync(path.join(tmp, 'en.json'), JSON.stringify(en));
  fs.writeFileSync(
    path.join(tmp, 'de.json'),
    JSON.stringify({ ...en, title: '1. Begriffsbestimmungen' })
  );
  const clean = checkLocaleDir('control', tmp, true).stats?.de;
  if (clean?.untranslated !== 0) {
    failures.push('a translated numbered title was reported as untranslated');
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures.length > 0) {
    console.error('\x1b[31m✗\x1b[0m CONTROL FAILED: numbered section titles are not checked.');
    for (const f of failures) console.error(`    ${f}`);
    process.exit(1);
  }
}

/**
 * CONTROL for ALLOWED_IDENTICAL_BY_LOCALE: each per-locale exemption holds in its own locale only. "Assistant" and
 * "Notifications" pass in fr, "Account" passes in it, and the same English-identical value is still reported in
 * every other locale (including fr "Account" and it "Assistant"), so an exemption that leaked to all locales is red.
 */
function controlLocaleIdenticalOnly(): void {
  const failures: string[] = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'completeness-by-locale-control-'));
  const en = { a: 'Assistant', n: 'Notifications', c: 'Account' };
  try {
    fs.writeFileSync(path.join(tmp, 'en.json'), JSON.stringify(en));
    for (const lang of ['fr', 'it', 'de']) {
      fs.writeFileSync(path.join(tmp, `${lang}.json`), JSON.stringify(en));
    }
    const stats = checkLocaleDir('control', tmp, true).stats;
    const reported = (lang: string): string =>
      [...(stats?.[lang]?.untranslatedKeys ?? [])]
        .sort((a, b) => Number(a > b) - Number(a < b))
        .join(',');
    const expected: Record<string, string> = { fr: 'c', it: 'a,n', de: 'a,c,n' };
    // 'Custom' is exempt under the Enterprise comparison cell only: as a plan name (it is never one, the plan is
    // Enterprise) and under any other key the same value is still reported.
    const plan = {
      pages: {
        pricing: {
          plans: { enterprise: { name: 'Custom' } },
          technicalSummary: { values: { enterprise: { floatingLicenses: 'Custom' } } },
        },
      },
      other: { heading: 'Custom' },
    };
    const planDir = fs.mkdtempSync(path.join(os.tmpdir(), 'completeness-by-key-control-'));
    try {
      fs.writeFileSync(path.join(planDir, 'en.json'), JSON.stringify(plan));
      fs.writeFileSync(path.join(planDir, 'de.json'), JSON.stringify(plan));
      const got = [...(checkLocaleDir('control', planDir, true).stats?.de?.untranslatedKeys ?? [])];
      const want = 'other.heading,pages.pricing.plans.enterprise.name';
      const gotSorted = got.sort((a, b) => Number(a > b) - Number(a < b)).join(',');
      if (gotSorted !== want) {
        failures.push(`de: expected [${want}] untranslated for 'Custom', got [${gotSorted}]`);
      }
    } finally {
      fs.rmSync(planDir, { recursive: true, force: true });
    }
    for (const [lang, keys] of Object.entries(expected)) {
      if (reported(lang) !== keys) {
        failures.push(
          `${lang}: expected untranslated keys [${keys}], got [${reported(lang)}] (a=Assistant, n=Notifications, c=Account)`
        );
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (failures.length > 0) {
    console.error(
      '\x1b[31m\u2717\x1b[0m CONTROL FAILED: per-locale identical exemptions are not scoped.'
    );
    for (const f of failures) console.error(`    ${f}`);
    process.exit(1);
  }
}

/**
 * CONTROL for the diagram-legend lookup exemptions (tone, mark, line, empty) and the measured-value one: a legend
 * lookup and a bare measurement pass identical, while the same English word under another key, a legend `text` left
 * in English and a sentence that merely contains a measurement are still reported. An exemption that swallowed every
 * legend key, every `.tone` key, or every value that mentions a unit, is red.
 */
function controlToneAndMeasure(): void {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'completeness-tone-control-'));
  const en = {
    diagram: {
      legend: [
        { tone: 'warning', text: 'Secret values in tool output' },
        {
          tone: 'muted',
          mark: 'arrow',
          line: 'dashed',
          empty: 'no-access',
          text: 'Blocked by policy',
        },
      ],
    },
    other: { tone: 'warning', speed: '64 ms', sentence: 'Copied in 64 ms, finishing setup' },
  };
  const de = {
    diagram: {
      legend: [
        { tone: 'warning', text: 'Geheime Werte in der Tool-Ausgabe' },
        // mark/line/empty stay English (lookup keys); text is left in English on purpose and must be reported
        {
          tone: 'muted',
          mark: 'arrow',
          line: 'dashed',
          empty: 'no-access',
          text: 'Blocked by policy',
        },
      ],
    },
    other: { tone: 'warning', speed: '64 ms', sentence: 'Copied in 64 ms, finishing setup' },
  };
  try {
    fs.writeFileSync(path.join(tmp, 'en.json'), JSON.stringify(en));
    fs.writeFileSync(path.join(tmp, 'de.json'), JSON.stringify(de));
    const got = [...(checkLocaleDir('control', tmp, true).stats?.de?.untranslatedKeys ?? [])]
      .sort((a, b) => Number(a > b) - Number(a < b))
      .join(',');
    const want = 'diagram.legend.1.text,other.sentence,other.tone';
    if (got !== want) {
      console.error(
        `\x1b[31m\u2717\x1b[0m CONTROL FAILED: tone/measure exemptions are not scoped: expected [${want}], got [${got}]`
      );
      process.exit(1);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * CONTROL for the choice of languages: an open language without a file is red, a hidden half-written one is not judged
 * until it is asked for by name, and asking for one language never reports another.
 */
function controlLanguageScope(): void {
  const failures: string[] = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'completeness-scope-control-'));
  const write = (lang: string, body: Record<string, string>) =>
    fs.writeFileSync(path.join(tmp, `${lang}.json`), JSON.stringify(body));
  write('en', { first: 'The first sentence', second: 'The second sentence' });
  write('de', { first: 'Der erste Satz' });
  write('hidden', { first: 'x' });
  const run = (scope: LanguageScope) => checkLocaleDir('control', tmp, true, scope).errors.join();

  const open = run({ wanted: ['en', 'de', 'fr'], only: false });
  if (!open.includes('/fr] Missing 2 keys'))
    failures.push('an open language without a file passed');
  if (!open.includes('/hidden]')) failures.push('a name outside the list was not judged');
  const one = run({ wanted: ['de'], only: true });
  if (!one.includes('/de] Missing 1 keys')) failures.push('the asked language was not judged');
  if (one.includes('/hidden]') || one.includes('/fr]'))
    failures.push('another language was judged');
  write('pl', { first: 'Pierwsze zdanie' });
  if (run({ wanted: ['de'], only: false }).includes('/pl]')) {
    failures.push('a hidden language that is half written was judged');
  }
  fs.rmSync(tmp, { recursive: true, force: true });

  if (failures.length > 0) {
    console.error('\x1b[31m\u2717\x1b[0m CONTROL FAILED: the choice of languages is wrong.');
    for (const f of failures) console.error(`    ${f}`);
    process.exit(1);
  }
}

/**
 * CONTROL for the parts left to English: a part left out as a whole is silent, half of one and a copy of the English words
 * are red, the same gap in another language is red, and a file that only shares its keys with another file is missed.
 */
function controlLeftToEnglish(): void {
  const failures: string[] = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'completeness-english-control-'));
  const write = (file: string, body: Record<string, string>) => {
    fs.mkdirSync(path.dirname(path.join(tmp, file)), { recursive: true });
    fs.writeFileSync(path.join(tmp, file), JSON.stringify(body));
  };
  const run = () =>
    checkLocaleDir('control', tmp, false, {
      wanted: ['en', 'de', 'pl'],
      only: false,
      english: (lang) => (lang === 'pl' ? ['admin#'] : []),
    }).errors.join('\n');
  write('en/admin.json', { title: 'Everything of the operator' });
  write('en/orders.json', { title: 'The orders of a customer' });
  write('de/admin.json', { title: 'Alles vom Betreiber' });
  write('de/orders.json', { title: 'Bestellungen eines Kunden' });
  write('pl/orders.json', { title: 'Zamówienia klienta' });
  if (run() !== '') failures.push(`a part that is left out as a whole was reported: ${run()}`);
  write('pl/admin.json', { title: 'Everything of the operator' });
  if (!run().includes('/pl] admin has 1 texts'))
    failures.push('a copy of the English words passed');
  fs.rmSync(path.join(tmp, 'pl/admin.json'));
  fs.rmSync(path.join(tmp, 'de/admin.json'));
  if (!run().includes('/de] Missing 1 keys')) {
    failures.push('a missing file passed because another file has the same key');
  }
  // The word list: "Download" is the Danish word, "Everything" is not.
  const list: Glossary = {
    language: 'pl',
    keepEnglish: ['Rediacc'],
    sameInEnglish: ['Bonus'],
    terms: { a: [{ en: 'Download', term: 'download' }] },
  };
  const same = {
    title: 'Download Rediacc {{n}}',
    text: 'Download everything',
    extra: 'Bonus',
    more: 'Bonus points',
  };
  write('en/orders.json', same);
  write('pl/orders.json', same);
  const listed = checkLocaleDir('control', tmp, false, {
    wanted: ['pl'],
    only: true,
    english: () => ['admin#'],
    glossary: () => list,
  }).stats?.pl?.untranslatedKeys;
  if (listed?.join() !== 'orders#text,orders#more') {
    failures.push(`the word list decides wrongly what may stay: ${listed?.join()}`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures.length > 0) {
    console.error(
      '\x1b[31m\u2717\x1b[0m CONTROL FAILED: what a language leaves to English is wrong.'
    );
    for (const f of failures) console.error(`    ${f}`);
    process.exit(1);
  }
}

function controlOperatorTexts(): void {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'completeness-operator-control-'));
  const write = (file: string, code: string) => {
    const full = path.join(tmp, 'private/account/web/src', file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, code);
  };
  write('pages/admin/Books.tsx', "const { t } = useTranslation('books'); t('admin:title');");
  write(
    'pages/Team.tsx',
    "const { t } = useTranslation('team'); if (role === 'admin') t('admin');"
  );
  const clean = operatorTextsElsewhere(tmp);
  write('pages/Plan.tsx', "const { t } = useTranslation(['orders', 'books']);");
  write('pages/Activity.tsx', "t('admin:activity.title');");
  write('lib/nav-config.ts', "item('plan', 'nav:plan');");
  const found = operatorTextsElsewhere(tmp);
  fs.rmSync(tmp, { recursive: true, force: true });
  const names = ['pages/Activity.tsx takes', 'pages/Plan.tsx takes', 'lib/nav-config.ts uses no'];
  if (clean.length === 0 && found.length === 3 && names.every((n, k) => found[k].includes(n)))
    return;
  console.error('\x1b[31m\u2717\x1b[0m CONTROL FAILED: texts of the operator on other pages.');
  for (const line of [...clean, ...found]) console.error(`    ${line}`);
  process.exit(1);
}

/** The language of `--locale`, or null for every open one. A name that cannot be judged ends the run. */
function askedLocale(argv: readonly string[]): string | null {
  const at = argv.indexOf('--locale');
  if (at < 0) return null;
  const code = argv[at + 1];
  if (!isKnownLocale(code) || code === DEFAULT_LOCALE) {
    console.error(
      `\u2717 --locale takes a language of packages/locales/site-locales.json other than ` +
        `${DEFAULT_LOCALE}, not ${JSON.stringify(code)}`
    );
    process.exit(1);
  }
  return code;
}

function main(): void {
  const asked = askedLocale(process.argv.slice(2));
  console.log('Translation Completeness Check');
  console.log('============================================================\n');

  // CONTROL FIRST. Nothing below is evidence if the threshold cannot fire.
  controlUntranslatedThreshold();
  controlMissingAndOrphanKeys();
  controlNumberedTitles();
  controlLocaleIdenticalOnly();
  controlToneAndMeasure();
  controlLanguageScope();
  controlLeftToEnglish();
  controlOperatorTexts();

  const allErrors: string[] = [];
  const allWarnings: string[] = [];
  const ENGLISH_SETS: Record<LocaleSet, true> = {
    www: true,
    'account-web': true,
    'account-emails': true,
  };

  // Declared-set assertion: every configured locale tree MUST exist. Guarding
  // each set with a bare existsSync (the previous behaviour) meant a tree that
  // was moved, renamed or deleted dropped out of the check silently while the
  // gate still reported "All translations are complete".
  //
  // `submoduleMarker` marks a set that lives in a private submodule: the
  // submodule's `.git` entry, which a checkout creates and an uninitialised
  // mount point lacks. When it is absent the set is skipped LOCALLY and is a
  // hard failure in CI (scripts/lib/submodule-presence.ts), because a CI
  // checkout that lost the submodule would otherwise report these sets complete
  // having read none of them. A tree missing *inside* a checked-out submodule
  // still fails.
  const LOCALE_SETS: {
    name: string;
    label: string;
    dir: string;
    flatFiles?: boolean;
    submoduleMarker?: string;
    /** A tree that follows after a language opened: with `--locale`, a hidden language may lack it. */
    later?: boolean;
  }[] = [
    {
      name: 'www',
      label: 'WWW',
      dir: path.join(__dirname, '../../packages/www/src/i18n/translations'),
      flatFiles: true,
    },
    {
      name: 'www-client',
      label: 'WWW client',
      dir: path.join(__dirname, '../../packages/www/src/i18n/client'),
      flatFiles: true,
      later: true,
    },
    {
      name: 'www-client-route',
      label: 'WWW client-route',
      dir: path.join(__dirname, '../../packages/www/src/i18n/client-route'),
      flatFiles: true,
      later: true,
    },
    {
      name: 'account-web',
      label: 'account web',
      dir: submodulePath('private/account/web/src/i18n/locales'),
      submoduleMarker: submodulePath('private/account/.git'),
    },
    {
      name: 'account-emails',
      label: 'account email',
      dir: submodulePath('private/account/src/i18n/locales'),
      submoduleMarker: submodulePath('private/account/.git'),
    },
  ];

  // Only the mails keep their list of legal texts in the submodule. All other lists, the word lists of the mails too (docs/i18n/glossary), are files of this repository, which is there when the submodule is not.
  const siteList = readLocaleList(REPO_ROOT);
  const rootOf = (name: string) => (name === 'account-emails' ? submoduleRoot() : REPO_ROOT);

  for (const set of LOCALE_SETS) {
    if (
      set.submoduleMarker &&
      !requireSubmodule(`${set.label} translations`, [set.submoduleMarker])
    ) {
      console.log('');
      continue;
    }
    if (!fs.existsSync(set.dir)) {
      allErrors.push(
        `[${set.name}] Configured locale directory does not exist: ${set.dir} - ` +
          `the tree was moved, renamed or deleted; update LOCALE_SETS in ` +
          `scripts/gates/check-translation-completeness.ts to match reality`
      );
      continue;
    }

    const present = (lang: string) =>
      fs.existsSync(path.join(set.dir, set.flatFiles ? `${lang}.json` : lang));
    if (asked && set.later && !isSiteLocale(asked) && !present(asked)) {
      console.log(`Skipping ${set.label} translations: ${asked} is not open there yet\n`);
      continue;
    }
    console.log(`Checking ${set.label} translations...`);
    const { errors, warnings, stats } = checkLocaleDir(set.name, set.dir, set.flatFiles ?? false, {
      wanted: asked ? [asked] : SITE_LOCALES,
      only: asked !== null,
      english: (lang) =>
        Object.hasOwn(ENGLISH_SETS, set.name)
          ? leftToEnglish(rootOf(set.name), set.name as LocaleSet, lang, siteList)
          : [],
      generated: (lang) =>
        set.name.startsWith('www-client') ? leftToEnglish(REPO_ROOT, 'www', lang, siteList) : [],
      glossary: (lang) => readGlossary(REPO_ROOT, lang),
    });
    allErrors.push(...errors);
    if (set.name === 'account-web') allErrors.push(...operatorTextsElsewhere(submoduleRoot()));
    allWarnings.push(...warnings);

    if (stats) {
      for (const [lang, data] of Object.entries(stats)) {
        const status =
          data.missing > 0 || data.untranslatedRatio > MAX_UNTRANSLATED_PERCENT
            ? '\u001B[31m\u2717\u001B[0m'
            : data.untranslated > 0
              ? '\u001B[33m!\u001B[0m'
              : '\u001B[32m\u2713\u001B[0m';
        console.log(
          `  ${status} ${lang}: ${data.untranslated} untranslated (${data.untranslatedPercent}%)`
        );
      }
    }
    console.log('');
  }

  // Print warnings
  if (allWarnings.length > 0) {
    console.log('Warnings:');
    allWarnings.forEach((w) => console.log(`  \u001B[33m!\u001B[0m ${w}`));
    console.log('');
  }

  // Print errors and exit
  if (allErrors.length > 0) {
    console.log('Errors:');
    allErrors.forEach((e) => console.log(`  \u001B[31m\u2717\u001B[0m ${e}`));
    console.log('\nTo fix missing keys, run: npm run i18n:sync');
    console.log(
      'Untranslated strings must be NATURALIZED (natural, idiomatic copy -- not literal/word-for-word).\n' +
        'Use the pipeline: cd private/growth/i18n_pipeline && ./run.sh --lang <lang> --surface <surface>.\n' +
        'See docs/i18n/CONVENTIONS.md.\n'
    );
    process.exit(1);
  }

  if (asked && !isSiteLocale(asked))
    console.log(`${asked} is hidden; its texts were judged alone.`);
  console.log(
    `\u001B[32m\u2713\u001B[0m All translations are complete (threshold: ${MAX_UNTRANSLATED_PERCENT}% untranslated allowed)`
  );
  process.exit(0);
}

if (isEntryPoint(import.meta.filename)) main();
