import { getTableColumns, getTableName, is, SQL, Table } from 'drizzle-orm';
import { PgColumn, PgDialect } from 'drizzle-orm/pg-core';

const dialect = new PgDialect();

type Row = Record<string, unknown>;

interface TableMeta {
  name: string;
  columns: Record<string, PgColumn>;
  sqlNameToJsKey: Map<string, string>;
}

const tableMetaCache = new WeakMap<Table, TableMeta>();

function getTableMeta(table: Table): TableMeta {
  let cached = tableMetaCache.get(table);
  if (cached) return cached;
  const name = getTableName(table);
  const columns = getTableColumns(table) as Record<string, PgColumn>;
  const sqlNameToJsKey = new Map<string, string>();
  for (const [jsKey, col] of Object.entries(columns)) {
    sqlNameToJsKey.set(col.name, jsKey);
  }
  cached = { name, columns, sqlNameToJsKey };
  tableMetaCache.set(table, cached);
  return cached;
}

function isPgColumn(val: unknown): val is PgColumn {
  return Boolean(val && typeof val === 'object' && 'table' in val && 'name' in val && 'columnType' in val);
}

// Tokenizer & recursive-descent evaluator for Drizzle PgDialect SQL predicates
type Token =
  | { type: 'ident'; table?: string; col: string }
  | { type: 'param'; index: number }
  | { type: 'op'; value: string }
  | { type: 'kw'; value: string }
  | { type: 'bool'; value: boolean }
  | { type: 'num'; value: number }
  | { type: 'str'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

function tokenizeSql(sqlStr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = sqlStr.length;

  const readQuoted = (): string => {
    i++; // skip opening "
    let out = '';
    while (i < len) {
      if (sqlStr[i] === '"' && sqlStr[i + 1] === '"') {
        out += '"';
        i += 2;
      } else if (sqlStr[i] === '"') {
        i++;
        break;
      } else {
        out += sqlStr[i++];
      }
    }
    return out;
  };

  while (i < len) {
    const ch = sqlStr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (ch === '$') {
      i++;
      let num = '';
      while (i < len && /[0-9]/.test(sqlStr[i])) num += sqlStr[i++];
      tokens.push({ type: 'param', index: Number(num) - 1 });
      continue;
    }
    if (ch === '"') {
      const first = readQuoted();
      if (sqlStr[i] === '.' && sqlStr[i + 1] === '"') {
        i++; // skip .
        const second = readQuoted();
        tokens.push({ type: 'ident', table: first, col: second });
      } else {
        tokens.push({ type: 'ident', col: first });
      }
      continue;
    }
    if (ch === "'") {
      i++;
      let s = '';
      while (i < len) {
        if (sqlStr[i] === "'" && sqlStr[i + 1] === "'") {
          s += "'";
          i += 2;
        } else if (sqlStr[i] === "'") {
          i++;
          break;
        } else {
          s += sqlStr[i++];
        }
      }
      tokens.push({ type: 'str', value: s });
      continue;
    }
    if (/[<>!=]/.test(ch)) {
      const two = sqlStr.slice(i, i + 2);
      if (two === '<>' || two === '!=' || two === '>=' || two === '<=') {
        tokens.push({ type: 'op', value: two });
        i += 2;
      } else {
        tokens.push({ type: 'op', value: ch });
        i++;
      }
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let n = '';
      while (i < len && /[0-9.]/.test(sqlStr[i])) n += sqlStr[i++];
      tokens.push({ type: 'num', value: Number(n) });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let word = '';
      while (i < len && /[a-zA-Z0-9_]/.test(sqlStr[i])) word += sqlStr[i++];
      const lower = word.toLowerCase();
      if (lower === 'true') tokens.push({ type: 'bool', value: true });
      else if (lower === 'false') tokens.push({ type: 'bool', value: false });
      else tokens.push({ type: 'kw', value: lower });
      continue;
    }
    i++;
  }
  return tokens;
}

type EvalContext = {
  tables: Record<string, { meta: TableMeta; row: Row }>;
  defaultTable?: string;
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

function normalizeComparable(val: unknown): number | string | boolean | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'string' && ISO_DATE_RE.test(val)) {
    const ts = Date.parse(val);
    if (!Number.isNaN(ts)) return ts;
  }
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val;
  return String(val);
}

