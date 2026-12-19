/**
 * Renders the contracts in app/contracts/ as docs/api.md (for people), docs/api/openapi.json
 * (OpenAPI 3.1, for tools) and docs/api/data/<id>.schema.json (JSON Schema for each data contract
 * shared with a program outside this repository). tests/unit/apiContract.test.ts compares these
 * with the files on disk; `npm run docs:api` rewrites them.
 */

import { z } from 'zod';
import type { DataContract, Endpoint, FeatureContract, RateLimit } from '~/contracts/define';

type Json = Record<string, unknown>;
type Io = 'input' | 'output';

const SAFE_INT = Number.MAX_SAFE_INTEGER;

/** JSON Schema (2020-12) for a schema: requests as accepted (input), responses and data as sent (output). */
export function jsonSchema(schema: z.ZodType, io: Io): Json {
  return z.toJSONSchema(schema, { io, unrepresentable: 'any', reused: 'inline' }) as Json;
}

const refName = (ref: string) => ref.slice(ref.lastIndexOf('/') + 1);

/** The named types a schema uses, by name, as JSON Schema. */
function defsOf(schema: Json): Record<string, Json> {
  return (schema.$defs as Record<string, Json> | undefined) ?? {};
}

/** The schema itself, without $schema/$defs; a root that only points into $defs resolves to it. */
function rootOf(schema: Json): Json {
  const { $schema: _s, $defs: _d, ...root } = schema;
  return root;
}

// ---------------------------------------------------------------------------------------------
// TypeScript-style notation for JSON Schema.

function constraints(s: Json): string[] {
  const out: string[] = [];
  const range = (min: unknown, max: unknown, unit: string) => {
    const lo = typeof min === 'number' && min > -SAFE_INT ? min : undefined;
    const hi = typeof max === 'number' && max < SAFE_INT ? max : undefined;
    if (lo !== undefined && hi !== undefined) out.push(lo === hi ? `${lo}${unit}` : `${lo}–${hi}${unit}`);
    else if (lo !== undefined) out.push(`≥ ${lo}${unit}`);
    else if (hi !== undefined) out.push(`≤ ${hi}${unit}`);
  };
  if (s.minLength === 1 && s.maxLength === undefined) out.push('non-empty');
  else range(s.minLength, s.maxLength, ' chars');
  range(s.minimum, s.maximum, '');
  if (typeof s.exclusiveMinimum === 'number') out.push(`> ${s.exclusiveMinimum}`);
  if (typeof s.exclusiveMaximum === 'number') out.push(`< ${s.exclusiveMaximum}`);
  if (!s.prefixItems) range(s.minItems, s.maxItems, ' items');
  if (typeof s.pattern === 'string') out.push(`/${s.pattern}/`);
  if (typeof s.format === 'string') out.push(s.format);
  if ('default' in s) out.push(`default ${JSON.stringify(s.default)}`);
  const items = s.items as Json | undefined;
  if (s.type === 'array' && items && typeof items === 'object' && !items.$ref) {
    const each = constraints(items);
    if (each.length) out.push(`each ${each.join(', ')}`);
  }
  return out;
}

/** A comment for a property: its description, then its constraints. */
function note(s: Json): string {
  const parts = [typeof s.description === 'string' ? s.description : '', ...constraints(s)].filter(Boolean);
  return parts.join(' · ');
}

function isNull(s: Json) {
  return s.type === 'null';
}

/** The type of a schema, laid out for a code block. `pad` is the indent of the line it starts on. */
export function typeOf(s: Json, pad = ''): string {
  if (typeof s.$ref === 'string') return refName(s.$ref);
  if ('const' in s) return JSON.stringify(s.const);
  if (Array.isArray(s.enum)) return s.enum.map((v) => JSON.stringify(v)).join(' | ');
  const union = (s.anyOf ?? s.oneOf) as Json[] | undefined;
  if (union) {
    const members = union.map((m) => typeOf(m, pad));
    // A union of objects reads better with each member on its own line.
    if (members.some((m) => m.includes('\n'))) return members.map((m) => `\n${pad}  | ${m}`).join('');
    return members.map((m, i) => (union[i].anyOf && !isNull(union[i]) ? `(${m})` : m)).join(' | ');
  }
  if (Array.isArray(s.allOf)) return (s.allOf as Json[]).map((m) => typeOf(m, pad)).join(' & ');
  switch (s.type) {
    case 'string':
    case 'number':
    case 'boolean':
    case 'null':
      return s.type;
    case 'integer':
      return 'integer';
    case 'array': {
      if (Array.isArray(s.prefixItems)) return `[${(s.prefixItems as Json[]).map((m) => typeOf(m, pad)).join(', ')}]`;
      const items = (s.items as Json | undefined) ?? {};
      const inner = typeOf(items, pad);
      return /[ |\n]/.test(inner) ? `Array<${inner}>` : `${inner}[]`;
    }
    case 'object':
      return objectType(s, pad);
  }
  if (Array.isArray(s.type)) return (s.type as string[]).join(' | ');
  return 'unknown';
}

