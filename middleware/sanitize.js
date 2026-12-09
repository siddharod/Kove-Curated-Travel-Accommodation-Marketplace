function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

/**
 * Recursively strips keys starting with '$' or containing '.' to prevent
 * MongoDB operator injection in req.body, req.query, and req.params.
 */
function sanitizeObject(obj) {
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeObject(item));
  }
  if (!isPlainObject(obj)) {
    return obj;
  }

  const cleaned = {};
  for (const [key, val] of Object.entries(obj)) {
    if (key.startsWith('$') || key.includes('.')) {
      continue;
    }
    cleaned[key] = sanitizeObject(val);
  }
  return cleaned;
}

function noSqlSanitize(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeObject(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeObject(req.params);
  }
  next();
}

module.exports = { noSqlSanitize, sanitizeObject };