function valuesEqual(a: unknown, b: unknown): boolean {
  const na = normalizeComparable(a);
  const nb = normalizeComparable(b);
  if (na === null || nb === null) return na === nb;
  if (typeof na === 'number' && typeof nb === 'string') return String(na) === nb || na === Number(nb);
  if (typeof na === 'string' && typeof nb === 'number') return na === String(nb) || Number(na) === nb;
  return na === nb;
}

function compareValues(a: unknown, b: unknown): number {
  const na = normalizeComparable(a);
  const nb = normalizeComparable(b);
  if (na === null && nb === null) return 0;
  if (na === null) return -1;
  if (nb === null) return 1;
  if (typeof na === 'number' && typeof nb === 'number') return na - nb;
  const numA = Number(na);
  const numB = Number(nb);
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && String(na).trim() !== '' && String(nb).trim() !== '') {
    return numA - numB;
  }
  return String(na) < String(nb) ? -1 : String(na) > String(nb) ? 1 : 0;
}

function buildPredicate(expr: SQL, defaultTable?: string): (ctx: EvalContext) => boolean {
  const { sql: sqlStr, params } = dialect.sqlToQuery(expr);
  const tokens = tokenizeSql(sqlStr);
  let pos = 0;

  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  const resolveOperand = (tok: Token, ctx: EvalContext): unknown => {
    if (tok.type === 'param') return params[tok.index];
    if (tok.type === 'num' || tok.type === 'str' || tok.type === 'bool') return tok.value;
    if (tok.type === 'ident') {
      const tName = tok.table ?? ctx.defaultTable ?? defaultTable;
      const entry = tName ? ctx.tables[tName] : Object.values(ctx.tables)[0];
      if (!entry) return undefined;
      const jsKey = entry.meta.sqlNameToJsKey.get(tok.col) ?? tok.col;
      return entry.row[jsKey];
    }
    return undefined;
  };

  const parseOr = (): ((ctx: EvalContext) => boolean) => {
    let left = parseAnd();
    while (peek()?.type === 'kw' && (peek() as { value: string }).value === 'or') {
      next();
      const right = parseAnd();
      const prev = left;
      left = (ctx) => prev(ctx) || right(ctx);
    }
    return left;
  };

  const parseAnd = (): ((ctx: EvalContext) => boolean) => {
    let left = parseNot();
    while (peek()?.type === 'kw' && (peek() as { value: string }).value === 'and') {
      next();
      const right = parseNot();
      const prev = left;
      left = (ctx) => prev(ctx) && right(ctx);
    }
    return left;
  };

  const parseNot = (): ((ctx: EvalContext) => boolean) => {
    if (peek()?.type === 'kw' && (peek() as { value: string }).value === 'not') {
      next();
      const inner = parseNot();
      return (ctx) => !inner(ctx);
    }
    return parsePrimary();
  };

  const parsePrimary = (): ((ctx: EvalContext) => boolean) => {
    const tok = peek();
    if (!tok) return () => true;
    if (tok.type === 'paren' && tok.value === '(') {
      next();
      const inner = parseOr();
      if (peek()?.type === 'paren' && (peek() as { value: string }).value === ')') next();
      return inner;
    }
    if (tok.type === 'bool') {
      next();
      return () => tok.value;
    }

    const lhs = next();
    const after = peek();
    if (!after) {
      return (ctx) => Boolean(resolveOperand(lhs, ctx));
    }

    if (after.type === 'kw' && after.value === 'is') {
      next();
      let negate = false;
      if (peek()?.type === 'kw' && (peek() as { value: string }).value === 'not') {
        next();
        negate = true;
      }
      if (peek()?.type === 'kw' && (peek() as { value: string }).value === 'null') {
        next();
      }
      return (ctx) => {
        const v = resolveOperand(lhs, ctx);
        const isNullVal = v === null || v === undefined;
        return negate ? !isNullVal : isNullVal;
      };
    }

    if (after.type === 'kw' && after.value === 'in') {
      next();
      const listTokens: Token[] = [];
      if (peek()?.type === 'paren' && (peek() as { value: string }).value === '(') {
        next();
        while (peek() && !(peek()?.type === 'paren' && (peek() as { value: string }).value === ')')) {
          const item = next();
          if (item.type !== 'comma') listTokens.push(item);
        }
        if (peek()?.type === 'paren' && (peek() as { value: string }).value === ')') next();
      }
      return (ctx) => {
        const lv = resolveOperand(lhs, ctx);
        return listTokens.some((rt) => valuesEqual(lv, resolveOperand(rt, ctx)));
      };
    }

    if (after.type === 'op') {
      const op = next() as { type: 'op'; value: string };
      const rhs = next();
      return (ctx) => {
        const lv = resolveOperand(lhs, ctx);
        const rv = resolveOperand(rhs, ctx);
        switch (op.value) {
          case '=':
            return valuesEqual(lv, rv);
          case '<>':
          case '!=':
            return !valuesEqual(lv, rv);
          case '>':
            return compareValues(lv, rv) > 0;
          case '>=':
            return compareValues(lv, rv) >= 0;
          case '<':
            return compareValues(lv, rv) < 0;
          case '<=':
            return compareValues(lv, rv) <= 0;
          default:
            return false;
        }
      };
    }

    return () => true;
  };

  return parseOr();
}