function objectType(s: Json, pad: string): string {
  const props = (s.properties as Record<string, Json> | undefined) ?? {};
  const required = new Set((s.required as string[] | undefined) ?? []);
  const extra = s.additionalProperties;
  const names = Object.keys(props);
  if (names.length === 0) {
    if (extra && typeof extra === 'object') {
      const keys = s.propertyNames as Json | undefined;
      const keyType = keys && (keys.pattern || keys.enum) ? typeOf(keys) : 'string';
      return `Record<${keyType}, ${typeOf(extra as Json, pad)}>`;
    }
    return '{}';
  }
  const inner = `${pad}  `;
  const lines = names.map((name) => {
    const prop = props[name];
    const key = /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
    const comment = note(prop);
    const type = typeOf(prop, inner);
    const head = `${inner}${key}${required.has(name) ? '' : '?'}: `;
    if (!comment) return `${head}${type}`;
    // The comment goes above a multi-line type and beside a one-line one.
    if (type.includes('\n')) return `${inner}// ${comment}\n${head}${type}`;
    return `${head}${type} // ${comment}`;
  });
  if (extra && typeof extra === 'object') lines.push(`${inner}[key: string]: ${typeOf(extra as Json, inner)}`);
  return `{\n${lines.join('\n')}\n${pad}}`;
}

/** A schema as a code block, with its own description above when it has one. */
function codeBlock(s: Json): string {
  return '```ts\n' + typeOf(s) + '\n```';
}

// ---------------------------------------------------------------------------------------------
// Markdown

const anchor = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .replace(/ /g, '-');

function rateText({ max, windowSeconds, per }: RateLimit) {
  const window =
    windowSeconds % 86_400 === 0
      ? `${windowSeconds / 86_400 === 1 ? 'day' : `${windowSeconds / 86_400} days`}`
      : windowSeconds % 3600 === 0
        ? `${windowSeconds / 3600 === 1 ? 'hour' : `${windowSeconds / 3600} hours`}`
        : windowSeconds % 60 === 0
          ? `${windowSeconds / 60 === 1 ? 'minute' : `${windowSeconds / 60} minutes`}`
          : `${windowSeconds} s`;
  return `${max} per ${window} per ${per ?? 'IP address'}`;
}

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

function endpointSection(e: Endpoint, types: Map<string, Json>): string {
  const out: string[] = [`### \`${e.method} ${e.path}\``, '', e.summary, ''];
  const facts: string[] = [];
  if (e.auth) facts.push(`- **Auth:** ${e.auth}`);
  for (const limit of e.rateLimits ?? []) facts.push(`- **Rate limit:** ${rateText(limit)}`);
  if (e.cache) facts.push(`- **Cache-Control:** \`${e.cache}\``);
  if (e.bodyType && e.bodyType !== 'application/json') facts.push(`- **Body type:** \`${e.bodyType}\``);
  for (const n of e.notes ?? []) facts.push(`- ${n}`);
  if (facts.length) out.push(...facts, '');

  for (const [label, schema] of [
    ['Query', e.query],
    ['Body', e.body],
  ] as const) {
    if (!schema) continue;
    const json = jsonSchema(schema, 'input');
    collect(json, types);
    const root = rootOf(json);
    out.push(`**${label}**${root.description ? ` — ${root.description}` : ''}`, '', codeBlock(root), '');
  }

  out.push('**Responses**', '', '| Status | When | Body |', '| --- | --- | --- |');
  const bodies: string[] = [];
  for (const [status, spec] of Object.entries(e.responses)) {
    const json = jsonSchema(spec.schema, 'output');
    collect(json, types);
    const root = rootOf(json);
    const headers = Object.keys(spec.headers ?? {});
    const when = spec.description + (headers.length ? ` Header: ${headers.map((h) => `\`${h}\``).join(', ')}.` : '');
    let body: string;
    if (typeof root.$ref === 'string') body = `\`${refName(root.$ref)}\``;
    else {
      body = 'below';
      bodies.push(`\`${status}\`${root.description ? ` — ${root.description}` : ''}`, '', codeBlock(root), '');
    }
    out.push(`| ${status} | ${cell(when)} | ${body} |`);
  }
  out.push('');
  if (bodies.length) out.push(...bodies);
  return out.join('\n');
}

