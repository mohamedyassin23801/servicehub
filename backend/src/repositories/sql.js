/**
 * Builds a "LIMIT n OFFSET m" clause from page numbers.
 *
 * Pagination values are written into the SQL as integers instead of `?`
 * placeholders because some MySQL-compatible servers (e.g. TiDB) reject
 * placeholder values for LIMIT in prepared statements. This is still
 * injection-safe: both values are forced to bounded integers here, so no
 * user-supplied text can ever reach the query.
 */
function limitClause(page, pageSize, maxPageSize = 100) {
  const size = Math.min(maxPageSize, Math.max(1, Number.parseInt(pageSize, 10) || 1));
  const p = Math.max(1, Number.parseInt(page, 10) || 1);
  return `LIMIT ${size} OFFSET ${(p - 1) * size}`;
}

module.exports = { limitClause };