export function createMockDb() {
  let tablesData = new Map<string, Row[]>();
  let seqCounters = new Map<string, number>();

  const getRows = (tableName: string): Row[] => {
    let rows = tablesData.get(tableName);
    if (!rows) {
      rows = [];
      tablesData.set(tableName, rows);
    }
    return rows;
  };

  const nextId = (tableName: string): number => {
    const next = (seqCounters.get(tableName) ?? 0) + 1;
    seqCounters.set(tableName, next);
    return next;
  };

  const materializeInsertRow = (table: Table, input: Row): Row => {
    const meta = getTableMeta(table);
    const out: Row = {};
    const now = new Date();

    for (const [jsKey, col] of Object.entries(meta.columns)) {
      const provided = input[jsKey];
      if (col.columnType === 'PgSerial') {
        if (typeof provided === 'number' && provided > 0) {
          out[jsKey] = provided;
          const curr = seqCounters.get(meta.name) ?? 0;
          if (provided > curr) seqCounters.set(meta.name, provided);
        } else {
          out[jsKey] = nextId(meta.name);
        }
        continue;
      }

      if (provided !== undefined) {
        out[jsKey] = provided;
        continue;
      }

      if (col.columnType === 'PgTimestamp' && col.hasDefault) {
        out[jsKey] = new Date(now.getTime());
        continue;
      }

      if (col.hasDefault && col.default !== undefined && !is(col.default, SQL)) {
        out[jsKey] = col.default;
        continue;
      }

      out[jsKey] = null;
    }

    return out;
  };

  const projectValue = (proj: unknown, ctx: EvalContext, totalCount: number): unknown => {
    if (is(proj, Table)) {
      const meta = getTableMeta(proj);
      return ctx.tables[meta.name] ? { ...ctx.tables[meta.name].row } : null;
    }
    if (isPgColumn(proj)) {
      const meta = getTableMeta(proj.table);
      const jsKey = meta.sqlNameToJsKey.get(proj.name) ?? proj.name;
      return ctx.tables[meta.name]?.row[jsKey];
    }
    if (is(proj, SQL)) {
      const q = dialect.sqlToQuery(proj);
      if (q.sql.toLowerCase().includes('count(')) {
        return totalCount;
      }
      return null;
    }
    if (proj && typeof proj === 'object') {
      const out: Row = {};
      for (const [k, v] of Object.entries(proj as Record<string, unknown>)) {
        out[k] = projectValue(v, ctx, totalCount);
      }
      return out;
    }
    return proj;
  };

  interface MockEngine {
    select: (projection?: Record<string, unknown>) => Record<string, unknown>;
    insert: (table: Table) => Record<string, unknown>;
    update: (table: Table) => Record<string, unknown>;
    delete: (table: Table) => Record<string, unknown>;
    transaction: <T>(fn: (tx: MockEngine) => Promise<T>) => Promise<T>;
  }

  const makeEngine = (): MockEngine => ({
    select(projection?: Record<string, unknown>) {
      let baseTable: Table | null = null;
      const joins: Array<{ table: Table; on: SQL }> = [];
      let whereExpr: SQL | null = null;
      let orderExprs: Array<SQL | PgColumn> = [];
      let limitCount: number | null = null;

      const execute = async (): Promise<unknown[]> => {
        if (!baseTable) return [];
        const baseMeta = getTableMeta(baseTable);
        let contexts: EvalContext[] = getRows(baseMeta.name).map((row) => ({
          tables: { [baseMeta.name]: { meta: baseMeta, row } },
          defaultTable: baseMeta.name,
        }));

        for (const j of joins) {
          const jMeta = getTableMeta(j.table);
          const jRows = getRows(jMeta.name);
          const onPred = buildPredicate(j.on);
          const joined: EvalContext[] = [];
          for (const ctx of contexts) {
            for (const jRow of jRows) {
              const candidate: EvalContext = {
                tables: { ...ctx.tables, [jMeta.name]: { meta: jMeta, row: jRow } },
                defaultTable: baseMeta.name,
              };
              if (onPred(candidate)) {
                joined.push(candidate);
              }
            }
          }
          contexts = joined;
        }

        if (whereExpr) {
          const pred = buildPredicate(whereExpr, baseMeta.name);
          contexts = contexts.filter(pred);
        }

        if (orderExprs.length > 0) {
          const sortSpecs = orderExprs.map((o) => {
            if (isPgColumn(o)) {
              const m = getTableMeta(o.table);
              const jsKey = m.sqlNameToJsKey.get(o.name) ?? o.name;
              return { table: m.name, jsKey, desc: false };
            }
            const q = dialect.sqlToQuery(o);
            const tokens = tokenizeSql(q.sql);
            const ident = tokens.find((t): t is Extract<Token, { type: 'ident' }> => t.type === 'ident');
            const isDesc = tokens.some((t) => t.type === 'kw' && t.value === 'desc');
            const tName = ident?.table ?? baseMeta.name;
            const meta = Object.values(contexts[0]?.tables ?? {})[0]?.meta ?? baseMeta;
            const targetMeta = contexts[0]?.tables[tName]?.meta ?? meta;
            const jsKey = ident ? targetMeta.sqlNameToJsKey.get(ident.col) ?? ident.col : 'id';
            return { table: tName, jsKey, desc: isDesc };
          });

          contexts.sort((a, b) => {
            for (const spec of sortSpecs) {
              const va = a.tables[spec.table]?.row[spec.jsKey];
              const vb = b.tables[spec.table]?.row[spec.jsKey];
              const cmp = compareValues(va, vb);
              if (cmp !== 0) return spec.desc ? -cmp : cmp;
            }
            return 0;
          });
        }

        const totalCount = contexts.length;

        // Handle aggregate-only query like select({ cnt: sql`count(*)::int` })
        if (
          projection &&
          Object.values(projection).some((v) => is(v, SQL) && dialect.sqlToQuery(v).sql.toLowerCase().includes('count('))
        ) {
          const ctx = contexts[0] ?? { tables: {}, defaultTable: baseMeta.name };
          return [projectValue(projection, ctx, totalCount)];
        }

        if (limitCount !== null) {
          contexts = contexts.slice(0, limitCount);
        }

        if (!projection) {
          return contexts.map((ctx) => ({ ...ctx.tables[baseMeta.name].row }));
        }

        return contexts.map((ctx) => projectValue(projection, ctx, totalCount));
      };

      const builder: Record<string, unknown> = {
        from(table: Table) {
          baseTable = table;
          return builder;
        },
        innerJoin(table: Table, on: SQL) {
          joins.push({ table, on });
          return builder;
        },
        where(expr: SQL) {
          whereExpr = expr;
          return builder;
        },
        orderBy(...exprs: Array<SQL | PgColumn>) {
          orderExprs = exprs;
          return builder;
        },
        limit(n: number) {
          limitCount = n;
          return builder;
        },
        for() {
          return builder;
        },
        then(onFulfilled?: (v: unknown[]) => unknown, onRejected?: (e: unknown) => unknown) {
          return execute().then(onFulfilled, onRejected);
        },
        catch(onRejected?: (e: unknown) => unknown) {
          return execute().catch(onRejected);
        },
      };

      return builder;
    },

    insert(table: Table) {
      let pendingValues: Row[] = [];
      let conflictConfig: { target: PgColumn | PgColumn[]; set: Row } | null = null;
      let shouldReturn = false;

      const execute = async (): Promise<Row[]> => {
        const meta = getTableMeta(table);
        const rows = getRows(meta.name);
        const affected: Row[] = [];

        for (const item of pendingValues) {
          if (conflictConfig) {
            const targetCols = Array.isArray(conflictConfig.target)
              ? conflictConfig.target
              : [conflictConfig.target];
            const match = rows.find((existing) =>
              targetCols.every((col) => {
                const jsKey = meta.sqlNameToJsKey.get(col.name) ?? col.name;
                return valuesEqual(existing[jsKey], item[jsKey]);
              }),
            );
            if (match) {
              for (const [k, v] of Object.entries(conflictConfig.set)) {
                if (v !== undefined) match[k] = v;
              }
              affected.push({ ...match });
              continue;
            }
          }

          const created = materializeInsertRow(table, item);
          rows.push(created);
          affected.push({ ...created });
        }

        return shouldReturn ? affected : [];
      };

      const builder: Record<string, unknown> = {
        values(vals: Row | Row[]) {
          pendingValues = Array.isArray(vals) ? vals : [vals];
          return builder;
        },
        onConflictDoUpdate(cfg: { target: PgColumn | PgColumn[]; set: Row }) {
          conflictConfig = cfg;
          return builder;
        },
        returning() {
          shouldReturn = true;
          return builder;
        },
        then(onFulfilled?: (v: Row[]) => unknown, onRejected?: (e: unknown) => unknown) {
          return execute().then(onFulfilled, onRejected);
        },
        catch(onRejected?: (e: unknown) => unknown) {
          return execute().catch(onRejected);
        },
      };

      return builder;
    },

    update(table: Table) {
      let patch: Row = {};
      let whereExpr: SQL | null = null;
      let shouldReturn = false;

      const execute = async (): Promise<Row[]> => {
        const meta = getTableMeta(table);
        const rows = getRows(meta.name);
        const pred = whereExpr ? buildPredicate(whereExpr, meta.name) : () => true;
        const updated: Row[] = [];

        for (const row of rows) {
          const ctx: EvalContext = { tables: { [meta.name]: { meta, row } }, defaultTable: meta.name };
          if (pred(ctx)) {
            for (const [k, v] of Object.entries(patch)) {
              if (v !== undefined) row[k] = v;
            }
            updated.push({ ...row });
          }
        }

        return shouldReturn ? updated : [];
      };

      const builder: Record<string, unknown> = {
        set(values: Row) {
          patch = values;
          return builder;
        },
        where(expr: SQL) {
          whereExpr = expr;
          return builder;
        },
        returning() {
          shouldReturn = true;
          return builder;
        },
        then(onFulfilled?: (v: Row[]) => unknown, onRejected?: (e: unknown) => unknown) {
          return execute().then(onFulfilled, onRejected);
        },
        catch(onRejected?: (e: unknown) => unknown) {
          return execute().catch(onRejected);
        },
      };

      return builder;
    },

    delete(table: Table) {
      let whereExpr: SQL | null = null;
      let shouldReturn = false;

      const execute = async (): Promise<Row[]> => {
        const meta = getTableMeta(table);
        const rows = getRows(meta.name);
        const pred = whereExpr ? buildPredicate(whereExpr, meta.name) : () => true;
        const kept: Row[] = [];
        const deleted: Row[] = [];

        for (const row of rows) {
          const ctx: EvalContext = { tables: { [meta.name]: { meta, row } }, defaultTable: meta.name };
          if (pred(ctx)) deleted.push({ ...row });
          else kept.push(row);
        }
        tablesData.set(meta.name, kept);
        return shouldReturn ? deleted : [];
      };

      const builder: Record<string, unknown> = {
        where(expr: SQL) {
          whereExpr = expr;
          return builder;
        },
        returning() {
          shouldReturn = true;
          return builder;
        },
        then(onFulfilled?: (v: Row[]) => unknown, onRejected?: (e: unknown) => unknown) {
          return execute().then(onFulfilled, onRejected);
        },
        catch(onRejected?: (e: unknown) => unknown) {
          return execute().catch(onRejected);
        },
      };

      return builder;
    },

    async transaction<T>(fn: (tx: MockEngine) => Promise<T>): Promise<T> {
      // Snapshot for atomic rollback if the transaction throws
      const backupTables = new Map<string, Row[]>();
      for (const [k, v] of tablesData.entries()) {
        backupTables.set(k, v.map((r) => ({ ...r })));
      }
      const backupSeq = new Map(seqCounters);
      try {
        return await fn(makeEngine());
      } catch (err) {
        tablesData = backupTables;
        seqCounters = backupSeq;
        throw err;
      }
    },
  });

  return makeEngine();
}