function collect(json: Json, types: Map<string, Json>) {
  for (const [name, def] of Object.entries(defsOf(json))) if (name !== 'ApiError') types.set(name, def);
}

function dataSection(d: DataContract, types: Map<string, Json>): string {
  const out = [`### Data: ${d.title}`, '', '| | |', '| --- | --- |'];
  const rows: [string, string][] = [
    ['Where', `${storeName(d.store)}: \`${d.location}\``],
    ['Format', d.format],
    ['Written by', d.producer],
    ['Read by', d.consumers],
  ];
  if (d.ttl) rows.push(['Expires', d.ttl]);
  if (d.shared && d.schema) rows.push(['JSON Schema', `[api/data/${d.id}.schema.json](api/data/${d.id}.schema.json)`]);
  for (const [k, v] of rows) out.push(`| ${k} | ${cell(v)} |`);
  out.push('');
  for (const n of d.notes ?? []) out.push(`- ${n}`);
  if (d.notes?.length) out.push('');
  if (d.schema) {
    const json = jsonSchema(d.schema, 'output');
    collect(json, types);
    const root = rootOf(json);
    out.push(typeof root.$ref === 'string' ? `Value: \`${refName(root.$ref)}\`` : 'Value:', '');
    if (typeof root.$ref !== 'string') out.push(codeBlock(root), '');
  }
  return out.join('\n');
}

const STORES: Record<DataContract['store'], string> = {
  redis: 'Redis',
  cdn: 'CDN',
  repo: 'This repository',
  'third-party': 'Third-party HTTP',
  dynamodb: 'DynamoDB',
  browser: 'Browser storage',
};
const storeName = (store: DataContract['store']) => STORES[store];

function typesSection(types: Map<string, Json>): string {
  if (types.size === 0) return '';
  const out = ['### Types', ''];
  for (const [name, def] of [...types].sort(([a], [b]) => a.localeCompare(b))) {
    out.push(`#### ${name}`, '');
    if (typeof def.description === 'string') out.push(def.description, '');
    out.push(codeBlock(def), '');
  }
  return out.join('\n');
}

