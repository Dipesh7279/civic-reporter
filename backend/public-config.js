function validate(env) {
  if (env.NODE_ENV !== 'production') return;
  for (const key of ['JWT_SECRET','JOB_KEY']) {
    if ((env[key] || '').trim().length < 32) throw Error('Configure a strong ' + key);
  }
  if (env.JWT_SECRET === env.JOB_KEY) throw Error('Configure distinct signing and job secrets');
  if (!env.FRONTEND_URL || env.FRONTEND_URL.split(',').some(value => {
    const url = new URL(value.trim());
    return url.protocol !== 'https:' || url.origin !== value.trim();
  })) throw Error('FRONTEND_URL requires exact HTTPS origins');
  for (const key of ['DB_HOST','DB_NAME','DB_USER','DB_PASSWORD']) {
    if (!env[key]) throw Error('Missing ' + key);
  }
}
module.exports = validate;