export function renderMarkdown(features: readonly FeatureContract[]): string {
  const endpoints = features.reduce((n, f) => n + f.endpoints.length, 0);
  const shared = features.flatMap((f) => f.data.filter((d) => d.shared).map((d) => ({ f, d })));
  const out = [
    '# API and data contracts',
    '',
    '<!-- Generated from app/contracts/ by `npm run docs:api`. Edit the contracts, not this file: CI fails when they disagree. -->',
    '',
    `Every HTTP endpoint the site serves (${endpoints}) and the data it shares with other programs. ` +
      'The zod schemas in `app/contracts/` are the source: routes validate requests with them, and responses are typed and tested against them.',
    '',
    'Machine-readable copies: [api/openapi.json](api/openapi.json) (OpenAPI 3.1) and, for data another program writes or reads, the JSON Schema files in [api/data/](api/data/).',
    '',
    '## Conventions',
    '',
    '- Requests and responses are JSON unless an endpoint says otherwise.',
    '- A failed request answers with `ApiError`, `{ error: string }`, under the status listed. The message is fit to show the person.',
    '- A method an endpoint doesn’t list answers 405.',
    '- Query parameters are strings. An empty one counts as missing.',
    '- Rate limits are fixed windows counted per client IP address unless noted. Over the limit answers 429 with `Retry-After` in seconds.',
    '- Types use TypeScript notation. `integer` is a whole number. Comments carry each field’s description and limits.',
    '- Data in Redis outlives a deploy, so a change to a stored shape must read what the previous version wrote.',
    '',
    '## Contents',
    '',
    ...features.map(
      (f) =>
        `- [${f.title}](#${anchor(f.title)}): ${f.endpoints.length} endpoint${f.endpoints.length === 1 ? '' : 's'}` +
        (f.data.length ? `, ${f.data.length} data contract${f.data.length === 1 ? '' : 's'}` : ''),
    ),
    '',
  ];
  if (shared.length) {
    out.push(
      '## Shared with other programs',
      '',
      '| Data | Where | Written by | Read by |',
      '| --- | --- | --- | --- |',
    );
    for (const { f, d } of shared) {
      out.push(
        `| ${cell(`${f.title}: ${d.title}`)} | ${cell(`${storeName(d.store)} \`${d.location}\``)} | ${cell(d.producer)} | ${cell(d.consumers)} |`,
      );
    }
    out.push('');
  }
  for (const f of features) {
    const types = new Map<string, Json>();
    out.push(`## ${f.title}`, '');
    const links = [f.page && `Page: \`${f.page}\``, f.doc && `Background: [${f.doc}](${f.doc.replace(/^docs\//, '')})`];
    if (links.some(Boolean)) out.push(links.filter(Boolean).join(' · '), '');
    for (const e of f.endpoints) out.push(endpointSection(e, types));
    for (const d of f.data) out.push(dataSection(d, types));
    const t = typesSection(types);
    if (t) out.push(t);
  }
  out.push(
    '## ApiError',
    '',
    codeBlock(
      rootOf(jsonSchema(z.object({ error: z.string().describe('A message fit to show the person.') }), 'output')),
    ),
    '',
  );
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

// ---------------------------------------------------------------------------------------------
// OpenAPI 3.1 and JSON Schema

/** Point $defs references at OpenAPI components, collecting the definitions as it goes. */
function forOpenApi(json: Json, components: Record<string, Json>): Json {
  for (const [name, def] of Object.entries(defsOf(json))) components[name] = retarget(def);
  return retarget(rootOf(json));
}

function retarget<T>(value: T): T {
  return JSON.parse(JSON.stringify(value).replaceAll('"#/$defs/', '"#/components/schemas/')) as T;
}

export function renderOpenApi(features: readonly FeatureContract[]): Json {
  const components: Record<string, Json> = {};
  const paths: Record<string, Record<string, Json>> = {};
  for (const f of features) {
    for (const e of f.endpoints) {
      const op: Json = { tags: [f.title], summary: e.summary };
      const description = [
        e.auth && `Auth: ${e.auth}`,
        ...(e.rateLimits ?? []).map((r) => `Rate limit: ${rateText(r)}.`),
        ...(e.notes ?? []),
      ]
        .filter(Boolean)
        .join('\n\n');
      if (description) op.description = description;
      if (e.query) {
        const q = forOpenApi(jsonSchema(e.query, 'input'), components);
        const props = (q.properties as Record<string, Json> | undefined) ?? {};
        const required = new Set((q.required as string[] | undefined) ?? []);
        op.parameters = Object.entries(props).map(([name, schema]) => {
          const { description: d, ...rest } = schema;
          return { name, in: 'query', required: required.has(name), ...(d ? { description: d } : {}), schema: rest };
        });
      }
      if (e.body) {
        const type = e.bodyType ?? 'application/json';
        op.requestBody = {
          required: true,
          content: { [type]: { schema: forOpenApi(jsonSchema(e.body, 'input'), components) } },
        };
      }
      op.responses = Object.fromEntries(
        Object.entries(e.responses).map(([status, spec]) => {
          const res: Json = {
            description: spec.description,
            content: { 'application/json': { schema: forOpenApi(jsonSchema(spec.schema, 'output'), components) } },
          };
          if (spec.headers) {
            res.headers = Object.fromEntries(
              Object.entries(spec.headers).map(([h, d]) => [h, { description: d, schema: { type: 'string' } }]),
            );
          }
          if (status === '200' && e.cache) {
            res.headers = { ...(res.headers as Json), 'Cache-Control': { schema: { type: 'string', const: e.cache } } };
          }
          return [status, res];
        }),
      );
      (paths[e.path] ??= {})[e.method.toLowerCase()] = op;
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'tylerbarron.com',
      version: 'main',
      description: 'Generated from app/contracts/ by `npm run docs:api`. See docs/api.md.',
    },
    servers: [{ url: 'https://tylerbarron.com' }],
    tags: features.filter((f) => f.endpoints.length).map((f) => ({ name: f.title })),
    paths,
    components: { schemas: Object.fromEntries(Object.entries(components).sort(([a], [b]) => a.localeCompare(b))) },
  };
}

/** JSON Schema files for the data contracts another program writes or reads, by file name. */
export function renderDataSchemas(features: readonly FeatureContract[]): Record<string, Json> {
  const files: Record<string, Json> = {};
  for (const f of features) {
    for (const d of f.data) {
      if (!d.shared || !d.schema) continue;
      const json = jsonSchema(d.schema, 'output');
      const root = rootOf(json);
      const defs = defsOf(json);
      files[`${d.id}.schema.json`] = {
        $schema: json.$schema,
        title: `${f.title}: ${d.title}`,
        description: `${storeName(d.store)} ${d.location} (${d.format}). Written by ${d.producer} Read by ${d.consumers} Generated from app/contracts/ in tylerbarron-dot-com.`,
        ...root,
        ...(Object.keys(defs).length ? { $defs: defs } : {}),
      };
    }
  }
  return files;
}

export const formatJson = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
